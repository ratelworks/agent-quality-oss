// kbd: 00-index.md#1-1, 00-index.md#1-2, 00-index.md#1-3
import test from "node:test";
import assert from "node:assert/strict";
import { callTool } from "../build/tool-registry.js";
import { OntologyGraph } from "../build/ontology/graph.js";
import { loadOntologySync } from "../build/ontology/loader.js";

const graph = new OntologyGraph(loadOntologySync());
const call = async (name, args) => (await callTool(name, args, { graph })).result;
const workTypes = graph.allOf("WorkType").map((w) => w.id);
const ids = (list) => list.map((r) => r.id).sort();
const inspect = (workType, options = {}) => call("chain_quality_inspection", { workType, ...options });
const report = (args) => call("chain_test_report_review", args);

test("일일 브리핑·공종 검색·검측·계획 근거에서 같은 공종의 시험을 찾는다", async () => {
  const { briefing, unresolvedWorkTypes } = await call("chain_daily_quality_briefing", { workTypes });
  const plan = await call("compile_quality_test_plan_references", { workTypes });
  const planned = [...plan.testItemsByWorkType, ...plan.additionalTests];
  assert.deepEqual(unresolvedWorkTypes, []);
  assert.equal(briefing.length, 19);
  assert.equal(plan.testItemsByWorkType.length, 32);
  assert.deepEqual(plan.additionalTests.map((t) => t.testItem).sort(),
    ["test.asphalt_binder", "test.formwork_stripping_strength", "test.pile_bearing_capacity", "test.steel_weld_inspection"]);
  const tests = new Map();
  for (const work of briefing) {
    const id = work.workType.id;
    const { profile } = await inspect(id);
    const resolved = await call("resolve_worktype", { input: id });
    assert.deepEqual(ids(profile.tests), ids(work.tests), id);
    assert.deepEqual(ids(profile.tests), ids(resolved.relatedTests), id);
    assert.deepEqual(ids(profile.tests), planned.filter((r) => r.workType === id).map((r) => r.testItem).sort(), id);
    for (const t of profile.tests) if (!tests.has(t.id) || t.verifiedCriteria.length) tests.set(t.id, t);
    if (id === "work.formwork_shoring") assert.ok(ids(work.requiredDocs).includes("doc.specimen_record"));
    if (id === "work.hydraulic_structure") {
      assert.deepEqual(ids(work.tests), ["test.soil_compaction", "test.soil_permeability", "test.soil_water_content"]);
      for (const t of work.tests) {
        assert.equal(t.verifiedCriteria.length, 0);
        assert.ok(t.standardRows.length && t.standardRows.every((r) => r.id.startsWith("t09-")));
        assert.ok(t.projectRows.every((r) => r.rowId.startsWith("t09-")));
      }
    }
  }
  assert.equal(tests.size, 33);
  assert.ok(!tests.get("test.compressive_strength").verifiedCriteria.some((c) => graph.get(c.id).meta.deprecated));
  assert.equal(tests.get("test.slump").needsProjectCriteria, true);
  assert.equal([...tests.values()].filter((t) => t.verifiedCriteria.length).length, 8);
  assert.equal([...tests.values()].filter((t) => t.projectRows.length).length, 14);
});

test("검측점별 두 문서가 생성되며 실제 검사와 첨부·서명은 남는다", async () => {
  const points = new Set();
  let count = 0;
  for (const work of workTypes) {
    const { drafts, pending, profile } = await inspect(work, { locationAndPart: "가 구역" });
    assert.deepEqual(pending, []);
    for (const d of drafts) {
      points.add(d.inspectionPoint);
      const { items } = d.checklist.formValues;
      const expected = profile.inspectionCheckpoints.find((p) => p.id === d.inspectionPoint);
      count += items.length;
      assert.ok(items.length > 0);
      assert.equal(items.length, expected.items.length);
      items.forEach((item, i) => {
        assert.ok(item.checkItem && expected.items[i].reference && item.criterion.includes(expected.items[i].reference));
        assert.deepEqual(Object.keys(item).sort(), ["checkItem", "criterion"]);
      });
      assert.equal(d.request.formValues.attachments, undefined);
      for (const draft of [d.checklist, d.request]) {
        const doc = await call("generate_quality_document", { ...draft, format: "md" });
        assert.deepEqual(doc.unknownKeys, []);
        assert.deepEqual(doc.problems, []);
        assert.ok(doc.markdown.includes("가 구역"));
        assert.equal((await call("review_quality_document", draft)).verdict, "needs_revision");
      }
    }
  }
  assert.equal(points.size, 23);
  assert.equal(count, 68);
});

test("시점과 검측점으로 한정하고 해체의 부재별 조건을 모두 남긴다", async () => {
  for (const [stage, n] of [["pre", 6], ["during", 7], ["post", 4]]) {
    const { drafts } = await inspect("콘크리트 타설", { stage });
    assert.equal(drafts.length, 1);
    assert.equal(drafts[0].checklist.formValues.items.length, n);
  }
  const inspectionPoint = "inspection.formwork_stripping";
  const { drafts, profile } = await inspect("거푸집 해체", { inspectionPoint });
  assert.equal(drafts.length, 1);
  const criteria = profile.tests.find((t) => t.id === "test.formwork_stripping_strength").verifiedCriteria;
  assert.equal(criteria.length, 3);
  for (const c of criteria) assert.ok(drafts[0].checklist.formValues.items.some((i) => i.criterion.includes(c.condition)), c.id);
  for (const result of [await inspect("철근 배근", { stage: "after" }), await inspect("콘크리트 타설", { inspectionPoint }), await inspect("양자역학")]) {
    assert.deepEqual(result.drafts, []);
    assert.ok(result.pending.length);
  }
});

test("여러 종목이나 자재는 분리하기 전까지 보류하고 한 종목 안의 겹치는 이름은 허용한다", async () => {
  const observation = "슬럼프 205mm, 호칭 슬럼프 150mm, 공기량 4.5%";
  for (const args of [{ observations: [observation] }, { observations: [observation], testItem: "test.slump" },
    { observations: ["공기량 4.5%"], material: "철근/레미콘" }]) {
    const [v] = (await report(args)).verdicts;
    assert.equal(v.verdict, "UNDETERMINED");
    assert.equal(v.draft, null);
    assert.equal(v.ncrInput, null);
  }
  assert.equal((await call("evaluate_observation", { observation })).expertAssessment.legalVerdict, "UNDETERMINED");
  const { verdicts } = await report({ observations: ["기둥 측면 거푸집 해체 압축강도 4 MPa", "철근 항복강도 410MPa"] });
  assert.deepEqual(verdicts.map((v) => v.verdict), ["FAIL", "UNDETERMINED"]);
  assert.doesNotMatch(JSON.stringify(verdicts[1]), /fck/i);
});

// 실제 기준과 무관한 가상 범위로 두 경계와 양방향 이탈을 시험한다.
const cases = [
  ["rebar_mechanical", "t02-r135", "MPa"], ["asphalt_content", "t07-r066", "%"],
  ["asphalt_marshall", "t07-r068", "N"], ["brick_strength", "t10-r004", "MPa"],
  ["concrete_pavement_strength", "t02-r133", "MPa"], ["geotextile_strength", "t05-r006", "kN/m"],
  ["pile_bearing_capacity", "t01-r015", "kN"], ["scaffold_member", "t04-r001", "kN"],
  ["soil_cbr", "t01-r006", "%"], ["soil_permeability", "t01-r010", "cm/s"],
  ["soil_water_content", "t01-r001", "%"], ["steel_material", "t03-r012", "MPa"],
  ["stone_strength", "t05-r002", "MPa"], ["thermal_conductivity", "t12-r005", "W/mK"],
];
function comparison(rowId, unit, value) {
  const common = { specification: "견본 규격", rowId, unit };
  return {
    limit: { ...common, sourceRef: "시방서 1쪽", min: 2, max: 4 },
    reading: { ...common, sourceRef: "성적서 1쪽", sampleId: "시료 가" + value, value },
  };
}

test("현장 기준 14종은 범위 대조와 원본 위치만 주고 합부·부적합은 만들지 않는다", async () => {
  for (const [name, rowId, unit] of cases) {
    const projectChecks = [1, 2, 4, 5].map((value) => comparison(rowId, unit, value));
    const r = await report({ testItem: "test." + name, projectChecks });
    assert.equal(r.reviewOnly, true);
    assert.deepEqual(r.projectChecks.map((c) => c.status), ["outside", "within", "within", "outside"], name);
    const [c] = r.projectChecks;
    assert.equal(c.ncrInput, undefined);
    assert.equal(c.draft.formValues.verdict, undefined);
    const doc = await call("generate_quality_document", { ...c.draft, format: "md" });
    assert.deepEqual(doc.unknownKeys, []);
    assert.deepEqual(doc.problems, []);
    for (const text of ["시방서 1쪽", "성적서 1쪽", "시료 가", unit]) assert.ok(doc.markdown.includes(text));
  }
});

test("두 문서의 규격·시험·단위·출처, 적용 범위와 자재가 맞지 않으면 수치 대조도 보류한다", async () => {
  const testItem = "test.rebar_mechanical";
  const c = comparison("t02-r135", "MPa", 3);
  const t = (await call("get_material_quality_profile", { material: "철근" })).tests.find((v) => v.id === testItem);
  assert.ok(t.projectRows.some((r) => r.rowId === c.limit.rowId && r.unit === c.limit.unit));
  const conflicts = [
    ...[{ specification: "다른 규격" }, { unit: "kPa" }, { rowId: "t02-r136" }, { sourceRef: c.limit.sourceRef }, { value: -1 }]
      .map((patch) => ({ ...c, reading: { ...c.reading, ...patch } })),
    { ...c, limit: { ...c.limit, min: 5 } }, comparison("t02-r137", "MPa", 2),
    comparison("t02-r135", "%", 2), comparison("t10-r004", "MPa", 2),
  ];
  const brick = comparison("t10-r004", "MPa", 3);
  for (const args of [...conflicts.map((item) => ({ testItem, projectChecks: [item] })),
    { testItem, projectChecks: [c, { ...c, reading: { ...c.reading, value: 5 } }] },
    { testItem, projectChecks: [c], material: "레미콘" },
    { testItem, projectChecks: [c], material: "SD500" },
    { testItem: "test.brick_strength", material: "점토벽돌", projectChecks: [brick] },
    { testItem: "test.slump", projectChecks: [comparison("t02-r128", "mm", 3)] }]) {
    const r = await report(args);
    assert.ok(r.projectChecks.every((v) => v.status === "held" && v.draft === null && v.pending.length));
  }
  await assert.rejects(report({ testItem, projectChecks: [c], observations: ["시험"] }));
  await assert.rejects(report({ testItem, projectChecks: [{ ...c, reading: { ...c.reading, sourceRef: "" } }] }));
});

test("검측 항목을 나누어도 시험 빈도가 다른 공정으로 이동하지 않는다", async () => {
  const asphalt = (await inspect("work.road_pavement")).drafts[0].checklist.formValues.items;
  assert.match(asphalt[0].criterion, /1일 1회/);
  assert.doesNotMatch(asphalt.at(-1).criterion, /1일 1회/);
  const pipe = (await inspect("상하수도 관 부설")).drafts[0].checklist.formValues.items;
  assert.doesNotMatch(pipe.at(-1).criterion, /제조사|제품규격/);
  const pour = await call("compile_concrete_pour_references", { workType: "콘크리트 타설" });
  assert.ok(!pour.acceptanceCriteria.some((c) => graph.get(c.id).meta.deprecated));
});

test("여러 시험이 쓰는 투수계수는 시험 지정이 필요하며 지정한 시험과의 일치도 확인한다", async () => {
  const observations = ["투수계수 0.2 cm/s"];
  assert.equal((await report({ observations })).verdicts[0].detail.expertAssessment, undefined);
  for (const testItem of ["test.soil_permeability", "test.geotextile_strength"]) {
    const [v] = (await report({ observations, testItem })).verdicts;
    assert.equal(v.detail.expertAssessment.resolvedTest.id, testItem);
    assert.equal(v.verdict, "UNDETERMINED");
  }
});
