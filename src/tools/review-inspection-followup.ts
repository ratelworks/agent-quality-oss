/** 검측 원본과 재측정본을 같은 부재·같은 기준에서 대조한다. kbd: 00-index.md#1-2 */
import { isDeepStrictEqual as same } from "node:util";
import { z } from "zod";
import { ERROR_CODES, QualityMcpError } from "../lib/errors.js";
import { buildResponse } from "../lib/response.js";
import type { ToolSpec } from "../lib/types.js";
import type { OntologyGraph } from "../ontology/graph.js";
import { inspectionField, ORIGINALS, readInspectionRecord, type Check } from "./review-inspection-evidence.js";

export const spec: ToolSpec = {
  name: "review_inspection_followup",
  description: "부재별 검측 원본과 재검측 자료를 대조해 담당자에게 물을 질문과 아직 확인할 항목을 돌려준다. [근거 제공용 · 최종 판정은 품질관리자·감리원·발주자]",
  inputSchema: {
    type: "object",
    properties: {
      initial: { type: "object", description: "최초 검측 원본 cask.qc-records/1" },
      history: { type: "array", items: { type: "object" }, description: "최초와 이번 사이의 재검측 원본 전체를 시간순으로 입력" },
      current: { type: "object", description: "동일 부재의 전체 재검측본 cask.qc-records/1" },
    },
    required: ["initial"],
    additionalProperties: false,
  },
};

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

type Status = "mismatch" | "missing" | "no_criterion" | "rechecked" | "unverified";
type RecordReview = ReturnType<typeof readInspectionRecord>;

function assertSameTarget(first: RecordReview, next: RecordReview) {
  const identity = ({ trace, drawingDigest }: RecordReview) =>
    ({ ...trace, sources: [...trace.sources].sort(), drawingDigest });
  if (!same(identity(first), identity(next))) {
    throw new QualityMcpError(ERROR_CODES.INVALID_INPUT, "현장·도면 판본·부재·구획·타설 차수·배치·전표·시료가 같은 재검측본만 연결하세요.");
  }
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

function classify(row: Check): Status | undefined {
  if (row.status === "not_applicable") return undefined;
  if (row.status !== "match") return row.status;
  if (row.id === "bar.grade") return typeof row.actual === "string" && row.actual.trim() && row.actual === row.expected ? undefined : "unverified";
  if (!inspectionField(row.id) && row.id !== "bar.layout" && row.id !== "bar.shape") return undefined;
  const ok = comparison(row);
  return ok === true ? undefined : ok === false ? "mismatch" : "unverified";
}

function methodReferences(raw: unknown, keys: string[]) {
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

function issue(row: Check, status: Status, first?: Check) {
  const { id, refs, expected, actual } = row;
  const original = ORIGINALS.get(id.split(".")[0]!) ?? "검측 원본";
  const [title, unit] = inspectionField(id) ?? [original, ""];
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
  const fingerprints = new Map<string, Check[]>();
  for (const record of next ? [...prior, next] : prior) {
    assertSameTarget(first, record);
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
  const latest = new Map((next ?? first).checks.map((r) => [r.id, r]));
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
    // 부재 검측 1판의 출처 순서는 도면, 시방, 측정 기록이다. 재측정표는 달라질 수 있다.
    const changed = before && (!same(before.expected, after.expected) ||
      !same(before.refs.slice(0, 2), after.refs.slice(0, 2)) ||
      (before.status === "not_applicable") !== (after.status === "not_applicable"));
    if (changed) issues.push(issue(after, "unverified", before));
    else if (now) issues.push(issue(after, now));
    else if (was) {
      const confirmed = after.status === "match" && new Set(after.refs.slice(0, 3).map((s) => s.trim())).size === 3 &&
        (comparison(after) === true || (id === "bar.grade" && after.actual === after.expected));
      issues.push(issue(after, confirmed ? "rechecked" : "unverified"));
    }
  }
  const pending = issues.filter((item) => item.status !== "rechecked").map((item) => item.id);
  const withheld = (next ?? first).withheld;
  const methodRefs = methodReferences(initial, first.recheck.map((c) => c.id));
  return { trace: first.trace, issues, pending, withheld, methodRefs,
    recordDigest: first.recordDigest, recheckDigest: next?.recordDigest ?? null, reviewOnly: true, autoPromote: false, canStart: false,
    readyForReview: !!next && issues.length > 0 && !pending.length && !withheld.length };
}

export function run(args: { initial: unknown; current?: unknown; history?: unknown[] }, graph: OntologyGraph) {
  const result = compareInspection(args.initial, args.current, args.history);
  return buildResponse(spec.name, graph.version, result,
    [{ type: "project_meta", id: "cask.qc-records/1", priority: 1, sourceStatus: "unknown", note: "부재 검측 원본과 재검측 기록을 대조하세요." }],
    { required: true, reason: result.readyForReview ? "재측정 원본과 현장 조치 내용을 담당자가 확인하세요." : "미결 항목과 보류 사유를 담당자가 확인하세요." });
}
