// ─────────────────────────────────────────────────────────────────────────────
// chain_quality_test_plan — 공종·자재에 맞는 시험계획 표. kbd: 00-index.md#1-4
//
// 흐름: 공종 목록 각각 resolve → 자재별 시험종목·방법·빈도 수집(별표2 체계)
//       → 품질시험계획서 양식 + verified 법령 근거 (시행령 §89②·§90·별표9).
// ─────────────────────────────────────────────────────────────────────────────

import { run as resolveWorktype } from "./resolve-worktype.js";
import { run as compileDocumentReferences } from "./compile-document-references.js";
import { buildResponse } from "./_response.js";
import { mergeBasis } from "./_compile-common.js";
import { planPreview, standardRowsOf, type StandardRowView } from "../knowledge/test-standard-links.js";
import { loadTestStandards } from "../knowledge/test-standards.js";
import { workTests } from "../knowledge/work-tests.js";
import { planRow, quantityUnits, validQuantity, type PlanQuantity } from "../lib/plan-rows.js";
import { ERROR_CODES, QualityMcpError } from "../lib/errors.js";
import type { ToolSpec, BasisRef, ToolResponse } from "../lib/types.js";
import type { OntologyGraph } from "../ontology/graph.js";

export const spec: ToolSpec = {
  name: "chain_quality_test_plan",
  description:
    "공종별로 시험계획 표와 업무지침 별표 2의 빈도 근거를 만든다. 원문과 물량으로 정해지는 횟수만 기입한다. docId와 formValues를 generate_quality_document에 전달한다. [근거 제공용 · 최종 판정은 품질관리자·감리원·발주자]",
  inputSchema: {
    type: "object",
    properties: {
      workTypes: {
        type: "array",
        items: { type: "string" },
        description: "공종 id 또는 자연어 표현 배열 (예: ['콘크리트 타설', '철근'])",
      },
      quantities: {
        type: "array", description: "testMatrix의 공종·자재별 계획물량 한 건씩. 서로 다른 날이나 배합의 물량을 하루 한 배합으로 표시하지 마세요.",
        items: {
          type: "object", additionalProperties: false, required: ["workTypeId", "materialId", "quantity", "unit"],
          properties: {
            workTypeId: { type: "string" }, materialId: { type: "string" },
            quantity: { type: "number", minimum: 0 }, unit: { type: "string", enum: quantityUnits },
            singleDaySingleMix: { type: "boolean", description: "하루 한 배합으로 타설하는 물량임을 확인한 경우만 true" },
          },
        },
      },
    },
    required: ["workTypes"],
  },
};

export interface ChainTestPlanArgs {
  workTypes: string[];
  quantities?: PlanQuantity[];
}

interface TestRow {
  workType: string;
  workTypeId: string;
  material: string;
  materialId: string;
  test: string;
  testId: string;
  method: string | null;
  frequency: string | null;
  /** 별표 2 원문의 빈도 — 시험 노드가 잇는 행 */
  standardRows: StandardRowView[];
  sourceStatus: string;
  quantityInput?: PlanQuantity;
}

export function run(args: ChainTestPlanArgs, graph: OntologyGraph): ToolResponse {
  const { workTypes } = args ?? ({} as ChainTestPlanArgs);
  if (!Array.isArray(workTypes) || workTypes.length === 0) {
    throw new Error("workTypes(배열)는 필수입니다.");
  }

  const rows: TestRow[] = [];
  const unresolved: string[] = [];
  const basisGroups: BasisRef[][] = [];
  const seen = new Set<string>();
  const used = new Set<PlanQuantity>();
  const quantities = args.quantities ?? [];
  const testItems = [];
  const frequencyBasis = [];
  const pending = [];
  const additionalTests = [];
  const standards = loadTestStandards();

  for (const input of workTypes) {
    const resolved = resolveWorktype({ input }, graph);
    const workId = resolved.result?.resolved?.id as string | undefined;
    if (!workId) {
      unresolved.push(input);
      continue;
    }
    basisGroups.push(resolved.basis as BasisRef[]);
    const w = graph.get(workId);
    if (!w || seen.has(workId)) continue;
    seen.add(workId);
    const tests = workTests(graph, workId);
    const materials = graph.neighbors(workId)["usesMaterial"] ?? [];
    if (!tests.length) pending.push({ workType: w.name, reason: "연결된 시험이 없어 설계도서와 시험기준을 확인해야 합니다." });
    for (const t of tests) {
      const meta = t.meta;
      const standardRows = standardRowsOf(t);
      const targets = materials.filter(m => m.relations.requiresTest?.includes(t.id) &&
        (!t.relations.targetMaterial?.length || t.relations.targetMaterial.includes(m.id)));
      if (!targets.length || !standardRows.length) {
        const reason = meta.testStandardNote ?? "현장 자재와 적용 조건을 확인한 뒤 시험계획에 포함할지 결정하세요.";
        additionalTests.push({ workType: w.name, workTypeId: w.id, test: t.name, testId: t.id, standardRows, reason });
        continue;
      }
      for (const m of targets) {
        const q = quantities.find(v => v.workTypeId === w.id && v.materialId === m.id);
        if (q) used.add(q);
        const item = planRow(w, m, t, q);
        const row = testItems.push(item.formRow);
        frequencyBasis.push({ row, testId: t.id, sourceIds: item.sourceIds, frequency: item.frequency ?? null });
        if (item.reason) pending.push({ row, workType: w.name, test: t.name, reason: item.reason });
        rows.push({
          workType: w.name,
          workTypeId: workId,
          material: m.name,
          materialId: m.id,
          test: t.name,
          testId: t.id,
          method: item.method || null,
          frequency: item.frequency || null,
          standardRows: planPreview(item.rows).standardRows,
          ...(q ? { quantityInput: q } : {}),
          sourceStatus: item.frequency ? "verified" : "unknown",
        });
      }
    }
  }
  if (used.size !== quantities.length || quantities.some(q => !validQuantity(q))) {
    throw new QualityMcpError(ERROR_CODES.INVALID_INPUT, "시험 목록에 있는 공종과 자재별로 양수 물량과 단위를 한 번씩 입력하세요.");
  }

  // 품질시험계획서 근거 패키지
  const planPkg = compileDocumentReferences({ docId: "quality_test_plan" }, graph);

  const result = {
    input: { workTypes, quantities },
    docId: "quality_test_plan",
    formValues: { testItems },
    frequencyBasis,
    frequencySource: { source: standards.source, edition: standards.edition, note: standards.note },
    pending,
    additionalTests,
    testMatrix: rows,
    matrixCount: rows.length,
    unresolvedWorkTypes: unresolved,
    testPlanDocument: planPkg.result,
    usage:
      testItems.length
        ? "docId와 formValues를 문서 생성에 전달하세요. 비워 둔 빈도·횟수, 별도 시험 후보, 설계도서와 제품규격별 적용 여부를 확인하세요."
        : "시험계획에 옮길 자재별 시험을 정하지 못했습니다. 시험이 면제된다는 뜻은 아닙니다. 공종명과 별도 시험 후보를 확인하세요.",
  };

  return buildResponse(
    "chain_quality_test_plan",
    graph.version,
    result,
    mergeBasis(
      ...basisGroups,
      rows.map((r) => ({ type: "ontology", id: r.testId, priority: 2 }) as BasisRef),
      additionalTests.map(t => ({ type: "ontology", id: t.testId, priority: 2 })),
      [{ type: "law_text", id: "quality_guideline:별표 2", priority: 1, sourceStatus: "verified", note: standards.source + " — " + standards.edition }],
      planPkg.basis as BasisRef[],
    ),
    {
      required: true,
      reason: [unresolved.length ? "해석하지 못한 공종 " + unresolved.join(", ") : "",
        "시험계획 확인 " + pending.length + "건, 별도 시험 후보 " + additionalTests.length + "건. 설계도서와 대조한 뒤 담당자가 확인하세요."].filter(Boolean).join(". "),
    },
    testItems.length ? [{ tool: "generate_quality_document", args: { docId: result.docId, formValues: result.formValues, format: "md" }, reason: "시험계획 표를 문서 본문에서 확인합니다." }] : [],
  );
}
