// kbd: 00-index.md#1-3
// 시방서가 정한 구간과 성적서의 관측값을 대조한다. 내장 합부 판정과 섞지 않는다.
import { activeCriteria } from "../knowledge/work-tests.js";
import { z } from "zod";
import type { OntologyGraph } from "../ontology/graph.js";
import { projectRowsOf } from "../knowledge/test-standard-links.js";
import { ERROR_CODES, QualityMcpError } from "./errors.js";
import { buildResponse } from "./response.js";
import { schemaLegalBasisRefs } from "../tools/_compile-common.js";
import { evidenceText } from "./draft.js";

const key = z.string().trim().refine((v) => !!evidenceText(v));
const identity = {
  sourceRef: key.describe("문서 번호와 쪽·조항 등 원본 위치"),
  specification: key.describe("시험 대상의 규격·등급과 적용 조건"),
  rowId: key.describe("해당 시험의 projectRows에 있는 시험 기준 행 id"),
  unit: key.describe("원문에 기재된 단위"),
};
const pair = z.strictObject({
  limit: z.strictObject({ ...identity, min: z.number().optional(), max: z.number().optional() }),
  reading: z.strictObject({ ...identity, sampleId: key, value: z.number() }),
});
const list = z.array(pair);
export type Comparison = z.infer<typeof pair>;
export const projectChecksSchema = {
  type: "array",
  description: "내장 합격 기준이 없는 시험에서만 사용. 해당 자재·시험의 시방서 한계(이상·이하)와 시료별 성적서 값을 각각 원문대로 입력. observations와 동시 사용 불가.",
  items: z.toJSONSchema(pair, { target: "draft-7" }),
};
// 공통 도구 입력 검사기가 지원하는 키워드만 제공한다.
delete projectChecksSchema.items.$schema;

export function compareProjectValues(graph: OntologyGraph, testId: string | undefined,
  material: string | undefined, input: Comparison[]) {
  const parsed = list.safeParse(input);
  const test = testId ? graph.get(testId, "TestItem") : undefined;
  if (!parsed.success || !parsed.data.length || !test) {
    throw new QualityMcpError(ERROR_CODES.INVALID_INPUT, "시험 id와 시방서·성적서 두 원본의 위치, 규격, 단위, 시험 행과 시료 정보를 확인하세요.");
  }
  const criteria = activeCriteria(graph, test.id);
  const rows = new Map(projectRowsOf(test, criteria).map((r) => [r.rowId, r]));
  const targets = (test.relations.targetMaterial ?? []).map((id) => graph.get(id, "Material"));
  // 한 성적서의 같은 행·시료에서 값이 둘이면 둘 다 확인 전까지 보류한다.
  const recordKey = ({ reading }: Comparison) => JSON.stringify([reading.sourceRef, reading.rowId, reading.sampleId]);
  const counts = new Map<string, number>();
  for (const record of parsed.data) {
    const id = recordKey(record);
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const checks = parsed.data.map(({ limit, reading }) => {
    const pending: string[] = [];
    const row = rows.get(limit.rowId);
    if (criteria.some((c) => c.meta.sourceStatus === "verified")) pending.push("내장 기준과의 충돌 여부를 먼저 검토하세요. 기존 관측값 판정을 사용하세요.");
    if (counts.get(recordKey({ limit, reading })) !== 1) pending.push("같은 성적서와 시험 행에 시료가 중복됩니다. 재측정 기록은 구분해서 적으세요.");
    // 자재의 검색 별칭에는 세부 제품명과 강종도 있다. 상위 자재로 합쳐 대조하지 않는다.
    if (material !== undefined && !targets.some((m) => m && [m.id, m.name, m.name.split(" (")[0]].includes(material.trim()))) {
      pending.push("시험 대상 자재의 정식 이름이나 자재 id를 입력하고 세부 규격은 두 원본에서 대조하세요.");
    }
    if (!row || !row.item.trim() || reading.rowId !== limit.rowId) pending.push("두 원본에서 같은 시험종목과 자재의 기준 행을 선택하세요.");
    if (limit.specification !== reading.specification) pending.push("등급·규격과 적용 조건이 다릅니다.");
    if (limit.sourceRef === reading.sourceRef) pending.push("시방서와 성적서의 출처를 구분하세요.");
    if (limit.unit !== reading.unit || row?.unit !== limit.unit) pending.push("단위와 정량 시험 여부를 확인하세요. 단위는 환산하지 않습니다.");
    const { min, max } = limit;
    if ([reading.value, min, max].some((v) => v !== undefined && (v < 0 || v > Number.MAX_SAFE_INTEGER))) pending.push("측정값과 입력 범위의 부호와 크기를 확인하세요.");
    if ((min == null && max == null) || (min != null && max != null && min > max)) pending.push("적용 가능한 하한 또는 상한을 확인하세요.");
    if (!row || pending.length) return { limit, reading, pending, status: "held", draft: null };
    const outside = (min != null && reading.value < min) || (max != null && reading.value > max);
    const range = [min != null && `${min} ${limit.unit} 이상`, max != null && `${max} ${limit.unit} 이하`].filter(Boolean).join(" · ");
    const draft = { docId: "test_report_review", formValues: {
      testItem: `${row.category} · ${row.item} · ${reading.specification}`,
      criterionRef: `${limit.sourceRef} · ${range}`,
      reportedValue: `${reading.value} ${reading.unit} (${reading.sampleId} · ${reading.sourceRef})`,
    } };
    return { limit, reading, pending, status: outside ? "outside" : "within", draft };
  });
  return buildResponse("chain_test_report_review", graph.version, {
    projectChecks: checks, reviewOnly: true,
    summary: {
      total: checks.length, outside: checks.filter((c) => c.status === "outside").length,
      held: checks.filter((c) => c.status === "held").length,
      note: "입력한 현장 기준과 개별 측정값의 대조입니다. 원문 진위, 적용 조건과 전체 시험의 적합 여부는 담당자가 확인합니다.",
    },
  }, [
    { type: "ontology", id: test.id, priority: 2 },
    ...checks.flatMap(({ limit, reading }, i) => [limit, reading].map((doc, j) => ({
      type: "project_meta", id: `project-record:${i + 1}:${j + 1}`, priority: 1, note: doc.sourceRef,
      sourceStatus: "unknown" as const,
    }))),
    ...[...new Set(checks.filter((c) => c.draft).map((c) => c.limit.rowId))].map((id) => ({
      type: "law_text", id: "quality_guideline:별표 2", section: id, priority: 2,
      note: "대조한 시험종목의 출처. 수치 범위는 현장 문서에서 입력한 값입니다.",
    })),
    ...schemaLegalBasisRefs(graph, "test_report_review"),
  ], { required: true, reason: "시방서 원문과 적용 범위, 시험방법과 시료 기록을 대조한 후 담당자가 판정하세요." });
}
