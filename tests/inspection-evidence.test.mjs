// 공개 도구 호출 경로에서 검측 자료와 서류 사이의 계약을 확인한다.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { callTool } from "../build/tool-registry.js";
import { OntologyGraph } from "../build/ontology/graph.js";
import { loadOntologySync } from "../build/ontology/loader.js";

const graph = new OntologyGraph(loadOntologySync());
const example = readFileSync(new URL("../examples/inspection-evidence.json", import.meta.url), "utf8");
const review = "review_inspection_evidence";
const call = (name, input) => callTool(name, input, { graph });
const result = async (name, input) => (await call(name, input)).result;
const guard = { reviewOnly: true, canStart: false, autoPromote: false };

function recalculate(input) {
  for (const status of Object.keys(input.summary)) {
    input.summary[status] = input.checks.filter((c) => c.status === status).length;
  }
  return input;
}

function recordWithConcrete() {
  const input = JSON.parse(example);
  Object.assign(input.trace, { ticket: "V1", sample: "X" });
  input.checks = input.checks.filter((c) => !["delivery", "strength"].includes(c.id));
  function append(id, actual, expected = actual, status = "match") {
    input.checks.push({ id, status, actual, expected, refs: ["S-01/R2", "기록 1행"] });
  }
  append("delivery.link", ["B-01", "1층 A구획"]);
  append("delivery.mixId", "A");
  append("delivery.ticket", "V1", "반입전표 번호·시각");
  append("delivery.slumpMm", 170, { min: 130, max: 170 });
  append("strength.link", ["B-01", "1층 A구획"]);
  append("strength.ticket", "V1");
  append("strength.count", 2);
  append("strength.1.sample", "X");
  append("strength.1.mpa", 20, { min: 21, max: null }, "mismatch");
  append("strength.2.sample", "X");
  append("strength.2.mpa", 30, { min: 21, max: null });
  append("strength.meanMPa", 25, { min: 25, max: null });
  return recalculate(input);
}

test("표준 입력으로 받은 부재 기준을 요청서와 체크리스트에 옮기고 판정·서명·실측은 남겨 둔다", async () => {
  const cli = spawnSync(process.execPath, ["build/cli.js", "call", review, "--inputJson", "-"], { input: example, encoding: "utf8" });
  assert.equal(cli.status, 0, cli.stderr);
  const output = JSON.parse(cli.stdout);
  assert.equal(output.humanCheckpoint.required, true);
  const r = output.result;
  for (const [k, v] of Object.entries(guard)) assert.equal(r[k], v);
  assert.deepEqual(r.recheck.map((c) => c.id), ["bar.coverMm", "bar.spacingMm"]);
  assert.equal(r.checks.find((c) => c.id === "bar.coverMm").actual, 37);
  assert.deepEqual(r.drafts.map((d) => d.docId), ["inspection_checklist", "inspection_request"]);
  const checklist = r.drafts[0].formValues;
  assert.match(checklist.locationAndPart, /1층 A구획 · B-01 · 1차/);
  assert.match(checklist.items[0].criterion, /40mm 이상.*S-01\/R2.*시방 3쪽/);
  assert.deepEqual(Object.keys(checklist.items[0]), ["checkItem", "criterion"]);
  for (const draft of r.drafts) {
    const generated = await result("generate_quality_document", { ...draft, format: "md" });
    assert.match(generated.markdown, /피복두께/);
    assert.doesNotMatch(generated.markdown, /37mm/);
    assert.deepEqual(generated.unknownKeys, []);
    assert.deepEqual(generated.problems, []);
    assert.ok(generated.missingRequired.length > 0);
    assert.equal((await result("review_quality_document", draft)).verdict, "needs_revision");
  }
});

test("도면 불일치·구획 미확인·기준 미지정과 상세도 상충을 구분한다", async () => {
  for (const id of ["member.drawing", "member.source", "bar.link"]) {
    const input = JSON.parse(example);
    input.checks.find((c) => c.id === id).status = "mismatch";
    assert.deepEqual((await result(review, recalculate(input))).drafts, []);
  }
  const input = JSON.parse(example);
  input.checks.find((c) => c.id === "bar.coverMm").status = "no_criterion";
  for (const [id, status] of [["bar.layout", "mismatch"], ["bar.count", "match"]]) {
    input.checks.push({ id, status, actual: 5, expected: status === "match" ? 5 : 6, refs: [input.trace.member.ref, "배근표"] });
  }
  const r = await result(review, recalculate(input));
  assert.deepEqual(r.drafts[0].formValues.items.map((i) => i.checkItem), ["철근 간격"]);
  assert.ok(r.withheld.some((w) => w.reason.includes("bar.layout")));
});

test("평균이 기준과 같아도 개별 미달을 남기고 시료·전표가 달라지면 연결된 서류만 보류한다", async () => {
  const input = recordWithConcrete();
  const r = await result(review, input);
  assert.equal(r.drafts.length, 6);
  assert.ok(r.recheck.some((c) => c.id === "strength.1.mpa"));
  assert.ok(!r.recheck.some((c) => c.id === "strength.meanMPa"));
  for (const [id, n] of [["strength.2.sample", 4], ["strength.ticket", 4], ["delivery.ticket", 2]]) {
    const copy = structuredClone(input);
    Object.assign(copy.checks.find((c) => c.id === id), { actual: "다른 번호", status: "mismatch" });
    assert.equal((await result(review, recalculate(copy))).drafts.length, n);
  }
  input.checks.push({ ...input.checks.at(-1), id: "strength.3.mpa" });
  assert.equal((await result(review, recalculate(input))).drafts.length, 4);
});

test("승인 신호, 다른 버전, 연결 모순, 중복·누락·집계 변조는 거절한다", async () => {
  for (const edit of [
    (x) => { x.canStart = true; }, (x) => { x.autoPromote = true; }, (x) => { x.reviewOnly = false; },
    (x) => { x.schema = "cask.qc-records/2"; }, (x) => { x.trace.member.lot = "다른 구획"; },
    (x) => { x.checks[2].actual[0] = "다른 부재"; }, (x) => { x.summary.match++; },
    (x) => { x.checks[3].refs = ["다른 판본"]; },
    (x) => { x.checks.push(x.checks[0]); recalculate(x); }, (x) => { x.checks.pop(); recalculate(x); },
  ]) {
    const input = JSON.parse(example);
    edit(input);
    await assert.rejects(call(review, input), (e) => e.code === "INVALID_INPUT");
  }
});

test("현장 대조표는 구획과 원본 위치를 보존하며 재확인 목록을 대조한다", async () => {
  const base = { kind: "cover", basis: "시방 발췌", facts: { lowMm: 35 } };
  const input = { schema: "cask.qc-audit/1", reviewOnly: true, canStart: false, checks: [
    { ...base, id: "1", lot: "A", ref: "조회 1행", status: "일치" },
    { ...base, id: "2", lot: "B", ref: "조회 2행", status: "이상" },
    { ...base, id: "3", lot: "A", ref: "조회 3행", status: "보류", basis: null },
  ], recheck: ["2", "3"] };
  const r = await result(review, input);
  assert.deepEqual(r.recheck, input.checks.slice(1));
  assert.deepEqual(r.drafts, []);
  await assert.rejects(call(review, { ...input, recheck: ["1", "2"] }));
});

test("검토 요약은 사례별로 같은 번호를 구분하고 미결 0건도 승인하지 않는다", async () => {
  const item = { questions: 2, submission: "a".repeat(64), retry: ["Q"], unresolved: ["Q"] };
  const input = { ...guard, schema: "cask.cooper-qc/1", orchestrator: "Cooper", inputs: "b".repeat(64),
    sessions: 2, priorChecks: 0, cases: { A: item, B: { ...item, submission: "c".repeat(64) } } };
  const r = await call(review, input);
  assert.deepEqual(r.result.recheck.map((q) => [q.caseId, q.questionId]), [["A", "Q"], ["B", "Q"]]);
  assert.deepEqual(r.result.drafts, []);
  const done = await call(review, { ...input, cases: { A: { ...item, unresolved: [] } } });
  assert.equal(done.humanCheckpoint.required, true);
  assert.equal(done.result.canStart, false);
  assert.deepEqual(done.result.recheck, []);
  await assert.rejects(call(review, { ...input, cases: { A: { ...item, retry: [] } } }));
});

test("공공 공종 코드와 검측 시점에 맞는 증빙을 고른다", async () => {
  for (const [input, id] of Object.entries({ W253: "concrete_placement", W2551: "rebar_placement",
    W254: "formwork_shoring", W0322: "formwork_shoring", W21: "earthwork" })) {
    const hit = (await result("resolve_worktype", { input })).resolved;
    assert.equal(hit.id, "work." + id);
    assert.equal(hit.classification.code, input);
  }
  for (const input of ["W23", "W 23 콘크리트 타설", "W999", "W2551 콘크리트 타설", "철근콘크리트공사 > 철근"]) {
    assert.equal((await result("resolve_worktype", { input })).resolved, null);
  }
  for (const workType of ["W23", "W2551", "없는 공종"]) {
    assert.equal((await call("compile_concrete_pour_references", { workType })).humanCheckpoint.required, true);
  }
  for (const tool of ["compile_inspection_request_references", "compile_inspection_references"]) {
    for (const [stage, name] of [["pre", "before"], ["during", "during"], ["post", "after"]]) {
      const r = await result(tool, { workType: "W253", stage });
      assert.deepEqual(r.checkpoints.map((c) => c.stage), [name]);
    }
    await assert.rejects(call(tool, { workType: "W253", stage: "unknown" }));
  }
  const conflict = await call("compile_inspection_request_references", { workType: "W253", inspectionPoint: "inspection.rebar_placement" });
  assert.equal(conflict.humanCheckpoint.required, true);
  assert.deepEqual(conflict.result.checkpoints, []);
  const workType = "W2551";
  assert.ok((await result("map_quality_basis", { workType })).applicableBasis.some((d) => d.id === "doc.structural_drawing"));
  assert.ok((await call("get_work_quality_profile", { workType })).basis.some((d) => d.id === "doc.structural_drawing"));
  assert.ok((await result("compile_ncr_references", { workType })).ncrs.length);
  const brief = (await result("chain_daily_quality_briefing", { workTypes: [workType] })).briefing[0];
  assert.equal(brief.inspections[0].timing, "before");
  assert.ok(brief.requiredDocs.some((d) => d.id === "doc.inspection_request"));
});

test("설계값·미측정·자재 불일치·오류를 합격 처리하지 않는다", async () => {
  for (const observation of ["공사시방서 공기량 4.5%, 측정값 없음", "공기량 실측 4.5%, 공사시방서 기준 5.0~6.0%",
    "도면 S-301 공기량 4.5%", "공기량 4.5%, 시험 미실시", "공기량 4.5%, 시방 기준 5~6%", "공기량 4.5%, 실측치 미입력"]) {
    const r = await result("evaluate_observation", { observation });
    assert.equal(r.expertAssessment.legalVerdict, "UNDETERMINED", observation);
  }
  const r = await result("chain_test_report_review", { observations: ["이미 측정한 공기량은 4.5%", ""] });
  assert.deepEqual(r.verdicts.map((v) => v.verdict), ["PASS", "ERROR"]);
  assert.equal(r.summary.error, 1);
  assert.doesNotMatch(r.summary.note, /전항 기준 내/);
  for (const args of [{ material: "material.rebar" }, { testItem: "없는 시험" }]) {
    const review = await result("chain_test_report_review", { observations: ["공기량 4.5%"], ...args });
    assert.equal(review.summary.undetermined, 1);
  }
  const ncr = await result("chain_nonconformance_report", { observation: "슬럼프 205mm, 호칭 슬럼프 150mm" });
  assert.ok(ncr.ncrPackage.ncrs.length > 0);
});

test("검측표의 빠진 항목과 기준을 입력값과 생성 본문 양쪽에서 발견한다", async () => {
  const docId = "inspection_checklist";
  for (const item of [{ checkItem: "간격" }, { criterion: "예제 시방서" }, { checkItem: "간격", criterion: "예제 시방서" }]) {
    const formValues = { workType: "철근", locationAndPart: "1층", workQuantity: "1", inspector: "담당자",
      contractorCheckDate: "2026-12-21", items: [item] };
    const expected = item.criterion && item.checkItem ? "ready_for_human_review" : "needs_revision";
    const { markdown } = await result("generate_quality_document", { docId, formValues, format: "md" });
    for (const data of [{ formValues }, { markdown }]) {
      assert.equal((await result("review_quality_document", { docId, ...data })).verdict, expected);
    }
  }
});
