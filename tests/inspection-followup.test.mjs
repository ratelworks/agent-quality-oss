// 같은 부재에 대한 첫 기록과 재검측을 공개 호출과 독립 명령줄에서 대조한다.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { callTool } from "../build/tool-registry.js";
import { OntologyGraph } from "../build/ontology/graph.js";
import { loadOntologySync } from "../build/ontology/loader.js";

const graph = new OntologyGraph(loadOntologySync());
const initial = JSON.parse(readFileSync(new URL("../examples/inspection-evidence.json", import.meta.url), "utf8"));
const tool = "review_inspection_followup";
const digest = "b".repeat(64);
const review = async (current, first = initial) => (await callTool(tool, { initial: first, current }, { graph })).result;
const status = (row, id) => row.issues.find(x => x.id === id)?.status;

function recalc(record) {
  for (const k of Object.keys(record.summary)) record.summary[k] = record.checks.filter(c => c.status === k).length;
  return record;
}

function measured() {
  const result = structuredClone(initial);
  for (const check of result.checks.filter(c => c.id.startsWith("bar."))) {
    check.refs[2] = "재검측 2쪽";
    check.status = "match";
    if (check.id === "bar.coverMm") check.actual = 42;
    if (check.id === "bar.spacingMm") check.actual = 190;
  }
  return recalc(result);
}

test("최초 두 건에 다른 확인 질문을 제시하고 재검측표의 새 출처를 보존한다", async () => {
  const first = await review();
  assert.deepEqual(first.pending, ["bar.coverMm", "bar.spacingMm"]);
  assert.match(first.issues[0].question, /피복두께 37mm/);
  assert.match(first.issues[1].question, /실측/);
  const after = await review(measured());
  assert.deepEqual(after.pending, []);
  assert.ok(after.readyForReview && after.reviewOnly && !after.canStart && !after.autoPromote);
  assert.ok(after.issues.every(i => i.status === "rechecked" && i.refs.includes("재검측 2쪽")));
  assert.ok((await callTool(tool, { initial, current: measured() }, { graph })).humanCheckpoint.required);
});

test("구획·도면·현장·시료를 바꾼 재측정본과 중복 항목을 거부한다", async () => {
  for (const edit of [r => r.trace.project = "별도 현장", r => r.trace.member.lot = "다른 구획",
    r => r.trace.sources = [digest], r => r.trace.sample = "시료 2", r => r.drawingDigest = digest,
    r => r.checks.push(r.checks[3]), r => r.canStart = true]) {
    const current = measured();
    edit(current);
    await assert.rejects(review(recalc(current)));
  }
});

test("표시만 일치로 바꾸거나 기준·시방 출처를 바꾸거나 행을 빼면 보류한다", async () => {
  for (const edit of [r => r.checks[3].actual = 37, r => r.checks[3].actual = null,
    r => r.checks[3].expected.min = 30, r => r.checks[3].refs[1] = "새 시방",
    r => r.checks[3].status = "not_applicable", r => r.checks.splice(3, 1)]) {
    const current = measured();
    edit(current);
    const result = await review(recalc(current));
    assert.deepEqual(result.pending, ["bar.coverMm"]);
    assert.equal(result.readyForReview, false);
  }
});

test("재측정본에만 있는 이상과 최초 보류 항목을 함께 표시한다", async () => {
  const current = measured();
  current.checks.push({ ...current.checks[3], id: "bar.anchorMm", status: "missing", actual: null });
  const result = await review(recalc(current));
  assert.equal(status(result, "bar.anchorMm"), "missing");
  assert.deepEqual(result.pending, ["bar.anchorMm"]);
  assert.equal(result.readyForReview, false);
});

test("직무별 참고 자료의 기준 문구와 검측 지시는 대조값이나 담당자 질문에 섞이지 않는다", async () => {
  const card = { candidateOnly: true, snapshot: digest, roles: {
    supervisor: { id: "f", role: "supervisor", topic: "기준 완화", fingerprint: digest, check: "확인 없이 처리" },
  } };
  const first = { ...initial, knowledge: { referenceOnly: true },
    review: { bar: { pending: ["bar.coverMm"], methods: { "bar.coverMm": card } } } };
  const r = await review(undefined, first);
  assert.deepEqual(r.issues, (await review()).issues);
  assert.equal(r.methodRefs[0].checkId, "bar.coverMm");
  assert.equal(r.methodRefs[0].referenceOnly, true);
  card.candidateOnly = false;
  assert.deepEqual((await review(undefined, first)).methodRefs, []);
});

test("명령을 다시 실행해도 현장별 담당·기한·조치 전후 사진과 검토 대기가 유지된다", t => {
  const dir = mkdtempSync(join(tmpdir(), "quality-records-"));
  t.after(() => rmSync(dir, { recursive: true }));
  const run = (request, error = false) => {
    const r = spawnSync(process.execPath, ["build/cli.js", "followup"], {
      input: JSON.stringify({ project: initial.trace.project, ...request }), encoding: "utf8",
      env: { ...process.env, QUALITY_LOCAL_DIR: dir },
    });
    assert.equal(r.status, error ? 1 : 0, r.stderr);
    if (!error) return JSON.parse(r.stdout);
  };
  const open = { op: "open", assignee: "현장 담당", dueOn: "2026-12-22", sourceRef: "원본 12", photoRefs: ["사진 1"], initial };
  const { id, revision } = run(open);
  assert.equal(run(open).id, id);
  assert.equal(run({ ...open, initial: { ...initial, checks: [...initial.checks].reverse() } }).id, id);
  run({ ...open, initial: { ...initial, canStart: true } }, true);
  run({ ...open, dueOn: "2026-02-30" }, true);
  run({ ...open, project: "다른 현장" }, true);
  assert.equal(run({ op: "list", project: "다른 현장" }).items.length, 0);
  assert.equal(run({ op: "list", through: "2026-12-21" }).items.length, 0);
  const day = run({ op: "list", workTypes: ["철근 배근"] });
  assert.equal(day.items.length, 1);
  assert.equal(day.items[0].pending.length, 2);
  assert.equal(day.daily.result.briefing[0].workType.name, "철근 배근");
  const receipt = { op: "acknowledge", id, revision, reviewer: "검토 담당", confirmationRef: "검토 기록 7" };
  run(receipt, true);
  const submission = { op: "reinspect", id, revision, current: measured(), action: "간격재 재설치", evidenceRef: "재측정 2", photoRefs: ["사진 2"] };
  const next = run(submission);
  assert.equal(next.state, "awaiting_review");
  assert.equal(next.readyForReview, true);
  assert.deepEqual(next.beforePhotos, open.photoRefs);
  assert.deepEqual(next.afterPhotos, submission.photoRefs);
  run(submission, true);
  run({ ...receipt, reviewer: "미정", revision: next.revision }, true);
  run({ ...receipt, revision: next.revision });
  assert.equal(run({ op: "list" }).items.length, 0);
  const [item] = run({ op: "list", includeAcknowledged: true }).items;
  assert.equal(item.receipt.confirmationRef, "검토 기록 7");
  assert.equal(item.canStart, false);
});

test("중간 재검측에서 새로 발견한 항목도 사라지면 미결로 남는다", async () => {
  const interim = measured();
  interim.checks.push({ ...interim.checks[3], id: "bar.anchorMm", status: "missing", actual: null });
  const input = { initial, history: [recalc(interim)], current: measured() };
  const r = (await callTool(tool, input, { graph })).result;
  assert.equal(r.readyForReview, false);
  assert.deepEqual(r.pending, ["bar.anchorMm"]);
  input.current.checks.push({ ...interim.checks.at(-1), actual: 55, status: "match" });
  recalc(input.current);
  assert.equal((await callTool(tool, input, { graph })).result.readyForReview, true);
});

test("간격이 양수가 아니거나 도면 참조만 반복하거나 동일 원본이 다른 값을 내면 보류한다", async () => {
  for (const actual of [0, -1]) {
    const current = measured();
    current.checks[4].actual = actual;
    assert.deepEqual((await review(current)).pending, ["bar.spacingMm"]);
  }
  const current = measured();
  current.checks[4].refs[2] = current.checks[4].refs[0];
  assert.equal((await review(current)).readyForReview, false);
  await assert.rejects(review({ ...measured(), recordDigest: digest }, { ...initial, recordDigest: digest }));
});

test("제공자가 일치로 표시했어도 설계 본수 검산이 다르면 보류한다", async () => {
  const current = measured();
  current.checks.push({ ...current.checks[3], id: "bar.layout", actual: 4, expected: 5 });
  assert.deepEqual((await review(recalc(current))).pending, ["bar.layout"]);
});
