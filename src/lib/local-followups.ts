/** 명령줄 전용 재확인 기록. 공개 서버와 도구 호출에서는 이 저장소에 접근하지 않는다. */
import { createHash, randomUUID } from "node:crypto";
import { existsSync, linkSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { z } from "zod";
import { getStorageRoot } from "../config/paths.js";
import { FIELD_SCHEMA, isFieldRecord, reviewFieldRecord } from "./inspection-record.js";
import { canonicalize } from "./response.js";
import { compareInspection } from "../tools/review-inspection-followup.js";

const label = z.string().trim().min(1).max(240).refine(v => !/^(?:미정|미확인|미입력|미지정|미제출|없음|N\/?A|TBD|[-.]+)$/i.test(v));
const date = z.iso.date();
const key = z.string().regex(/^[a-f0-9]{64}$/);
const record = z.record(z.string(), z.json());
const project = { project: label };
const evidence = { evidenceRef: label, photoRefs: z.array(label).max(30).default([]) };
const initial = { ...project, assignee: label, dueOn: date, sourceRef: label, initial: record };
const update = { ...project, id: key, revision: z.int().positive() };
const command = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("open"), ...initial, photoRefs: evidence.photoRefs }),
  z.strictObject({ op: z.literal("reinspect"), ...update, ...evidence, action: label, current: record }),
  z.strictObject({ op: z.literal("acknowledge"), ...update, reviewer: label, confirmationRef: label }),
  z.strictObject({ op: z.literal("list"), ...project, workTypes: z.array(label).min(1).optional(), through: date.optional(), includeAcknowledged: z.boolean().default(false) }),
]);
const entry = z.strictObject({
  ...initial, id: key, revision: z.int().positive(), beforePhotos: evidence.photoRefs,
  inspections: z.array(z.strictObject({ ...evidence, action: label, current: record })),
  receipt: z.strictObject({ reviewer: label, confirmationRef: label }).optional(),
});
type Entry = z.infer<typeof entry>;

function hash(value: unknown) {
  return createHash("sha256").update(canonicalize(value)).digest("hex");
}

// 행 순서나 원도면 목록의 순서가 달라도 같은 원자료다.
function identity(initial: Entry["initial"]) {
  if (initial.schema === FIELD_SCHEMA) {
    const { project, inspectionId } = reviewFieldRecord(initial).trace;
    return hash([FIELD_SCHEMA, project, inspectionId]);
  }
  const { trace, checks, recordDigest, drawingDigest } = initial;
  const location = trace && typeof trace === "object" && !Array.isArray(trace)
    ? { ...trace, sources: Array.isArray(trace.sources) ? [...trace.sources].sort() : trace.sources } : trace;
  return hash([location, drawingDigest, recordDigest, Array.isArray(checks) ? checks.map(canonicalize).sort() : checks]);
}

function latest(dir: string, id: string): Entry | undefined {
  const folder = join(dir, id);
  if (!existsSync(folder)) return;
  const revision = Math.max(0, ...readdirSync(folder).filter((name) => /^[1-9]\d*\.json$/.test(name)).map((name) => parseInt(name, 10)));
  if (!revision) return;
  const saved = entry.parse(JSON.parse(readFileSync(join(folder, revision + ".json"), "utf8")));
  if (saved.id !== id || saved.revision !== revision || hash(saved.project) !== basename(dir)) {
    throw new Error("재확인 기록의 현장·번호·판을 확인하세요.");
  }
  return saved;
}

// 작성 중인 파일을 다른 호출이 읽지 않는다. 같은 판의 동시 저장은 하나만 성공한다.
function append(dir: string, data: Entry) {
  const folder = join(dir, data.id);
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const temp = join(folder, randomUUID() + ".tmp");
  writeFileSync(temp, JSON.stringify(data), { flag: "wx", mode: 0o600 });
  try {
    linkSync(temp, join(folder, data.revision + ".json"));
  } finally {
    unlinkSync(temp);
  }
}

function summary(data: Entry) {
  const reinspection = data.inspections.at(-1);
  const review = compareInspection(data.initial, reinspection?.current, data.inspections.slice(0, -1).map(r => r.current));
  if (review.trace.project !== data.project) throw new Error("원본의 현장과 요청 현장이 다릅니다.");
  const { initial: _initial, inspections, ...details } = data;
  const state = data.receipt ? "acknowledged" : review.readyForReview ? "awaiting_review" : "pending";
  return { ...details, ...review, state, evidence: inspections.map(({ current, ...item }) => item), action: reinspection?.action, evidenceRef: reinspection?.evidenceRef,
    afterPhotos: reinspection?.photoRefs ?? [] };
}

// 직접 작성한 검측표는 현장과 기록 위치를 한 번만 받는다.
function fromSheet(input: unknown) {
  if (!input || typeof input !== "object" || !("op" in input)) return input;
  const opening = input.op === "open";
  const sheet = opening && "initial" in input ? input.initial
    : input.op === "reinspect" && "current" in input ? input.current : undefined;
  if (!isFieldRecord(sheet)) return input;
  const key = opening ? "sourceRef" : "evidenceRef";
  const filled: Record<string, unknown> = { project: sheet.project, [key]: sheet.recordRef, ...input };
  if (filled[key] !== sheet.recordRef || filled.project !== sheet.project) {
    throw new Error("검측표에 적은 현장과 기록 위치를 사용하세요.");
  }
  return filled;
}

export function localFollowup(input: unknown) {
  const parsed = command.safeParse(fromSheet(input));
  if (!parsed.success) throw new Error("명령과 현장·담당자·기한·원본·증빙을 확인하세요. " +
    parsed.error.issues.map((e) => e.path.join(".")).join(", "));
  const args = parsed.data;
  const dir = join(getStorageRoot(), "followups", hash(args.project));
  if (args.op === "list") {
    const names = existsSync(dir) ? readdirSync(dir) : [];
    const items = names.filter((name) => key.safeParse(name).success).flatMap((id) => {
      const data = latest(dir, id);
      if (!data || (args.through && data.dueOn > args.through) || (data.receipt && !args.includeAcknowledged)) return [];
      return [summary(data)];
    });
    return { project: args.project, workTypes: args.workTypes, items: items.sort((a, b) => a.dueOn.localeCompare(b.dueOn) || a.id.localeCompare(b.id)) };
  }
  if (args.op === "open") {
    const { op, photoRefs, ...fields } = args;
    const id = identity(args.initial);
    const data: Entry = { ...fields, beforePhotos: photoRefs, id, revision: 1, inspections: [] };
    const result = summary(data);
    const prior = latest(dir, id);
    if (prior) {
      if (!sameAssignment(prior, args)) throw new Error("같은 검측의 담당자·기한 또는 원본이 다릅니다. 기존 기록을 확인하세요.");
      return summary(prior);
    }
    if (!result.pending.length) throw new Error("재확인할 검측 항목이 없습니다.");
    append(dir, data);
    return result;
  }
  const data = latest(dir, args.id);
  if (!data || data.receipt || data.revision !== args.revision) throw new Error("최신 미결 건의 번호와 판을 다시 조회하세요.");
  if (args.op === "reinspect") {
    const { action, evidenceRef, photoRefs, current } = args;
    if (evidenceRef === data.sourceRef || data.inspections.some((r) => r.evidenceRef === evidenceRef)) throw new Error("새 재검측 증빙을 지정하세요.");
    data.inspections.push({ action, evidenceRef, photoRefs, current });
  } else {
    if (!summary(data).readyForReview) throw new Error("미결 사항과 재측정 기록을 먼저 확인하세요.");
    data.receipt = { reviewer: args.reviewer, confirmationRef: args.confirmationRef };
  }
  data.revision++;
  const result = summary(data);
  append(dir, data);
  return result;
}

function sameAssignment(saved: Entry, request: Extract<z.infer<typeof command>, { op: "open" }>) {
  if (request.initial.schema === FIELD_SCHEMA) {
    // 검측 번호가 같아도 원본을 바꾼 요청은 재전송이 아니다.
    const content = (data: Entry["initial"]) => {
      const { trace, checks } = reviewFieldRecord(data);
      return hash([trace, checks.map(canonicalize).sort()]);
    };
    if (content(saved.initial) !== content(request.initial)) return false;
  }
  return saved.assignee === request.assignee && saved.dueOn === request.dueOn && saved.sourceRef === request.sourceRef &&
    identity(saved.initial) === identity(request.initial) && hash(saved.beforePhotos) === hash(request.photoRefs);
}
