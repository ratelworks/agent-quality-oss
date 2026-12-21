// ─────────────────────────────────────────────────────────────────────────────
// chain_quality_inspection — 검측 준비 원스톱 체인 (plan.md §7.4 Tool 16).
//
// 흐름(코드 오케스트레이션 — LLM 왕복 없이 한 번에):
//   resolve_worktype → get_work_quality_profile → 검측 체크포인트·판정기준
//   → inspection_checklist·inspection_request 근거 패키지 (verified 법령 포함)
// ─────────────────────────────────────────────────────────────────────────────

// kbd: 00-index.md#1-1
import { run as resolveWorktype } from "./resolve-worktype.js";
import { run as getWorkQualityProfile } from "./get-work-quality-profile.js";
import { run as compileDocumentReferences } from "./compile-document-references.js";
import { buildResponse } from "./_response.js";
import { INSPECTION_STAGES, inspectionStage, mergeBasis, type InspectionStage } from "./_compile-common.js";
import type { ToolSpec, BasisRef, ToolResponse } from "../lib/types.js";
import type { OntologyGraph } from "../ontology/graph.js";

export const spec: ToolSpec = {
  name: "chain_quality_inspection",
  description:
    "검측 준비 체인 — 공종 한 마디(자연어 가능)로 검측 체크포인트·판정기준·검측 체크리스트/신청서 양식·적용 법령(verified)을 한 번에 조립한다. stage나 inspectionPoint로 대상을 좁히고 drafts의 초안을 문서 생성에 그대로 전달한다. [근거 제공용 · 최종 판정은 품질관리자·감리원·발주자]",
  inputSchema: {
    type: "object",
    properties: {
      workType: { type: "string", description: "공종 id 또는 자연어 표현 (예: '슬래브 타설')" },
      stage: { type: "string", enum: INSPECTION_STAGES, description: "검측점에 지정된 시점" },
      inspectionPoint: { type: "string", description: "공종 프로필의 검측점 id 한 개" },
      locationAndPart: { type: "string", description: "실제 검측 위치와 부재" },
      workQuantity: { type: "string", description: "단위가 있는 검측 물량" },
      projectName: { type: "string", description: "공사명" },
    },
    required: ["workType"],
  },
};

export interface ChainInspectionArgs {
  workType: string;
  stage?: InspectionStage;
  inspectionPoint?: string;
  locationAndPart?: string;
  workQuantity?: string;
  projectName?: string;
}

export function run(args: ChainInspectionArgs, graph: OntologyGraph): ToolResponse {
  const { workType } = args ?? ({} as ChainInspectionArgs);
  if (!workType) throw new Error("workType은 필수입니다.");

  // 1. 공종 해석
  const resolved = resolveWorktype({ input: workType }, graph);
  const workId = resolved.result?.resolved?.id as string | undefined;
  if (!workId) {
    return buildResponse(
      "chain_quality_inspection",
      graph.version,
      { steps: { resolve: resolved.result }, package: null, drafts: [], pending: ["검측할 공종을 확인하세요."] },
      resolved.basis as BasisRef[],
      {
        required: true,
        reason: `공종 해석 실패: "${workType}". 정확한 공종명으로 재시도하거나 search_quality_ontology로 후보를 확인하십시오.`,
      },
    );
  }

  // 2. 공종 품질 프로파일 (자재·시험·검측·리스크)
  const profile = getWorkQualityProfile({ workType: workId }, graph);

  if (!("workType" in profile.result)) throw new Error("해석한 공종과 검측 자료가 일치하지 않습니다.");

  // 3. 검측 문서 근거 패키지 (체크리스트 + 신청서)
  const checklistPkg = compileDocumentReferences(
    { docId: "inspection_checklist", workType: workId },
    graph,
  );
  const requestPkg = compileDocumentReferences({ docId: "inspection_request" }, graph);
  const requestResult = requestPkg.result as {
    document: unknown;
    formSchema?: unknown;
    legalBasis?: unknown;
  };

  const stage = inspectionStage(args.stage);
  const location = args.locationAndPart?.trim();
  const workName = profile.result.workType.name;
  const points = profile.result.inspectionCheckpoints.filter((point) =>
    (!stage || stage === point.stage) && (args.inspectionPoint === undefined || point.id === args.inspectionPoint));
  const drafts = [];
  const pending: string[] = [];
  if (!points.length) pending.push("공종과 검측 시점·검측점이 맞는지 확인하세요.");
  // 검측 시점 한 건마다 두 서식을 따로 만든다. 준비해야 할 자료를 실제 첨부물로 표시하지 않는다.
  for (const point of points) {
    if (!point.items.length) {
      pending.push(`${point.name}의 검측 기준과 출처를 확인하세요.`);
      continue;
    }
    const items = point.items.map(({ checkItem, criterion, reference }) => ({
      checkItem, criterion: `${criterion} (${reference})`,
    }));
    const checklist = {
      docId: "inspection_checklist",
      formValues: {
        workType: workName,
        ...(args.projectName?.trim() && { projectName: args.projectName.trim() }),
        ...(location && { locationAndPart: location }),
        ...(args.workQuantity?.trim() && { workQuantity: args.workQuantity.trim() }),
        items,
      },
    };
    const request = {
      docId: "inspection_request",
      formValues: {
        ...(location && { locationAndWork: `${location} · ${workName}`, inspectionPart: location }),
        inspectionItems: [point.name, ...items.map((i) => i.checkItem)].join(" · "),
      },
    };
    drafts.push({
      inspectionPoint: point.id, name: point.name, stage: point.stage,
      requiredEvidence: (graph.neighbors(point.id)["requiresEvidence"] ?? []).map(({ id, name }) => ({ id, name })),
      checklist, request,
    });
  }

  const result = {
    input: args,
    drafts,
    pending,
    resolvedWorkType: resolved.result.resolved,
    profile: profile.result,
    inspectionChecklist: checklistPkg.result,
    inspectionRequest: {
      document: requestResult.document,
      formSchema: requestResult.formSchema ?? null,
      legalBasis: requestResult.legalBasis ?? null,
    },
    usage:
      "profile은 공종 전체입니다. drafts에서 해당 검측점의 checklist와 request를 각각 문서 생성에 전달하세요. 적용 조건과 설계도서의 개별 기준, 실제 첨부물과 검사 결과는 담당자가 확인합니다.",
  };

  return buildResponse(
    "chain_quality_inspection",
    graph.version,
    result,
    mergeBasis(
      resolved.basis as BasisRef[],
      profile.basis as BasisRef[],
      checklistPkg.basis as BasisRef[],
      requestPkg.basis as BasisRef[],
    ),
    {
      required: true,
      reason: pending.join(" ") || "검측 결과 판정과 입회 확인은 감리원·발주자의 권한입니다.",
    },
  );
}
