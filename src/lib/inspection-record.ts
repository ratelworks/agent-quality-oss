/** 현장에서 직접 적은 검측표의 기준과 실측값을 대조한다. kbd: 00-index.md#1-2 */
import { z } from "zod";
import { ERROR_CODES, QualityMcpError } from "./errors.js";

export const FIELD_SCHEMA = "quality.inspection/1";
const label = z.string().trim().min(1).max(240).regex(/^[^\r\n]+$/);
const item = { id: label, name: label, basis: label };
const measurement = z.strictObject({
  ...item, unit: label, min: z.number().optional(), max: z.number().optional(), actual: z.number().nullable(),
}).refine(({ min, max }) => min === undefined ? max !== undefined : max === undefined || min <= max);
const observation = z.strictObject({ ...item, expected: label, actual: label.nullable() });
const record = z.strictObject({
  schema: z.literal(FIELD_SCHEMA), project: label, inspectionId: label, location: label, workType: label,
  recordRef: label, items: z.array(z.union([measurement, observation])).min(1),
});

type Value = z.infer<ReturnType<typeof z.json>>;
export type Check = {
  id: string;
  status: "match" | "mismatch" | "missing" | "no_criterion" | "not_applicable";
  actual: Value;
  expected: Value;
  refs: string[];
  field?: { name: string; unit: string };
};

function checkItem(row: z.infer<typeof measurement> | z.infer<typeof observation>, recordRef: string): Check {
  const { id, name, basis, actual } = row;
  let matches: boolean;
  if ("expected" in row) matches = row.actual === row.expected;
  else matches = row.actual !== null && (row.min === undefined || row.actual >= row.min)
    && (row.max === undefined || row.actual <= row.max);
  return {
    id, field: { name, unit: "unit" in row ? row.unit : "" }, refs: [basis, recordRef], actual,
    expected: "expected" in row ? row.expected : { min: row.min ?? null, max: row.max ?? null },
    status: actual === null ? "missing" : matches ? "match" : "mismatch",
  };
}

export function isFieldRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === "object" && input !== null && "schema" in input && input.schema === FIELD_SCHEMA;
}

export function reviewFieldRecord(input: unknown) {
  const parsed = record.safeParse(input);
  if (!parsed.success) {
    const path = parsed.error.issues[0]?.path.join(".");
    throw new QualityMcpError(ERROR_CODES.INVALID_INPUT,
      "현장·검측번호·위치·공종·기록 위치와 항목별 기준·단위·실측값을 확인하세요." + (path ? " (" + path + ")" : ""));
  }
  const { project, inspectionId, location, workType, recordRef, items } = parsed.data;
  if (new Set(items.map(row => row.id)).size !== items.length) {
    throw new QualityMcpError(ERROR_CODES.INVALID_INPUT, "같은 검측표 안에서 항목 번호가 중복됩니다.");
  }
  const checks = items.map(row => checkItem(row, recordRef));
  const summary = { match: 0, mismatch: 0, missing: 0, no_criterion: 0, not_applicable: 0 };
  for (const row of checks) summary[row.status]++;
  const recheck = checks.filter(row => row.status !== "match").map(({ id, status, refs }) =>
    ({ id, status, refs, original: recordRef }));
  const criteria = items.map(row => {
    const requirement = "expected" in row ? row.expected : [
      row.min !== undefined && row.min + row.unit + " 이상",
      row.max !== undefined && row.max + row.unit + " 이하",
    ].filter(Boolean).join(", ");
    return { checkItem: row.name, criterion: requirement + " (" + row.basis + ")" };
  });
  return {
    trace: { project, inspectionId, location, workType }, recordRef, recordDigest: null, drawingDigest: null,
    checks, summary, recheck, withheld: [],
    drafts: [
      { docId: "inspection_checklist", formValues: { locationAndPart: location, workType, items: criteria } },
      { docId: "inspection_request", formValues: { locationAndWork: location + " · " + workType,
        inspectionPart: location, inspectionItems: criteria.map(c => c.checkItem).join(", ") } },
    ],
    guidance: "직접 입력한 현장 기준과 대조했습니다. 적용 기준과 실측 기록, 판정과 서명은 담당자가 확인하세요.",
  };
}
