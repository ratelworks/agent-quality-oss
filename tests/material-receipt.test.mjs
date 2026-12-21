// kbd: 00-index.md#1-5
import test from "node:test";
import assert from "node:assert/strict";
import { callTool } from "../build/tool-registry.js";
import { OntologyGraph } from "../build/ontology/graph.js";
import { loadOntologySync } from "../build/ontology/loader.js";

const graph = new OntologyGraph(loadOntologySync());
const profile = async (args) => callTool("get_material_quality_profile", args, { graph });
function fixture(material = "철근", specification = "SD400 D16") {
  const info = { material, specification, supplier: "공장 A" };
  return {
    approval: { ...info, sourceRef: "A-1" },
    delivery: { ...info, sourceRef: "D-1", lot: "007" },
    certificate: { ...info, sourceRef: "C-1", lot: "007" },
  };
}
async function held(receipt, field, material = "철근") {
  const { result, humanCheckpoint } = await profile({ material, receipt });
  assert.equal(humanCheckpoint.required, true);
  assert.equal(result.receipt.status, "held");
  assert.ok(result.receipt.recheck.some((c) => c.field === field));
  assert.deepEqual(result.receipt.drafts, []);
}

test("자재만 조회해도 시험별 증빙을 자재 서류와 구분해 제시한다", async () => {
  const { result, basis } = await profile({ material: "레미콘" });
  assert.equal(result.receipt, undefined);
  const id = "doc.site_test_record";
  assert.ok(result.tests.some((t) => t.requiredEvidence.some((e) => e.id === id)));
  assert.ok(!result.documents.some((d) => d.id === id));
  assert.ok(basis.some((b) => b.id === id));
});

test("세 원본과 납품서·성적서 로트가 일치해도 자재 사용을 승인하지 않는다", async () => {
  const { result, humanCheckpoint, basis } = await profile({ material: "material.rebar", receipt: fixture() });
  const r = result.receipt;
  assert.equal(r.status, "matched");
  assert.deepEqual(r.recheck, []);
  assert.deepEqual(r.checks.find((c) => c.field === "lot").values, { delivery: "007", certificate: "007" });
  assert.deepEqual(basis.filter((b) => b.type === "project_meta").map((b) => b.note), ["A-1", "D-1", "C-1"]);
  assert.equal(r.reviewOnly, true);
  assert.equal(r.autoApprove, false);
  assert.equal(r.canUse, false);
  assert.equal(humanCheckpoint.required, true);
  assert.deepEqual(r.drafts, [{ docId: "material_source_approval",
    formValues: { productName: "철근", specification: "SD400 D16" } }]);
});

test("누락·원본 재사용·규격·공급원·로트 불일치는 각각 해당 칸을 보류한다", async () => {
  await held({}, "sourceRef");
  const empty = fixture();
  for (const document of Object.values(empty)) document.supplier = "&nbsp;";
  await held(empty, "supplier");
  for (const source of Object.keys(fixture())) {
    const receipt = fixture();
    delete receipt[source];
    await held(receipt, "sourceRef");
  }
  for (const [field, value] of [
    ["sourceRef", " D-1 "], ["material", "레미콘"], ["specification", "SD500 D16"],
    ["supplier", "공장 B"], ["lot", "7"], ["lot", "미확인"],
  ]) {
    const receipt = fixture();
    receipt.certificate[field] = value;
    await held(receipt, field);
    receipt.certificate[field] = "  ";
    await held(receipt, field);
  }
});

test("서류끼리 일치해도 조회 자재와 다르거나 불명확하면 연결하지 않는다", async () => {
  for (const material of ["레미콘", "미상 자재", "철근 1"]) await held(fixture(), "material", material);
  await held(fixture("SD500", "D16"), "material", "SD400");
});

test("레미콘 초안은 실제 받은 값만 사용하며 생성·검토 시 필요한 입력이 남는다", async () => {
  const { result } = await profile({ material: "레미콘", receipt: fixture("레미콘", "25-24-150") });
  const drafts = result.receipt.drafts;
  assert.equal(drafts.length, 2);
  assert.deepEqual(drafts[1], { docId: "concrete_delivery_record",
    formValues: { supplier: "공장 A", strengthGrade: "25-24-150" } });
  for (const draft of drafts) {
    const doc = (await callTool("generate_quality_document", { ...draft, format: "md" }, { graph })).result;
    assert.deepEqual(doc.problems, []);
    assert.deepEqual(doc.unknownKeys, []);
    assert.ok(doc.missingRequired.length > 0);
    assert.equal((await callTool("review_quality_document", draft, { graph })).result.verdict, "needs_revision");
  }
});

test("임의의 승인값 주입과 숫자 로트를 거부한다", async () => {
  const receipt = fixture();
  await assert.rejects(profile({ material: "철근", receipt: { ...receipt, canUse: true } }));
  receipt.delivery.lot = 7;
  await assert.rejects(profile({ material: "철근", receipt }));
});
