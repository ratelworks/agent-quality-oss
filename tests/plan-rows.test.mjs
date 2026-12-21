// kbd: 00-index.md#1-4
import test from "node:test";
import assert from "node:assert/strict";
import { callTool } from "../build/tool-registry.js";
import { loadOntologySync } from "../build/ontology/loader.js";
import { OntologyGraph } from "../build/ontology/graph.js";

const graph = new OntologyGraph(loadOntologySync());
const workTypes = graph.allOf("WorkType").map(w => w.id);
const concrete = { workTypeId: "work.concrete_placement", materialId: "material.ready_mixed_concrete", quantity: 240, unit: "㎥", singleDaySingleMix: true };
const plan = (workTypes, quantities = []) => callTool("chain_quality_test_plan", { workTypes, quantities }, { graph });
const document = async (docId, testItems) => (await callTool("generate_quality_document", { docId, format: "md", formValues: { testItems } }, { graph })).result;

test("공종·자재·시험의 연결을 함께 확인하고 별도 시험을 분리한다", async () => {
  const materials = workTypes.flatMap(id => graph.neighbors(id).usesMaterial ?? []);
  assert.equal(materials.flatMap(m => m.relations.requiresTest ?? []).length, 34);
  const { result: p } = await plan(workTypes);
  assert.equal(p.matrixCount, 32);
  assert.equal(p.additionalTests.length, 4);
  assert.equal(p.frequencyBasis.filter(b => b.frequency).length, 18);
  assert.deepEqual(p.testMatrix.map(r => r.frequency), p.frequencyBasis.map(b => b.frequency));
  assert.deepEqual(p.frequencyBasis.find(b => b.testId === "test.chloride").sourceIds, ["t02-r130"]);
  for (const [index, row] of p.testMatrix.entries()) {
    assert.ok(row.standardRows.every(r => p.frequencyBasis[index].sourceIds.includes(r.id)));
    if (!row.frequency) assert.ok(new Set(row.standardRows.map(r => r.frequency)).size > 1, row.testId);
    const related = graph.get(row.testId).relations.relatedWork;
    assert.ok(!related?.length || related.includes(row.workTypeId));
  }
  assert.ok(p.formValues.testItems.every(row => !row.testCount));
});

test("문서 양식과 시험 목록을 그대로 전달할 때 같은 표가 나오고 보류한 빈도를 다시 채우지 않는다", async () => {
  const { result: p } = await plan(workTypes, [concrete]);
  const first = await document(p.docId, p.formValues.testItems);
  const second = await document(p.docId, p.testMatrix.map(row => ({ ...row, frequency: "임의 빈도" })));
  assert.deepEqual(first.problems, []);
  assert.deepEqual(second.problems, []);
  assert.equal(first.frequencyCandidates.length, 14);
  assert.equal(first.frequencyFilled.length, 0);
  assert.match(first.markdown, /240㎥/);
  assert.doesNotMatch(second.markdown, /임의 빈도/);
  assert.equal(first.markdown, second.markdown);
});

test("이름이 다른 같은 자재의 종별도 빠뜨리지 않고 비고를 수정해도 보류를 유지한다", async () => {
  const { result: p } = await plan(workTypes);
  for (const [id, source] of [
    ["test.waterproofing", "t11-r084"],
    ["test.thermal_conductivity", "t12-r033"],
    ["test.steel_material", "t03-r136"],
  ]) {
    const basis = p.frequencyBasis.find(b => b.testId === id);
    assert.ok(basis.sourceIds.includes(source));
    assert.equal(basis.frequency, null);
  }
  const revised = p.formValues.testItems.map(row => ({ ...row, remarks: "담당자 메모" }));
  const doc = await document(p.docId, revised);
  assert.deepEqual(doc.frequencyFilled, []);
  assert.equal(doc.frequencyCandidates.length, 14);
  for (const item of doc.frequencyCandidates) {
    assert.ok(new Set(item.candidates.map(c => c.frequency)).size > 1, item.testItem);
  }
});

test("빈도나 횟수가 미정이어도 현장 물량은 옮기고, 단위가 충돌할 때만 물량도 보류한다", async () => {
  const rebar = { workTypeId: "work.rebar_placement", materialId: "material.rebar", quantity: 100, unit: "톤" };
  const waterproof = { workTypeId: "work.waterproofing", materialId: "material.waterproof", quantity: 5000, unit: "㎡" };
  const geotextile = { workTypeId: "work.misc_common", materialId: "material.geotextile", quantity: 20000, unit: "m²" };
  for (const q of [rebar, waterproof, geotextile]) {
    const { result: p } = await plan([q.workTypeId], [q]);
    const index = p.testMatrix.findIndex(row => row.materialId === q.materialId);
    const row = p.formValues.testItems[index];
    assert.equal(row.plannedQuantity, String(q.quantity) + q.unit);
    assert.equal(row.testCount, "");
    const wrong = { ...q, unit: "㎥" };
    const { result: other } = await plan([q.workTypeId], [wrong]);
    assert.equal(other.formValues.testItems[index].plannedQuantity, "");
    assert.match(other.formValues.testItems[index].remarks, /단위/);
  }
});

test("거푸집 해체는 빈 표와 별도 확인 사유를 제공한다", async () => {
  const { result, humanCheckpoint } = await plan(["거푸집 해체"]);
  assert.deepEqual(result.formValues.testItems, []);
  assert.equal(result.additionalTests[0].testId, "test.formwork_stripping_strength");
  assert.match(result.additionalTests[0].reason, /별표 2/);
  assert.equal(humanCheckpoint.required, true);
});

test("하루 한 배합과 단위가 확인된 물량의 횟수만 계산하고 잔량 처리는 보류한다", async () => {
  const counts = async changes => (await plan([concrete.workTypeId], [{ ...concrete, ...changes }])).result.formValues.testItems.map(r => r.testCount).filter(Boolean);
  assert.deepEqual(await counts({}), Array(6).fill("2"));
  assert.deepEqual(await counts({ quantity: 120, unit: "m³" }), Array(6).fill("1"));
  assert.deepEqual(await counts({ quantity: 119 }), Array(5).fill("1"));
  assert.deepEqual(await counts({ singleDaySingleMix: false }), ["2"]);
  assert.deepEqual(await counts({ quantity: 121 }), []);
  assert.deepEqual(await counts({ unit: "톤" }), []);
});

test("중복·대상 외·0인 계획물량을 거절한다", async () => {
  for (const quantities of [[concrete, concrete], [{ ...concrete, materialId: "material.unknown" }], [{ ...concrete, quantity: 0 }]]) {
    await assert.rejects(() => plan([concrete.workTypeId], quantities), /물량/);
  }
});

test("수공구조물은 해당 절 12개 행을 모두 쓰고 토공은 그 절의 시험 빈도를 쓰지 않는다", async () => {
  const { result: p } = await plan(["work.earthwork", "work.hydraulic_structure"]);
  const rows = (work) => p.frequencyBasis.filter((b) => p.testMatrix[b.row - 1].workTypeId === work);
  const water = rows("work.hydraulic_structure");
  assert.deepEqual(water.flatMap((b) => b.sourceIds).sort(), Array.from({ length: 12 }, (_, i) => "t09-r" + String(i + 1).padStart(3, "0")));
  assert.ok(!rows("work.earthwork").some((b) => b.sourceIds.some((id) => id.startsWith("t09-"))));
  assert.deepEqual(water.filter((b) => b.frequency).map((b) => b.testId), ["test.soil_permeability"]);
  const doc = await document(p.docId, p.formValues.testItems);
  assert.deepEqual(doc.frequencyFilled, []);
});

test("뒷채움 실내 다짐과 현장 다짐도는 같은 공종 안에서도 시험 행이 다르다", async () => {
  const { matchPlanRow } = await import("../build/lib/test-plan-fill.js");
  for (const [item, expected] of [["다짐", "t01-r033"], ["다짐도", "t01-r034"], ["들밀도", "t01-r034"]]) {
    assert.deepEqual(matchPlanRow("토공", "뒷채움 " + item).rows.map((r) => r.id), [expected]);
  }
});
