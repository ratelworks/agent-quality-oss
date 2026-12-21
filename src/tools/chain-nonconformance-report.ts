// ─────────────────────────────────────────────────────────────────────────────
// chain_nonconformance_report — 부적합 처리 체인 (plan.md §7.4 Tool 19).
//
// 흐름: (관측값 있으면) 수치 판정 → 공종/시험 기반 NCR 후보·조치·증빙 조립
//       (compile_ncr_references) → NCR 양식 + 법령 근거(업무지침 별표 1 의 부적합 공사 관리, 레미콘·아스콘은 제41조).
// ─────────────────────────────────────────────────────────────────────────────

import { followUpSchema, prepareFollowUp, type FollowUp } from "../lib/nonconformance-followup.js";
import { run as resolveWorktype } from "./resolve-worktype.js";
import { run as evaluateObservation } from "./evaluate-observation.js";
import { run as compileNcrReferences } from "./compile-ncr-references.js";
import { buildResponse } from "./_response.js";
import { mergeBasis, schemaLegalBasisRefs, schemaLegalBasisSummaries } from "./_compile-common.js";
import type { ToolSpec, BasisRef, ToolResponse } from "../lib/types.js";
import { evidenceText } from "../lib/draft.js";
import { conflictingTests } from "../knowledge/work-tests.js";
import type { OntologyGraph } from "../ontology/graph.js";

export const spec: ToolSpec = {
  name: "chain_nonconformance_report",
  description:
    "부적합 처리 체인 — 부적합 상황(관측값·공종·시험 중 아는 것)을 받아 수치 판정(있으면) → NCR 후보·원인·즉시/시정 조치·필요 증빙 → 부적합 보고서 및 조치 서류 초안·근거(업무지침 별표 1 의 부적합 공사 관리, 레미콘·아스콘 불량자재는 제41조)까지 한 번에 조립한다. [근거 제공용 · 최종 판정은 품질관리자·감리원·발주자]",
  inputSchema: {
    type: "object",
    properties: {
      workType: { type: "string", description: "공종 id 또는 자연어 (선택)" },
      testId: { type: "string", description: "시험 id (선택, 예: test.slump)" },
      ncrId: { type: "string", description: "NCR id를 이미 알면 직접 지정 (선택)" },
      followUp: followUpSchema,
      observation: { type: "string", description: "관측값 문장 (선택, 예: '슬럼프 205mm, 호칭 슬럼프 150mm' — 슬럼프는 호칭 슬럼프를 함께 적는다)" },
    },
  },
};

export interface ChainNcrArgs {
  workType?: string;
  testId?: string;
  ncrId?: string;
  observation?: string;
  followUp?: FollowUp;
}

export function run(args: ChainNcrArgs, graph: OntologyGraph): ToolResponse {
  const { workType, testId, ncrId, observation } = args ?? {};
  if (!workType && !testId && !ncrId && !observation) {
    throw new Error("workType · testId · ncrId · observation 중 하나는 필수입니다.");
  }

  const basisGroups: BasisRef[][] = [];

  // 1. 공종 해석 (자연어 허용)
  let workId: string | undefined;
  if (workType) {
    const resolved = resolveWorktype({ input: workType }, graph);
    workId = resolved.result?.resolved?.id as string | undefined;
    if (workId) basisGroups.push(resolved.basis as BasisRef[]);
  }

  // 2. 관측값 수치 판정 (있으면 — FAIL 여부로 부적합 실체 확인)
  let resolvedTestId = testId;
  let assessment: ReturnType<typeof evaluateObservation>["result"]["expertAssessment"] | undefined;
  let verdict: Record<string, unknown> | null = null;
  if (observation && conflictingTests(graph, observation, testId).length) {
    verdict = { error: "시험별로 문장을 나누고 지정한 시험을 확인하세요." };
  } else if (observation) {
    try {
      const r = evaluateObservation({ observation, testId }, graph);
      assessment = r.result.expertAssessment;
      resolvedTestId = assessment.resolvedTest?.id ?? testId;
      verdict = r.result as Record<string, unknown>;
      basisGroups.push(r.basis as BasisRef[]);
    } catch {
      verdict = { error: "판정 실패 — observation 형식 확인 필요" };
    }
  }

  // 3. 초과·미달이 구분된 경우 반대 방향의 조치를 섞지 않는다.
  const candidates = assessment?.candidateNonconformance ?? [];
  const targetId = ncrId ?? (candidates.length === 1 ? candidates[0]?.id : undefined);
  const ncrPkg = ncrId || workId || resolvedTestId
    ? compileNcrReferences({ ncrId: targetId, workType: workId, testId: resolvedTestId }, graph)
    : null;

  // 4. 재시험은 이름부터 독립적으로 해석한다. 원 시험 id를 강제로 덮어쓰지 않는다.
  const followUp: FollowUp = Object.fromEntries(
    Object.entries(args.followUp ?? {}).map(([k, v]) => [k, typeof v === "string" ? evidenceText(v) : v])
      .filter(([, v]) => v !== ""),
  );
  const retest = followUp.retestObservation
    ? evaluateObservation({ observation: followUp.retestObservation }, graph) : null;
  if (retest) basisGroups.push(retest.basis);
  const follow = prepareFollowUp(
    graph, assessment, ncrPkg?.result.ncrs.find((item) => item.id === targetId),
    { workType, workId, testId, ncrId }, followUp, retest?.result.expertAssessment,
  );
  // 관측값 없이 후보만 찾는 조회는 허용한다. 판정과 충돌한 조치 자료는 제외한다.
  const includePackage = !observation || follow.drafts.length > 0;
  if (ncrPkg && includePackage) basisGroups.push(ncrPkg.basis);
  for (const draft of follow.drafts) basisGroups.push(schemaLegalBasisRefs(graph, draft.docId));

  // 5. 법령 근거 요약 (양식에 건 근거 노드 — 바로 인용할 수 있는 형태)
  const legalBasis = schemaLegalBasisSummaries(graph, "ncr");

  const result = {
    input: {
      workType: workType ?? null, testId: testId ?? null, ncrId: ncrId ?? null,
      observation: observation ?? null, followUp,
    },
    verdict,
    ...follow,
    retest: retest?.result.expertAssessment ?? null,
    ncrPackage: includePackage ? ncrPkg?.result ?? null : null,
    legalBasis,
    usage: "drafts의 각 항목을 generate_quality_document·review_quality_document에 전달하세요. 공사시방서와 원자료를 대조하고, 원인·조치 후보는 실제 이행과 구분하세요. 재시험 결과만으로 종결하지 않습니다.",
  };

  return buildResponse(
    "chain_nonconformance_report",
    graph.version,
    result,
    mergeBasis(...basisGroups, schemaLegalBasisRefs(graph, "ncr")),
    {
      required: true,
      reason: "NCR 발행·시정조치 지시·종결 판정은 품질관리자·감리원·발주자의 권한입니다.",
      ...(follow.drafts.length ? {
        a2ui: { type: "decision", options: ["NCR 발행", "재시험 지시", "감리 보고", "초안 수정"] },
      } : {}),
    },
    follow.drafts.length ? [
      { tool: "generate_quality_document", reason: "drafts에서 서류 한 건을 선택하고 담당자가 확인한 값을 보완하세요." },
      { tool: "review_quality_document", reason: "필수 항목과 누락을 확인하세요." },
    ] : [],
  );
}
