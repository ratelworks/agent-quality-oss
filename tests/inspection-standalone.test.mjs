// 현장 검측표만 사용해 문서와 재검측을 잇는다. 연동 계정·프로그램·원도면을 준비하지 않는다.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { callTool } from "../build/tool-registry.js";
import { OntologyGraph } from "../build/ontology/graph.js";
import { loadOntologySync } from "../build/ontology/loader.js";

const graph = new OntologyGraph(loadOntologySync());
const initial = JSON.parse(readFileSync(new URL("../examples/inspection.json", import.meta.url)));
const current = JSON.parse(readFileSync(new URL("../examples/reinspection.json", import.meta.url)));
const call = (name, args) => callTool(name, args, { graph });
const review = input => call("review_inspection_evidence", input);
const compare = (next, first = initial) => call("review_inspection_followup", { initial: first, current: next });

// kbd-case: 00-index.md#1-2/직접검측
test("직접 적은 검측표에서 기준과 측정을 대조하고 결과와 서명을 비운 초안 두 종을 만든다", async () => {
  const response = await review(initial);
  const r = response.result;
  assert.equal(r.sourceSchema, "quality.inspection/1");
  assert.deepEqual(r.recheck.map(row => row.status), ["mismatch", "missing"]);
  assert.deepEqual(r.drafts.map(row => row.docId), ["inspection_checklist", "inspection_request"]);
  assert.match(r.drafts[0].formValues.items[0].criterion, /40mm 이상.*예제 시방/);
  for (const draft of r.drafts) {
    const { result } = await call("generate_quality_document", { ...draft, format: "md" });
    assert.match(result.markdown, /피복두께/);
    assert.doesNotMatch(result.markdown, /37mm/);
    assert.deepEqual(result.problems, []);
    assert.equal((await call("review_quality_document", draft)).result.verdict, "needs_revision");
  }
  const next = await compare(current);
  assert.deepEqual(next.result.pending, []);
  assert.equal(next.result.readyForReview, true);
  assert.deepEqual(next.result.issues.map(i => i.status), ["rechecked", "rechecked"]);
  assert.deepEqual(next.result.methodRefs, []);
  for (const output of [response, next]) {
    assert.equal(output.basis.find(b => b.type === "project_meta").id, initial.schema);
    assert.equal(output.result.canStart, false);
    assert.equal(output.result.autoPromote, false);
    assert.equal(output.humanCheckpoint.required, true);
  }
});

test("도면·타설 정보 없이 수치 범위와 문자 기준을 대조하고 이름·단위·출처가 바뀌면 보류한다", async () => {
  const sheet = { ...initial, location: "자재 보관소", workType: "반입 확인", items: [
    { id: "온도", name: "온도", unit: "℃", min: -5, max: 5, actual: -5, basis: "가상 확인표 가" },
    { id: "분류", name: "자재 분류", expected: "가형", actual: "나형", basis: "가상 확인표 나" },
  ] };
  assert.deepEqual((await review(sheet)).result.checks.map(r => r.status), ["match", "mismatch"]);
  const second = structuredClone(sheet);
  second.recordRef = "다음 기록";
  second.items[1].actual = "가형";
  assert.equal((await compare(second, sheet)).result.readyForReview, true);
  for (const alter of [r => r.items.pop(), r => r.items[0].name = "두께",
    r => r.items[0].min = 30, r => r.items[0].basis = "개정 시방", r => r.items[0].unit = "cm",
    r => r.items[0].actual = 39]) {
    const next = structuredClone(current);
    alter(next);
    const { result } = await compare(next);
    assert.equal(result.readyForReview, false);
    assert.ok(result.pending.length > 0);
  }
});

test("다른 검측표와 섞거나, 출처·범위가 틀리거나, 직접 일치로 표시한 입력을 거절한다", async () => {
  for (const key of ["project", "inspectionId", "workType", "location"]) {
    await assert.rejects(compare({ ...current, [key]: "다른 값" }));
  }
  await assert.rejects(compare({ ...current, recordRef: initial.recordRef }));
  await assert.rejects(compare(JSON.parse(readFileSync(new URL("../examples/inspection-evidence.json", import.meta.url)))));
  for (const edit of [r => r.items.push(r.items[0]), r => delete r.items[0].min, r => r.items[0].max = 35,
    r => r.items[0].basis = " ", r => r.items[0].status = "match", r => r.canStart = true, r => r.items[0].actual = "42"]) {
    const bad = structuredClone(initial);
    edit(bad);
    await assert.rejects(review(bad));
  }
});

test("별도 설정 없이 홈에 저장한 검측을 다시 열어 재측정과 담당자 확인을 마친다", t => {
  const home = mkdtempSync(join(tmpdir(), "quality-home-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  function run(input, fails = false) {
    const r = spawnSync(process.execPath, [resolve("build/cli.js"), "followup"], {
      cwd: home, env: { HOME: home, USERPROFILE: home, PATH: process.env.PATH }, input: JSON.stringify(input), encoding: "utf8",
    });
    assert.equal(r.status, fails ? 1 : 0, r.stderr);
    if (!fails) return JSON.parse(r.stdout);
  }
  const open = { op: "open", initial, assignee: "현장 담당", dueOn: "2026-12-31" };
  const row = run(open);
  assert.equal(row.sourceRef, initial.recordRef);
  assert.equal(row.state, "pending");
  assert.ok(existsSync(join(home, ".agent-quality-oss", "followups")));
  const reversed = { ...initial, items: [...initial.items].reverse() };
  assert.equal(run({ ...open, initial: reversed }).id, row.id);
  run({ ...open, initial: { ...initial, location: "다른 위치" } }, true);
  const other = run({ ...open, initial: { ...initial, inspectionId: "검측-02" } });
  assert.notEqual(other.id, row.id);
  const receipt = { op: "acknowledge", project: initial.project, id: row.id, reviewer: "품질 담당", confirmationRef: "확인 기록 1" };
  run({ ...receipt, revision: row.revision }, true);
  const next = run({ op: "reinspect", current, id: row.id, revision: row.revision, action: "간격 조정 및 재측정" });
  assert.equal(next.evidenceRef, current.recordRef);
  assert.equal(next.state, "awaiting_review");
  const done = run({ ...receipt, revision: next.revision });
  assert.equal(done.state, "acknowledged");
  assert.equal(done.canStart, false);
  assert.deepEqual(run({ op: "list", project: initial.project }).items.map(r => r.id), [other.id]);
});
