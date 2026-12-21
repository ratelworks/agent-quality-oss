/** 성적서의 항목별 비교 결과를 서식 입력으로 옮긴다. 원인·조치 후보와 처리 실적은 분리한다. */
// kbd: 00-index.md#1-3
import { isDeepStrictEqual } from "node:util";
import { parseContext } from "../judgment/parse-observation.js";
import { requiresSeparateCriteria } from "../knowledge/test-standard-links.js";
import { workTests } from "../knowledge/work-tests.js";
import { isCalendarDate, normalizeDraft } from "./draft.js";
import { getSchema } from "../schemas/loader.js";
import type { run as evaluateObservation } from "../tools/evaluate-observation.js";
import type { run as compileNcrReferences } from "../tools/compile-ncr-references.js";
import type { OntologyGraph } from "../ontology/graph.js";

type Assessment = ReturnType<typeof evaluateObservation>["result"]["expertAssessment"];
type Candidate = ReturnType<typeof compileNcrReferences>["result"]["ncrs"][number];
type Draft = { docId: string; formValues: Record<string, unknown> };

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATE_IN_TEXT = /(?<!\d)(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})(?!\d)/gu;
const BLOCK_IN_TEXT = /(?<![\dA-Za-z])(?:\d+|[A-Za-z]|[가나다라])\s*동(?!바리)/gu;
const SAMPLE_IN_TEXT = /(?:시료|샘플|sample)\s*(?:번호|ID|No\.?)?\s*[:#=-]?\s*([a-z0-9][a-z0-9._/-]*)/giu;

export const followUpSchema = {
  type: "object",
  description: "해당 부적합 한 건의 현장 기록. 실제 지시와 이행 내용을 나누고 재시험 문장에는 시험명과 조건을 명시한다.",
  additionalProperties: false,
  properties: {
    projectName: { type: "string", description: "공사명" },
    location: { type: "string", description: "위치·해당 구획" },
    ncrRef: { type: "string", description: "현장에서 정한 원 부적합 보고서 번호" },
    requiredAction: { type: "string", description: "요구한 시정조치" },
    actionTaken: { type: "string", description: "실제로 한 조치" },
    sampleId: { type: "string", description: "원 시험 시료 번호" },
    testedOn: { type: "string", description: "원 시험일 YYYY-MM-DD" },
    retestNcrRef: { type: "string", description: "재시험 기록에서 확인한 원 부적합 보고서 번호" },
    retestLocation: { type: "string", description: "재시험 대상 위치·구획" },
    retestSampleId: { type: "string", description: "재시험 시료 번호. 새 시료는 별도 대조한다." },
    retestedOn: { type: "string", description: "재시험일 YYYY-MM-DD" },
    sameTargetConfirmed: { type: "boolean", description: "담당자가 원자료를 대조하여 같은 부적합 건의 같은 대상임을 확인했을 때만 true" },
    retestObservation: { type: "string", description: "같은 시험에 대한 재시험 관측값 문장" },
    retestReportNo: { type: "string", description: "재시험 성적서 번호" },
    reinspectionRecord: { type: "string", description: "현장에서 확인한 재검측 기록" },
  },
};
type TextField = Exclude<keyof typeof followUpSchema.properties, "sameTargetConfirmed">;
export type FollowUp = Partial<Record<TextField, string>> & { sameTargetConfirmed?: boolean };

function validDay(value: string) {
  const day = ISO_DAY.exec(value);
  return day && Number(day[1]) > 0 && isCalendarDate(Number(day[1]), Number(day[2]), Number(day[3]));
}

// 원문 표시는 모순을 찾는 보조 자료로만 쓴다. 문구가 같다는 이유로 동일 건으로 보지 않는다.
function traceGaps(original: string, repeated: string, f: FollowUp): string[] {
  const gaps: string[] = [];
  if (f.sameTargetConfirmed !== true) gaps.push("담당자가 원자료와 재시험이 같은 부적합 건의 같은 대상인지 확인하세요.");
  if (!f.ncrRef || f.ncrRef !== f.retestNcrRef) gaps.push("재시험 기록의 원 부적합 보고서 번호를 대조하세요.");
  if (!f.retestReportNo) gaps.push("재시험 성적서 번호를 확인하세요.");
  if (!f.location || f.location !== f.retestLocation) gaps.push("원 시험과 재시험의 위치·구획을 대조하세요.");
  if (!f.sampleId || !f.retestSampleId) gaps.push("원 시험과 재시험의 시료 번호를 확인하세요.");
  else if (f.sampleId !== f.retestSampleId) gaps.push("시료가 달라 재시험 결과를 옮기지 않았습니다. 새 시료의 대표성과 원 부적합 건과의 관계를 별도로 대조하세요.");
  if (!f.testedOn || !f.retestedOn || !validDay(f.testedOn) || !validDay(f.retestedOn) || f.retestedOn < f.testedOn) {
    gaps.push("원 시험일과 재시험일의 날짜와 순서를 확인하세요.");
  }
  for (const [text, location, sample, day] of [
    [original, f.location, f.sampleId, f.testedOn], [repeated, f.retestLocation, f.retestSampleId, f.retestedOn],
  ] as const) {
    const blocks = location?.match(BLOCK_IN_TEXT)?.map(block => block.replace(/\s+/gu, "")) ?? [];
    if ([...text.matchAll(BLOCK_IN_TEXT)].some(m => !blocks.includes(m[0].replace(/\s+/gu, "")))) {
      gaps.push("관측 문장의 동 표시와 성적서 위치를 대조하세요.");
    }
    if ([...text.matchAll(SAMPLE_IN_TEXT)].some(m => m[1]?.replace(/\.$/, "") !== sample)) {
      gaps.push("관측 문장의 시료 번호가 기록과 다릅니다. 새 시료의 결과는 별도 대조하세요.");
    }
    if ([...text.matchAll(DATE_IN_TEXT)].some(m => [m[1], m[2]?.padStart(2, "0"), m[3]?.padStart(2, "0")].join("-") !== day)) {
      gaps.push("관측 문장의 날짜와 성적서의 시험일을 대조하세요.");
    }
  }
  return [...new Set(gaps)];
}

function verifiedCriterion(a: Assessment, graph: OntologyGraph) {
  return a.criterionId && graph.get(a.criterionId)?.meta?.["sourceStatus"] === "verified";
}

export function reportLinks(a: Assessment, graph: OntologyGraph) {
  const test = a.resolvedTest;
  // 판정 불가·오류 때 문서 기준이나 추정값을 실측값으로 옮기지 않는다.
  if (!verifiedCriterion(a, graph) || !test || a.legalVerdict === "UNDETERMINED") return { draft: null, ncrInput: null };
  return {
    draft: {
      docId: "test_report_review",
      formValues: {
        testItem: test.name, criterionRef: a.applicableCriterion,
        reportedValue: a.observation, verdict: a.legalVerdict,
        ...(a.marginalWarning ? { followupActions: [a.marginalWarning.note] } : {}),
      },
    },
    ncrInput: a.legalVerdict === "FAIL" ? { testId: test.id, observation: a.observation } : null,
  };
}

function missingFields(draft: Draft) {
  const schema = getSchema(draft.docId);
  if (!schema) throw new Error(`서식 정의를 찾지 못했습니다 — ${draft.docId}`);
  return normalizeDraft(schema, draft.formValues).missingRequired.map((field) => field.name);
}

export function prepareFollowUp(
  graph: OntologyGraph,
  a: Assessment | undefined,
  selected: Candidate | undefined,
  context: { workType?: string; workId?: string; testId?: string; ncrId?: string },
  f: FollowUp,
  retest?: Assessment,
) {
  const recheck: string[] = [];
  const drafts: Draft[] = [];
  let retestLinked = false;
  const pending = (next: string) => ({
    drafts, recheck, next, retestLinked, reviewOnly: true, autoClose: false,
    missingRequired: Object.fromEntries(drafts.map((draft) => [draft.docId, missingFields(draft)])),
  });

  if (!a || !a.resolvedTest || a.legalVerdict !== "FAIL" || !verifiedCriterion(a, graph)) {
    return pending(a?.legalVerdict === "PASS" ? "이 관측값은 기준 이탈이 없습니다." : "원 시험의 관측값과 적용 기준을 확인하세요.");
  }
  const originalTest = a.resolvedTest.id;
  if (context.testId && a.resolvedTest.id !== context.testId) recheck.push("지정한 시험과 판정에 쓴 시험이 다릅니다.");
  if (context.workType && (!context.workId || !workTests(graph, context.workId).some((test) => test.id === originalTest))) {
    recheck.push("공종과 시험의 연결을 확인하세요.");
  }
  if (requiresSeparateCriteria(context.workId, originalTest)) recheck.push("해당 공종의 별도 설계기준과 시방서를 확인하세요.");
  if (context.ncrId && (!selected || !a.candidateNonconformance.some((c) => c.id === selected.id))) {
    recheck.push("지정한 부적합 유형이 시험 결과와 맞지 않습니다.");
  }
  if (recheck.length) return pending("원 시험과 부적합 유형을 대조하세요.");

  const { projectName, location, ncrRef, requiredAction, actionTaken, retestReportNo, reinspectionRecord } = f;
  const description = `${a.resolvedTest.name} — ${a.comparison}`;
  const common = { projectName, description };
  const workType = context.workId === context.workType && context.workId ? graph.get(context.workId)?.name : context.workType;
  drafts.push({
    docId: "ncr",
    formValues: {
      ...common, documentId: ncrRef, location, workType, detectionMethod: "시험",
      referenceCriterion: a.applicableCriterion, observedValue: a.observation,
      ...(selected ? {
        possibleCauses: selected.possibleCauses,
        requiredEvidence: selected.requiredEvidence.map((doc) => doc.name),
      } : {}),
    },
  });
  if (!selected) recheck.push("부적합 유형을 확인하고 원인 후보와 필요한 증빙을 대조하세요.");
  if (!ncrRef) recheck.push("원 부적합 보고서 번호를 확인하세요.");
  if (!actionTaken) recheck.push("실제로 이행한 조치와 증빙을 확인하세요.");
  if (requiredAction) {
    drafts.push({ docId: "corrective_action_request", formValues: { ...common, ncrRef, requiredAction, actionTaken } });
  }

  // 다른 시험·다른 기준의 결과는 같은 건으로 전사하지 않는다. 연결해도 서명과 종결은 비워 둔다.
  const results: string[] = [];
  if (f.retestObservation) {
    if (!retest || retest.resolvedTest?.id !== a.resolvedTest.id || retest.criterionId !== a.criterionId ||
        retest.applicableCriterion !== a.applicableCriterion || retest.legalVerdict === "UNDETERMINED" ||
        // 같은 표와 조항이어도 호칭강도·부재 등 적용 조건이 다를 수 있다.
        !isDeepStrictEqual(parseContext(a.observation), parseContext(retest.observation))) {
      recheck.push("재시험 항목·기준·관측값을 원 성적서와 대조하세요.");
    } else {
      const gaps = traceGaps(a.observation, retest.observation, f);
      recheck.push(...gaps);
      if (!gaps.length) results.push(`재시험 — ${retest.observation} (${retest.comparison})`);
      if (!gaps.length && retest.legalVerdict === "FAIL") recheck.push("재시험도 기준 이탈입니다. 추가 조치를 검토하세요.");
      if (!gaps.length && retest.marginalWarning) recheck.push(retest.marginalWarning.note);
    }
  } else if (retestReportNo) recheck.push("재시험 성적서의 실제 관측값을 확인하세요.");
  retestLinked = results.length > 0 && Boolean(actionTaken);
  if (reinspectionRecord) results.push(`재검측 — ${reinspectionRecord}`);
  if (!results.length) recheck.push("조치 뒤 재시험 또는 재검측 기록을 확인하세요.");
  if (actionTaken) {
    drafts.push({
      docId: "nc_corrective_result",
      formValues: {
        ...common, location, ncrRef, actionTaken,
        ...(results.length ? { actionResult: results.join("\n") } : {}),
        ...(retestLinked && retestReportNo ? { retestReportNo } : {}),
      },
    });
  }
  return pending(recheck.length ? "재확인 목록과 필수 누락을 보완하세요." :
    "담당자가 원자료·대상 일치와 조치 효과를 확인하고 종결 또는 추가 조치를 결정하세요.");
}
