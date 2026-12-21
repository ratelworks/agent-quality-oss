/** 선택 입력인 도면 대조 결과·구획별 대조표·검토 요약을 검증한다. kbd: 00-index.md#1-2 */
import { z } from "zod";
import { ERROR_CODES, QualityMcpError } from "./errors.js";
import type { Check } from "./inspection-record.js";

export const RECORDS = "cask.qc-records/1";
export const AUDIT = "cask.qc-audit/1";
export const COOPER = "cask.cooper-qc/1";
const GROUPS = ["bar", "mix", "delivery", "strength"] as const;
const STATUS = z.enum(["match", "mismatch", "missing", "no_criterion", "not_applicable"]);
const label = z.string().refine((value) => value.trim().length > 0);
const count = z.int().nonnegative();
const digest = z.string().regex(/^[a-f0-9]{64}$/i);
const identifiers = z.array(label).refine((ids) => new Set(ids).size === ids.length);
const control = { reviewOnly: z.literal(true), canStart: z.literal(false), autoPromote: z.literal(false) };
const records = z.object({
  ...control, schema: z.literal(RECORDS),
  recordDigest: digest.optional(), drawingDigest: digest.nullish(),
  trace: z.object({
    project: z.string().nullable(), sources: z.array(digest),
    member: z.object({ id: z.string().nullable(), lot: z.string().nullable(),
      pourStep: z.int().nullable(), ref: z.string().nullable() }),
    batch: z.string().nullable(), ticket: z.string().nullable(), sample: z.string().nullable(),
  }),
  summary: z.record(STATUS, count),
  checks: z.array(z.object({
    correction: z.string().optional(), next: z.string().optional(),
    id: label, status: STATUS, refs: z.array(label), expected: z.json(), actual: z.json(),
  })).min(1),
});
const audit = z.object({
  ...control, schema: z.literal(AUDIT), autoPromote: control.autoPromote.optional(),
  checks: z.array(z.object({
    id: label, lot: label, ref: label, basis: z.string().nullable(),
    kind: z.enum(["cover", "sampling", "standard", "core", "indirect", "waterBinder", "displayRatio"]),
    status: z.enum(["이상", "보류", "일치"]), facts: z.record(z.string(), z.json()),
  })).min(1),
  recheck: identifiers,
});
const cooper = z.object({
  ...control, schema: z.literal(COOPER), orchestrator: z.literal("Cooper"),
  inputs: digest, sessions: count, priorChecks: count,
  cases: z.record(label, z.object({
    questions: z.int().positive(), retry: identifiers, unresolved: identifiers, submission: digest,
  })),
});
const reportSchema = z.discriminatedUnion("schema", [records, audit, cooper]);
type Report = z.infer<typeof records>;

// 서류에 옮길 수 있는 현장 기준만 지정한다. 검산값·계산 중간값은 대조 목록에 남긴다.
const FIELDS = new Map<string, [string, string]>([
  ["bar.grade", ["철근 강종", ""]], ["bar.diameterMm", ["철근 지름", "mm"]],
  ["bar.count", ["배근 본수", "본"]], ["bar.cutMm", ["가공 길이", "mm"]],
  ["bar.coverMm", ["피복두께", "mm"]], ["bar.spacingMm", ["철근 간격", "mm"]],
  ["bar.lapMm", ["이음 길이", "mm"]], ["bar.anchorMm", ["정착 길이", "mm"]],
  ["mix.addedWaterKg", ["투입 수량", "kg"]], ["mix.effectiveWaterKg", ["유효 수량", "kg"]],
  ["mix.cementKg", ["시멘트 계량", "kg"]], ["mix.wcPct", ["물시멘트비", "%"]],
  ["delivery.slumpMm", ["슬럼프", "mm"]], ["delivery.transitMinutes", ["운반 시간", "분"]],
  ["strength.count", ["공시체 수", "개"]], ["strength.meanMPa", ["평균 압축강도", "MPa"]],
]);
const WORKS = { bar: "철근 가공 및 조립", mix: "콘크리트 배합", delivery: "콘크리트 반입", strength: "콘크리트 압축강도 시험" };
export const ORIGINALS = new Map([
  ["member", "도면 개정판과 타설 구획표"], ["bar", "철근 가공표와 배근 상세도"],
  ["mix", "승인 배합표와 계량 기록"], ["delivery", "반입전표와 현장 시험일지"],
  ["strength", "시료 채취·양생 대장과 개별 시험성적서"],
]);
const DESIGN_CHECKS = new Map([["bar.count", "bar.layout"], ["bar.cutMm", "bar.shape"]]);
const SPECIMEN = /^strength\.(\d+)\./;
const limits = z.strictObject({ min: z.number().nullable(), max: z.number().nullable() });

// 방법 카드는 참고 자료다. 현장 기준이나 현장에 전달하는 질문을 덮지 않는다.
const method = z.object({
  id: z.string().min(1), role: z.string().min(1), topic: z.string().min(1),
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
});
const references = z.object({
  knowledge: z.object({ referenceOnly: z.literal(true) }),
  review: z.record(z.string(), z.object({
    pending: z.array(z.string()),
    methods: z.record(z.string(), z.object({
      candidateOnly: z.literal(true), snapshot: z.string().regex(/^[a-f0-9]{64}$/),
      roles: z.record(z.string(), method),
    })),
  })),
});

function requireValid(ok: unknown, message: string): asserts ok {
  if (!ok) throw new QualityMcpError(ERROR_CODES.INVALID_INPUT, message);
}

export function inspectionField(id: string): [string, string] | null {
  const specimen = /^strength\.(\d+)\.(mpa|ageDays)$/.exec(id);
  return FIELDS.get(id) ?? (specimen && (specimen[2] === "mpa"
    ? [`공시체 ${specimen[1]} 압축강도`, "MPa"] : [`공시체 ${specimen[1]} 재령`, "일"]));
}

function criterionRow({ id, status, expected, refs }: Check) {
  if (status === "no_criterion" || status === "not_applicable" || !refs.length) return [];
  const field = inspectionField(id);
  if (!field || (id === "mix.addedWaterKg" && typeof expected === "number")) return [];
  const [checkItem, unit] = field;
  let value: string;
  if (id === "bar.grade" && typeof expected === "string" && expected.trim()) value = expected;
  else if (typeof expected === "number") value = `${expected}${unit}`;
  else {
    const range = limits.safeParse(expected);
    if (!range.success) return [];
    const { min, max } = range.data;
    if (min === null && max === null) return [];
    requireValid(min === null || max === null || min <= max, "허용 범위의 하한과 상한을 확인하세요.");
    value = [min !== null && `${min}${unit} 이상`, max !== null && `${max}${unit} 이하`].filter(Boolean).join(", ");
  }
  return [{ checkItem, criterion: `${value} (${refs.join(" · ")})` }];
}

function hasConnectedRecords(group: typeof GROUPS[number], rows: Map<string, Check>, trace: Report["trace"]) {
  if (group === "bar") return true;
  const matched = (id: string) => rows.get(id)?.status === "match";
  const sameId = (id: string) => {
    const row = rows.get(id);
    return row?.status === "match" && typeof row.actual === "string" && row.actual.trim() !== "" && row.actual === row.expected;
  };
  if (group === "mix") return sameId("mix.mixId");
  if (!sameId("delivery.mixId") || !matched("delivery.ticket") || !trace.ticket ||
      rows.get("delivery.ticket")?.actual !== trace.ticket) return false;
  if (rows.get("mix")?.status !== "not_applicable") {
    const batch = rows.get("delivery.batch");
    if (!matched("mix.link") || !sameId("mix.mixId") || !matched("delivery.batch") ||
        !trace.batch || !Array.isArray(batch?.actual) || !Array.isArray(batch.expected) ||
        batch.actual[0] !== trace.batch || batch.expected[0] !== trace.batch ||
        batch.actual[1] !== rows.get("delivery.mixId")?.actual || batch.expected[1] !== rows.get("mix.mixId")?.actual ||
        batch.actual[1] !== batch.expected[1] || batch.actual[2] !== batch.expected[2]) return false;
  }
  if (group === "delivery") return true;
  if (!matched("delivery.link") || !sameId("strength.ticket") || rows.get("strength.ticket")?.actual !== trace.ticket ||
      !matched("strength.count") || !trace.sample) return false;
  for (const key of ["strength.collection", "strength.collectionLink"]) {
    if (rows.has(key) && !matched(key)) return false;
  }
  const specimens = new Set<string>();
  for (const id of rows.keys()) {
    const key = SPECIMEN.exec(id)?.[1];
    if (key) specimens.add(key);
  }
  if (!specimens.size || specimens.size !== rows.get("strength.count")?.actual ||
      specimens.size !== rows.get("strength.count")?.expected) return false;
  for (let i = 1; i <= specimens.size; i++) {
    const key = `strength.${i}`;
    const sample = rows.get(key + ".sample");
    if (sample?.status !== "match" || sample.actual !== trace.sample || sample.expected !== trace.sample ||
        (rows.has(key + ".origin") && !matched(key + ".origin"))) return false;
  }
  return true;
}

export function readImportedRecord(raw: unknown) {
  const parsed = records.safeParse(raw);
  requireValid(parsed.success, "부재별 검측 원본과 필수 항목을 확인하세요.");
  const result = reviewRecords(parsed.data);
  for (const id of ["member.drawing", "member.source"]) {
    requireValid(result.checks.some((c) => c.id === id && c.status === "match"), "도면 판본과 부재의 연결을 먼저 확인하세요.");
  }
  return result;
}

function reviewRecords(report: Report) {
  const { trace, checks, summary } = report;
  const byId = new Map(checks.map((c) => [c.id, c]));
  requireValid(byId.size === checks.length, "검측 항목 번호가 중복됩니다.");
  for (const status of STATUS.options) {
    requireValid(summary[status] === checks.filter((c) => c.status === status).length, "검측 항목과 상태별 건수가 다릅니다.");
  }
  const { id, lot, ref, pourStep } = trace.member;
  const drawing = byId.get("member.drawing");
  const source = byId.get("member.source");
  requireValid(source, "부재의 원본 대조 기록이 필요합니다.");
  const linked = drawing?.status === "match" && source.status === "match";
  if (linked) {
    // 대조 결과를 다른 현장이나 타설 구획으로 옮겨 붙이지 않는다.
    requireValid(id?.trim() && lot?.trim() && ref && ref.trim() && pourStep && pourStep > 0 &&
      trace.project?.trim() && trace.sources.length, "현장과 원도면, 부재, 구획, 타설 차수를 확인하세요.");
    for (const [row, keys] of [[drawing, [id]], [source, [id, lot, pourStep]]] as const) {
      const { expected, actual } = row;
      const refs = Array.isArray(actual) ? actual[keys.length] : null;
      requireValid(Array.isArray(expected) && Array.isArray(actual) &&
        keys.every((v, i) => v === expected[i] && v === actual[i]) &&
        expected[keys.length] === ref && Array.isArray(refs) && refs.includes(ref) &&
        row.refs.includes(ref), "부재 대조 결과와 원도면 참조가 다릅니다.");
    }
  }
  const drafts = [];
  const withheld: { group: string; reason: string }[] = [];
  const location = `${lot} · ${id} · ${pourStep}차 (${ref})`;
  for (const group of GROUPS) {
    const link = byId.get(`${group}.link`);
    const bare = byId.get(group);
    requireValid(bare ? !link && bare.status !== "match" : link, "공종별 기록 연결 여부를 확인하세요.");
    if (bare?.status === "not_applicable") continue;
    if (!linked || link?.status !== "match") {
      withheld.push({ group, reason: "도면·부재와 해당 기록의 연결을 확인하세요." });
      continue;
    }
    const { expected, actual } = link;
    requireValid(Array.isArray(expected) && Array.isArray(actual) && expected.length === actual.length &&
      expected.every((v, i) => v === actual[i]) && expected[0] === id && expected[1] === lot &&
      (expected.length === 2 || (expected.length === 3 && (expected[2] === pourStep || expected[2] === trace.project)) ||
        (expected.length === 4 && expected[2] === pourStep && expected[3] === trace.project)),
      "검측 기록의 현장·부재·구획·타설 차수가 다릅니다.");
    // 전표와 시료 식별자가 맞아야 해당 기록을 같은 묶음의 근거로 쓸 수 있다.
    if (!hasConnectedRecords(group, byId, trace)) {
      withheld.push({ group, reason: "배합·전표·시료의 식별자와 공시체 묶음을 확인하세요." });
      continue;
    }
    const items = checks.filter((c) => c.id.startsWith(group + ".")).flatMap((c) => {
      requireValid(ref && c.refs.includes(ref), "항목별 원도면 참조가 부재와 다릅니다.");
      const verify = DESIGN_CHECKS.get(c.id);
      const design = verify && byId.get(verify);
      if (design && (design.status !== "match" || typeof design.actual !== "number" || design.actual !== design.expected)) {
        withheld.push({ group, reason: `${c.id} 기준의 산출 근거(${verify})를 확인하세요.` });
        return [];
      }
      return criterionRow(c);
    });
    if (!items.length) {
      withheld.push({ group, reason: "옮길 수 있는 기준과 원문 위치를 확인하세요." });
      continue;
    }
    const workType = WORKS[group];
    drafts.push(
      { docId: "inspection_checklist", formValues: { locationAndPart: location, workType, items } },
      { docId: "inspection_request", formValues: { locationAndWork: `${location} · ${workType}`,
        inspectionPart: id, inspectionItems: items.map((item) => item.checkItem).join(", ") } },
    );
  }
  const recheck = checks.filter((c) => c.status !== "match" && c.status !== "not_applicable")
    .map(({ id, status, refs }) => ({ id, status, refs, original: ORIGINALS.get(id.split(".")[0]!) ?? "원기록" }));
  return { trace, recordDigest: report.recordDigest ?? null, drawingDigest: report.drawingDigest ?? null,
    summary, checks, recheck, drafts, withheld,
    guidance: linked ? "검측 기준과 출처를 확인하고 실측 결과와 판정은 담당자가 기입하세요."
      : "도면 판본과 부재·구획을 확인할 수 없어 위치가 필요한 서류 작성을 보류했습니다." };
}

function reviewAudit({ checks, recheck }: z.infer<typeof audit>) {
  requireValid(new Set(checks.map((c) => c.id)).size === checks.length, "대조표 항목 번호가 중복됩니다.");
  const pending = checks.filter((c) => c.status !== "일치");
  const ids = new Set(recheck);
  requireValid(pending.length === ids.size && pending.every((c) => ids.has(c.id)), "재확인 목록과 대조 결과가 다릅니다.");
  return { checks, recheck: pending, drafts: [], guidance: "구획별 자료 위치에서 적용 근거와 원기록을 다시 확인하세요." };
}

function reviewCases({ cases, inputs, sessions }: z.infer<typeof cooper>) {
  const reviews = Object.entries(cases).map(([caseId, item]) => {
    const retried = new Set(item.retry);
    requireValid(retried.size <= item.questions && item.unresolved.every((id) => retried.has(id)), "질문 수와 항목 번호를 확인하세요.");
    return { caseId, ...item };
  });
  requireValid(reviews.length, "검토한 사례가 필요합니다.");
  const recheck = reviews.flatMap(({ caseId, unresolved, submission }) =>
    unresolved.map((questionId) => ({ caseId, questionId, submission })));
  return { inputs, sessions, reviews, recheck, drafts: [],
    guidance: "미결 질문이 없어도 검토 요약에는 답변과 측정값이 없습니다. 사례별 원답과 검측 원본을 대조하세요." };
}

export function reviewImportedEvidence(input: unknown) {
  const parsed = reportSchema.safeParse(input);
  requireValid(parsed.success, "검측 자료 형식 또는 필수 항목을 확인하세요. 검토 전용 원본 한 건이 필요합니다.");
  const report = parsed.data;
  const review = report.schema === RECORDS ? reviewRecords(report)
    : report.schema === AUDIT ? reviewAudit(report) : reviewCases(report);
  return { schema: report.schema, review };
}

// 제공자가 일치 표시만 바꿔도 재측정한 것으로 세지 않는다.
function comparison({ id, expected, actual }: Check): boolean | undefined {
  if (typeof actual !== "number" || actual < 0 ||
      (id === "bar.spacingMm" && actual === 0)) return undefined;
  if (typeof expected === "number") return actual === expected;
  if (typeof expected !== "object" || !expected || Array.isArray(expected)) return undefined;
  const { min, max } = expected;
  if ((min === null && max === null) ||
    !(min === null || typeof min === "number") || !(max === null || typeof max === "number") ||
    Object.keys(expected).some((key) => key !== "min" && key !== "max")) return undefined;
  return (min === null || actual >= min) && (max === null || actual <= max);
}

export function classifyImported(row: Check) {
  if (row.status === "not_applicable") return undefined;
  if (row.status !== "match") return row.status;
  if (row.id === "bar.grade") return typeof row.actual === "string" && row.actual.trim() && row.actual === row.expected ? undefined : "unverified";
  if (!inspectionField(row.id) && row.id !== "bar.layout" && row.id !== "bar.shape") return undefined;
  const ok = comparison(row);
  return ok === true ? undefined : ok === false ? "mismatch" : "unverified";
}

export function methodReferences(raw: unknown, keys: string[]) {
  const parsed = references.safeParse(raw);
  if (!parsed.success) return [];
  return keys.flatMap((id) => {
    const group = parsed.data.review[id.split(".")[0]!];
    const entry = group?.methods[id];
    if (!entry || !group?.pending.includes(id)) return [];
    return Object.entries(entry.roles).filter(([role, item]) => item.role === role)
      .map(([, item]) => ({ checkId: id, snapshot: entry.snapshot, ...item, referenceOnly: true }));
  });
}

export function confirmedImport(row: Check) {
  return row.status === "match" && new Set(row.refs.slice(0, 3).map(s => s.trim())).size === 3 &&
    (comparison(row) === true || (row.id === "bar.grade" && row.actual === row.expected));
}
