/** 검측 원본과 재측정본을 같은 대상·같은 기준에서 대조한다. kbd: 00-index.md#1-2 */
import { isDeepStrictEqual as same } from "node:util";
import { ERROR_CODES, QualityMcpError } from "../lib/errors.js";
import { buildResponse } from "../lib/response.js";
import type { ToolSpec } from "../lib/types.js";
import type { OntologyGraph } from "../ontology/graph.js";
import { FIELD_SCHEMA, isFieldRecord, reviewFieldRecord, type Check } from "../lib/inspection-record.js";
import { RECORDS, inspectionField, ORIGINALS, readImportedRecord, classifyImported, confirmedImport, methodReferences } from "../lib/inspection-import.js";

export const spec: ToolSpec = {
  name: "review_inspection_followup",
  description: "현장 검측 원본과 재검측 자료를 대조해 담당자에게 물을 질문과 아직 확인할 항목을 돌려준다. [근거 제공용 · 최종 판정은 품질관리자·감리원·발주자]",
  inputSchema: {
    type: "object",
    properties: {
      initial: { type: "object", description: "최초 검측표 quality.inspection/1 또는 가져온 부재별 원본" },
      history: { type: "array", items: { type: "object" }, description: "최초와 이번 사이의 재검측 원본 전체를 시간순으로 입력" },
      current: { type: "object", description: "최초와 같은 형식·검측 대상의 전체 재검측표" },
    },
    required: ["initial"],
    additionalProperties: false,
  },
};

type Status = "mismatch" | "missing" | "no_criterion" | "rechecked" | "unverified";
type RecordReview = ReturnType<typeof readInspectionRecord>;

function readInspectionRecord(input: unknown) {
  return isFieldRecord(input) ? reviewFieldRecord(input) : readImportedRecord(input);
}

function classify(row: Check): Status | undefined {
  if (!row.field) return classifyImported(row);
  return row.status === "match" || row.status === "not_applicable" ? undefined : row.status;
}

function assertSameTarget(first: RecordReview, next: RecordReview) {
  const identity = ({ trace, drawingDigest }: RecordReview) =>
    "sources" in trace ? { ...trace, sources: [...trace.sources].sort(), drawingDigest } : trace;
  if (!same(identity(first), identity(next))) {
    throw new QualityMcpError(ERROR_CODES.INVALID_INPUT, "최초 검측과 같은 현장·대상·번호의 재검측표를 사용하세요. 부재별 자료는 도면·구획·차수·시료도 확인하세요.");
  }
}

function issue(row: Check, status: Status, first?: Check) {
  const { id, refs, expected, actual } = row;
  const original = row.field ? refs[1]! : ORIGINALS.get(id.split(".")[0]!) ?? "검측 원본";
  const [title, unit] = row.field ? [row.field.name, row.field.unit] : inspectionField(id) ?? [original, ""];
  const value = typeof actual === "number" ? " " + actual + unit : "";
  const question = {
    missing: title + " 실측 기록이 없습니다. 측정값과 사진 또는 기록지를 확인해 주시겠어요?",
    mismatch: title + value + "가 기준과 다릅니다. 조치 내용과 재측정 기록을 확인해 주시겠어요?",
    no_criterion: title + "의 적용 기준과 시방서 위치를 확인해 주시겠어요?",
    unverified: title + "의 최초 기준과 재검측 원본을 함께 확인해 주시겠어요?",
    rechecked: title + value + " 재측정 기록과 원본이 맞는지 확인해 주시겠어요?",
  }[status];
  return { id, title, status, question, original, refs, expected, actual, ...(first ? { firstExpected: first.expected, firstRefs: first.refs } : {}) };
}

export function compareInspection(initial: unknown, current?: unknown, history: unknown[] = []) {
  if (history.length && current === undefined) throw new QualityMcpError(ERROR_CODES.INVALID_INPUT, "이번 재검측본을 함께 보내세요.");
  const first = readInspectionRecord(initial);
  const next = current === undefined ? undefined : readInspectionRecord(current);
  const prior = [first, ...history.map(readInspectionRecord)];
  const original = new Map<string, Check>();
  const flagged = new Set<string>();
  const sheets = new Set<string>();
  const fingerprints = new Map<string, Check[]>();
  for (const record of next ? [...prior, next] : prior) {
    assertSameTarget(first, record);
    if ("recordRef" in record) {
      if (sheets.has(record.recordRef)) throw new QualityMcpError(ERROR_CODES.INVALID_INPUT, "재검측에는 새 기록 번호나 위치를 사용하세요.");
      sheets.add(record.recordRef);
    }
    if (record.recordDigest) {
      const previous = fingerprints.get(record.recordDigest);
      if (previous && !same(previous, record.checks)) {
        throw new QualityMcpError(ERROR_CODES.INVALID_INPUT, "같은 원본 지문에 검측값이 다릅니다.");
      }
      fingerprints.set(record.recordDigest, record.checks);
    }
    if (record === next) continue;
    for (const row of record.checks) {
      if (!original.has(row.id)) original.set(row.id, row);
      if (classify(row)) flagged.add(row.id);
    }
  }
  const latest = new Map<string, Check>((next ?? first).checks.map((r) => [r.id, r]));
  const issues: ReturnType<typeof issue>[] = [];
  for (const id of new Set([...original.keys(), ...latest.keys()])) {
    const before = original.get(id);
    const after = latest.get(id);
    const was = flagged.has(id);
    if (!after) {
      issues.push(issue(before!, "unverified"));
      continue;
    }
    const now = classify(after);
    // 직접 입력은 기준 출처를, 연동 자료는 도면과 시방을 고정한다. 실측표는 달라진다.
    const fixed = after.field ? 1 : 2;
    const changed = before && (!same(before.expected, after.expected) ||
      !same(before.field, after.field) || !same(before.refs.slice(0, fixed), after.refs.slice(0, fixed)) ||
      (before.status === "not_applicable") !== (after.status === "not_applicable"));
    if (changed) issues.push(issue(after, "unverified", before));
    else if (now) issues.push(issue(after, now));
    else if (was) {
      const confirmed = after.field ? after.status === "match" : confirmedImport(after);
      issues.push(issue(after, confirmed ? "rechecked" : "unverified"));
    }
  }
  const pending = issues.filter((item) => item.status !== "rechecked").map((item) => item.id);
  const withheld = (next ?? first).withheld;
  const methodRefs = isFieldRecord(initial) ? [] : methodReferences(initial, first.recheck.map((c) => c.id));
  return { trace: first.trace, issues, pending, withheld, methodRefs,
    recordDigest: first.recordDigest, recheckDigest: next?.recordDigest ?? null, reviewOnly: true, autoPromote: false, canStart: false,
    readyForReview: !!next && issues.length > 0 && !pending.length && !withheld.length };
}

export function run(args: { initial: unknown; current?: unknown; history?: unknown[] }, graph: OntologyGraph) {
  const result = compareInspection(args.initial, args.current, args.history);
  return buildResponse(spec.name, graph.version, result,
    [{ type: "project_meta", id: isFieldRecord(args.initial) ? FIELD_SCHEMA : RECORDS, priority: 1, sourceStatus: "unknown", note: "검측 원본과 재검측 기록을 대조하세요." }],
    { required: true, reason: result.readyForReview ? "재측정 원본과 현장 조치 내용을 담당자가 확인하세요." : "미결 항목과 보류 사유를 담당자가 확인하세요." });
}
