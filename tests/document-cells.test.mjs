// kbd: 00-index.md#1-2 — 필수 표의 개별 행을 입력값과 작성 본문 양쪽에서 검사한다.
import test from "node:test";
import assert from "node:assert/strict";
import { callTool } from "../build/tool-registry.js";
import { OntologyGraph } from "../build/ontology/graph.js";
import { loadOntologySync } from "../build/ontology/loader.js";
import { getSchema, listSchemaIds } from "../build/schemas/loader.js";
import { fieldKind } from "../build/schemas/fields.js";

const graph = new OntologyGraph(loadOntologySync());
const run = async (tool, args) => (await callTool(tool, args, { graph })).result;
const generate = (docId, formValues) => run("generate_quality_document", { docId, formValues, format: "md" });
const review = (docId, input) => run("review_quality_document", { docId, ...input });
const register = "quality_inspection_register";
const entry = {
  inspectionDate: "2026-12-21", material: "레미콘", inspectionPlace: "가동 | 동쪽",
  inspectionItem: "슬럼프 시험", criterion: "현장 시방 3쪽", testResult: "150 mm", resultVerdict: "적합",
};

test("실시대장의 비고나 일련번호를 검사 실적으로 세지 않는다", async () => {
  for (const partial of [{ remarks: "비고만 입력" }, { seq: 1 }, { ...entry, testResult: "  " }]) {
    const formValues = { projectName: "예제", entries: [entry, partial] };
    const doc = await generate(register, formValues);
    assert.equal(doc.requiredFilled, 1);
    assert.equal(doc.missingRequired.length, 1);
    assert.match(doc.markdown, /2행 — 시험 결과 누락/);
    assert.deepEqual(doc.problems, []); // 빠진 값이 있어도 초안 저장은 가능하다.
    for (const input of [{ formValues }, { markdown: doc.markdown }]) {
      const result = await review(register, input);
      assert.equal(result.verdict, "needs_revision");
      assert.ok(result.findings.some((f) => f.severity === "error" && /2행 — 시험 결과 누락/.test(f.message)));
    }
  }
});

test("실시대장에는 서명·날인을 강제하지 않고, 본문에서만 빠진 값도 찾는다", async () => {
  const formValues = { projectName: "예제", entries: [entry] };
  const { markdown } = await generate(register, formValues);
  for (const input of [{ formValues }, { markdown }]) {
    assert.equal((await review(register, input)).verdict, "ready_for_human_review");
  }
  const edited = markdown.replace("150 mm", "");
  assert.equal((await review(register, { formValues, markdown: edited })).verdict, "needs_revision");
});

test("입력과 본문을 함께 검토할 때 부적합 행을 삭제·비움·교체한 흔적을 찾는다", async () => {
  const second = { ...entry, inspectionPlace: "나동\n서쪽", resultVerdict: "부적합", remarks: "재시험" };
  const formValues = { projectName: "예제", entries: [entry, second] };
  const { markdown } = await generate(register, formValues);
  assert.equal((await review(register, { formValues, markdown })).verdict, "ready_for_human_review");
  for (const edited of [
    markdown.split("\n").filter((l) => !l.includes("부적합")).join("\n"),
    markdown.replace(/^\|.*부적합.*$/m, "|".repeat(16)),
    markdown.replace("부적합", "적합"),
    markdown.replace("재시험", ""),
  ]) {
    const checked = await review(register, { formValues, markdown: edited });
    assert.equal(checked.verdict, "needs_revision");
    assert.ok(checked.findings.some((f) => f.code === "changed_in_body"));
  }
});

test("공백 표기와 잘못된 연월일을 입력과 본문에서 모두 걸러낸다", async () => {
  for (const change of [{ testResult: "&nbsp;<br>&#160;&#xA0;" }, { inspectionDate: "임의 날짜" }, { inspectionDate: "2026-02-29" }]) {
    const formValues = { projectName: "예제", entries: [{ ...entry, ...change }] };
    const original = await generate(register, { projectName: "예제", entries: [entry] });
    const markdown = original.markdown.replace(change.testResult ? entry.testResult : entry.inspectionDate, Object.values(change)[0]);
    for (const input of [{ formValues }, { markdown }]) assert.equal((await review(register, input)).verdict, "needs_revision");
  }
});

test("품질시험계획은 자동으로 채운 빈도를 인정하고 시험 횟수는 추측하지 않는다", async () => {
  const docId = "quality_test_plan";
  const formValues = {
    projectName: "예제", contractorName: "시공사", siteRepresentativeName: "현장대리인", preparedDate: "2026-12-21",
    testItems: [{ workType: "콘크리트 타설", testItem: "슬럼프 시험", plannedQuantity: "240㎥" }],
    labEquipment: [{ equipmentName: "슬럼프 콘", spec: "예제 규격", unit: "개", quantity: 1 }],
    labLayout: "도면 1", qcPersonnel: [{ name: "담당자", grade: "중급", qcServicePeriod: "3년", qualification: "예제 자격" }],
  };
  const doc = await generate(docId, formValues);
  assert.equal(doc.frequencyFilled.length, 1);
  assert.equal(doc.requiredFilled, doc.requiredTotal - 1);
  assert.match(doc.markdown, /1행 — 시험 횟수 누락/);
  assert.doesNotMatch(doc.markdown, /시험 빈도 누락/);
  assert.equal((await review(docId, { formValues })).verdict, "needs_revision");
  formValues.testItems[0].testCount = 2;
  const full = await generate(docId, formValues);
  assert.equal(full.requiredFilled, full.requiredTotal);
  for (const input of [{ formValues }, { markdown: full.markdown }]) {
    assert.equal((await review(docId, input)).verdict, "ready_for_human_review");
  }
  for (const testCount of [-1, 0.5, "미정"]) {
    formValues.testItems[0].testCount = testCount;
    const invalid = await generate(docId, formValues);
    assert.ok(invalid.problems.some((p) => p.includes("시험 횟수")));
    for (const input of [{ formValues }, { markdown: invalid.markdown }]) {
      assert.equal((await review(docId, input)).verdict, "needs_revision");
    }
  }
});

test("월별 실적의 금월 실시 횟수 0은 빈칸이 아니다", async () => {
  const docId = "monthly_test_report";
  const row = { workType: "토공", testKind: "다짐도", planned: 2, prevExecuted: 1, monthExecuted: 0 };
  const doc = await generate(docId, { items: [row] });
  assert.equal(doc.requiredFilled, 1);
  assert.equal((await generate(docId, { items: [{ ...row, monthExecuted: "" }] })).requiredFilled, 0);
});

test("월별 실적의 범위나 설명에서 일부 숫자를 잘라 합산하지 않는다", async () => {
  const docId = "monthly_test_report";
  const row = { workType: "토공", testKind: "다짐도", planned: 2000 };
  const report = (prevExecuted, monthExecuted) => generate(docId, { items: [{ ...row, prevExecuted, monthExecuted }] });
  const invalid = await report("2~3회", "3건 중 2회");
  assert.equal(invalid.problems.length, 2);
  assert.doesNotMatch(invalid.markdown, /더해 채웠습니다|\| 5 \|/);
  const valid = await report("1,000회", "2 건");
  assert.deepEqual(valid.problems, []);
  assert.match(valid.markdown, /\| 1002 \|/);
});

test("각 필수 표는 한 칸짜리 행을 거르고 완전한 행은 받는다", async () => {
  let checked = 0;
  for (const docId of listSchemaIds()) {
    const fields = getSchema(docId).sections.flatMap((s) => s.fields);
    const tables = fields.filter((f) => f.required && fieldKind(f) === "rows");
    for (const field of tables) {
      const single = { [field.fields[0]]: "예제" };
      const full = Object.fromEntries(field.fields.map((key) => [key, key === "inspectionDate" ? "2026-03-15" : "1"]));
      const complete = await generate(docId, { [field.name]: [full] });
      const partial = await generate(docId, { [field.name]: [full, single] });
      assert.equal(complete.requiredFilled, 1, docId + "." + field.name);
      assert.deepEqual(complete.problems, []);
      assert.equal(partial.requiredFilled, 0, docId + "." + field.name);
      assert.match(partial.markdown, /2행 — .* 누락/);
      const reviewed = await review(docId, { markdown: partial.markdown });
      assert.ok(reviewed.findings.some((f) => f.code === "empty_in_body" && f.message.includes("2행")), docId + "." + field.name);
      checked++;
    }
  }
  assert.equal(checked, 18);
});
