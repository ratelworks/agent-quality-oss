// ─────────────────────────────────────────────────────────────────────────────
// chain_test_report_review — 시험성적서 검토 체인 (plan.md §7.4 Tool 18).
//
// 흐름: 기준 우선순위 매핑(map_quality_basis) → 관측값별 수치 판정(evaluate_observation,
//       코드 계산 — LLM 추측 아님) → 성적서 검토 양식 + verified 법령 근거.
// 성적서 PDF/이미지의 값 추출은 LLM(호스트) 몫 — 본 체인은 추출된 관측값을 받아 판정한다.
// ─────────────────────────────────────────────────────────────────────────────

import { compareProjectValues, projectChecksSchema, type Comparison } from "../lib/project-comparison.js";
import { conflictingTests } from "../knowledge/work-tests.js";
import { reportLinks } from "../lib/nonconformance-followup.js";
import { run as mapQualityBasis } from "./map-quality-basis.js";
import { run as evaluateObservation } from "./evaluate-observation.js";
import { run as compileDocumentReferences } from "./compile-document-references.js";
import { buildResponse } from "./_response.js";
import { mergeBasis } from "./_compile-common.js";
import type { ToolSpec, BasisRef, ToolResponse } from "../lib/types.js";
import type { OntologyGraph } from "../ontology/graph.js";

export const spec: ToolSpec = {
  name: "chain_test_report_review",
  description:
    "시험성적서 검토 체인 — 자재·시험항목과 성적서에서 추출한 관측값들을 받아, 적용 기준 우선순위 매핑 → 관측값별 수치 판정(코드 계산) → 성적서 검토 보고서 초안·부적합 검토 입력·법령 근거까지 한 번에 조립한다. 내장 수치가 없으면 testItem과 projectChecks로 시방서 구간과 성적서를 직접 대조한다. 현장 대조는 합격 판정을 내리지 않는다. [근거 제공용 · 최종 판정은 품질관리자·감리원·발주자]",
  inputSchema: {
    type: "object",
    properties: {
      material: { type: "string", description: "자재 id 또는 이름 (예: material.ready_mixed_concrete)" },
      testItem: { type: "string", description: "시험항목 id (선택, 예: test.slump)" },
      projectChecks: projectChecksSchema,
      observations: {
        type: "array",
        items: { type: "string" },
        description:
          "성적서에서 추출한 관측값 문장 배열 — 시험 하나에 문장 하나 (예: ['슬럼프 180mm, 호칭 슬럼프 180mm', '공기량 4.5%'] — 슬럼프는 호칭 슬럼프를 함께 적는다). 한 시험의 여러 값은 한 문장에 함께 적는다 (예: '압축강도 공시체 3개 25.1, 26.4, 27.8 MPa, 호칭강도 27MPa') — 낱개로 나누면 평균으로 보는 판정을 하지 못한다.",
      },
    },
  },
};

export interface ChainTestReportArgs {
  material?: string;
  testItem?: string;
  observations?: string[];
  projectChecks?: Comparison[];
}

export function run(args: ChainTestReportArgs, graph: OntologyGraph): ToolResponse {
  const { material, testItem, observations } = args ?? ({} as ChainTestReportArgs);
  if (args?.projectChecks !== undefined) {
    if (observations !== undefined) throw new Error("현장 기준 대조와 관측값 판정은 별도로 요청하세요.");
    return compareProjectValues(graph, testItem, material, args.projectChecks);
  }
  if (!Array.isArray(observations) || observations.length === 0) {
    throw new Error("observations(배열)는 필수입니다.");
  }

  // 1. 기준 우선순위 매핑 (자재·시험항목 지정 시)
  const basisMap =
    material || testItem ? mapQualityBasis({ material, testItem }, graph) : null;

  const resolved = basisMap?.result as { resolvedEntities?: string[] } | undefined;
  const materialId = resolved?.resolvedEntities?.find((id) => graph.get(id)?.type === "Material");
  const mat = materialId ? graph.get(materialId, "Material") : undefined;
  const materialTests = material && mat && [mat.id, mat.name, ...mat.aliases].includes(material.trim())
    ? mat.relations.requiresTest : undefined;

  // 2. 관측값별 수치 판정 (코드 계산)
  const verdicts = observations.map((obs) => {
    try {
      const mentioned = conflictingTests(graph, obs, testItem);
      if (mentioned.length) {
        return {
          observation: obs, verdict: "UNDETERMINED" as const,
          detail: { reason: "종목을 하나로 정할 수 없습니다. 시험별로 문장을 나누고 지정한 시험을 확인하세요." },
          basis: mentioned.map((id) => ({ type: "ontology", id, priority: 2 })),
        };
      }
      const r = evaluateObservation({ observation: obs, testId: testItem }, graph);
      const assessment = r.result.expertAssessment;
      const test = assessment.resolvedTest?.id;
      if ((testItem && test !== testItem) || (material && (!test || !materialTests?.includes(test)))) {
        return {
          observation: obs,
          verdict: "UNDETERMINED",
          detail: { reason: "지정한 자재·시험과 관측값을 연결할 수 없습니다. 성적서의 시험 항목을 확인하세요.", resolvedTest: assessment.resolvedTest },
          basis: r.basis as BasisRef[],
        };
      }
      return {
        observation: obs,
        verdict: assessment?.legalVerdict ?? "UNDETERMINED",
        detail: r.result,
        basis: r.basis as BasisRef[],
      };
    } catch (e) {
      return {
        observation: obs,
        verdict: "ERROR" as const,
        detail: { error: e instanceof Error ? e.message : String(e) },
        basis: [] as BasisRef[],
      };
    }
  });

  const failCount = verdicts.filter((v) => v.verdict === "FAIL").length;
  const errorCount = verdicts.filter((v) => v.verdict === "ERROR").length;
  const undeterminedCount = verdicts.filter((v) => v.verdict === "UNDETERMINED").length;

  // 3. 성적서 검토 문서 근거 패키지
  const reviewPkg = compileDocumentReferences({ docId: "test_report_review" }, graph);

  const result = {
    input: { material: material ?? null, testItem: testItem ?? null, observations },
    basisPriority: basisMap?.result ?? null,
    verdicts: verdicts.map((v) => ({
      observation: v.observation, verdict: v.verdict, detail: v.detail,
      ...("expertAssessment" in v.detail
        ? reportLinks(v.detail.expertAssessment, graph)
        : { draft: null, ncrInput: null }),
    })),
    summary: {
      total: verdicts.length,
      fail: failCount,
      error: errorCount,
      undetermined: undeterminedCount,
      note:
        errorCount > 0
          ? "처리 오류가 있습니다. 오류 항목을 다시 확인하고 FAIL 항목은 별도로 검토하세요."
          : failCount > 0
          ? "FAIL 항목 존재 — 부적합 처리 흐름(chain_nonconformance_report) 검토 필요."
          : !verdicts.every((v) => v.verdict === "PASS")
            ? "UNDETERMINED 항목 존재 — 항목마다 detail의 보류 사유와 필요한 입력을 확인하세요."
            : "관측값 전항 기준 내.",
    },
    reviewDocument: reviewPkg.result,
    usage:
      "verdicts에서 값이 있는 draft는 generate_quality_document에, ncrInput은 chain_nonconformance_report에 한 건씩 전달하세요. 공사시방서와 성적서 원본·시료 이력을 대조하고 최종 판정은 담당자가 합니다.",
  };

  return buildResponse(
    "chain_test_report_review",
    graph.version,
    result,
    mergeBasis(
      (basisMap?.basis as BasisRef[] | undefined) ?? [],
      ...verdicts.map((v) => v.basis),
      reviewPkg.basis as BasisRef[],
    ),
    failCount > 0
      ? {
          required: true,
          reason: `FAIL ${failCount}건 — 자재 반입 거부·재시험·NCR 여부는 품질관리자·감리원이 판정합니다.`,
          a2ui: { type: "decision", options: ["반입 거부", "재시험 지시", "NCR 발행", "조건부 승인"] },
        }
      : {
          required: true,
          reason: "성적서 적합 판정·서명은 품질관리자·감리원의 권한입니다.",
        },
    [
      ...result.verdicts.flatMap((v, i) => v.ncrInput ? [{
        tool: "chain_nonconformance_report", args: v.ncrInput, reason: `${i + 1}번째 관측값의 기준 이탈과 필요한 증빙을 확인하세요.`,
      }] : []),
      ...(result.verdicts.some((v) => v.draft) ? [
        { tool: "generate_quality_document", reason: "검토할 항목의 draft로 성적서 검토서를 작성하세요." },
      ] : []),
    ],
  );
}
