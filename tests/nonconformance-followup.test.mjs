// 시험 결과를 도구 간에 그대로 넘기고, 사람의 결론·서명은 빈칸으로 남는지 확인한다.
import test from "node:test";
import assert from "node:assert/strict";
import { callTool } from "../build/tool-registry.js";
import { OntologyGraph } from "../build/ontology/graph.js";
import { loadOntologySync } from "../build/ontology/loader.js";

const graph = new OntologyGraph(loadOntologySync());
const call = async (name, args) => (await callTool(name, args, { graph })).result;
const ncr = (args) => call("chain_nonconformance_report", args);
const observation = "슬럼프 205mm, 호칭 슬럼프 150mm";
const retestObservation = "슬럼프 150mm, 호칭 슬럼프 150mm";
const followUp = {
  ncrRef: "NCR-A1", projectName: "견본 공사", location: "가 구역",
  requiredAction: "공급자 조사 요청", actionTaken: "공급자 조사서 수령",
  retestObservation, retestReportNo: "재시험-1", retestNcrRef: "NCR-A1",
  sampleId: "A", testedOn: "2026-03-07", retestLocation: "가 구역",
  retestSampleId: "A", retestedOn: "2026-03-07", sameTargetConfirmed: true,
};

test("성적서 한 묶음에서 기준 이탈만 원 관측값과 함께 부적합 보고서로 전달한다", async () => {
  const r = await call("chain_test_report_review", { observations: [observation, "공기량 4.5%", "도면 공기량 4.5%", ""] });
  assert.deepEqual(r.verdicts.map((v) => v.verdict), ["FAIL", "PASS", "UNDETERMINED", "ERROR"]);
  assert.deepEqual(r.verdicts.map((v) => v.ncrInput), [{ observation, testId: "test.slump" }, null, null, null]);
  assert.deepEqual(r.verdicts.map((v) => v.draft?.formValues.verdict ?? null), ["FAIL", "PASS", null, null]);
  const review = await call("generate_quality_document", { ...r.verdicts[0].draft, format: "md" });
  assert.ok(review.markdown.includes(observation));
  assert.deepEqual(review.problems, []);
  const result = await ncr(r.verdicts[0].ncrInput);
  assert.deepEqual(result.ncrPackage.ncrs.map((v) => v.id), ["ncr.slump_too_high"]);
  assert.deepEqual(result.drafts.map((d) => d.docId), ["ncr"]);
  assert.equal(result.drafts[0].formValues.observedValue, observation);
  assert.ok(result.missingRequired.ncr.includes("correctiveActions"));
  assert.ok(result.missingRequired.ncr.includes("approver"));
});

test("다른 공종·반대 방향·판정 불가·정상 항목은 부적합 초안으로 만들지 않는다", async () => {
  for (const args of [
    { observation, workType: "철근 배근" }, { observation, ncrId: "ncr.slump_too_low" },
    { observation, testId: "없는 시험" }, { observation: "도면 공기량 4.5%" },
    { observation: retestObservation }, { workType: "콘크리트 타설" },
  ]) assert.deepEqual((await ncr({ ...args, followUp })).drafts, []);
});

test("시정 요구·이행과 재시험을 원 보고서에 연결해도 승인·종결은 비운다", async () => {
  const r = await ncr({ observation, workType: "콘크리트 타설", followUp });
  assert.deepEqual(r.drafts.map((d) => d.docId), ["ncr", "corrective_action_request", "nc_corrective_result"]);
  assert.deepEqual(r.recheck, []);
  assert.equal(r.retest.legalVerdict, "PASS");
  assert.equal(r.retestLinked, true);
  const [original, request, result] = r.drafts.map((d) => d.formValues);
  assert.equal(original.documentId, followUp.ncrRef);
  assert.equal(request.ncrRef, original.documentId);
  assert.equal(result.ncrRef, original.documentId);
  assert.equal(request.requiredAction, followUp.requiredAction);
  assert.equal(result.actionTaken, followUp.actionTaken);
  assert.equal(result.retestReportNo, followUp.retestReportNo);
  assert.ok(result.actionResult.includes(retestObservation));
  assert.equal(r.autoClose, false);
  assert.ok(r.missingRequired.nc_corrective_result.includes("closureStatus"));
  assert.ok(r.missingRequired.nc_corrective_result.includes("confirmedBy"));
  for (const draft of r.drafts) {
    const body = await call("generate_quality_document", { ...draft, format: "md" });
    assert.deepEqual(body.problems, []);
    assert.deepEqual(body.unknownKeys, []);
    assert.ok(body.markdown.includes(followUp.ncrRef));
    assert.equal((await call("review_quality_document", draft)).verdict, "needs_revision");
  }
});

test("종목이나 기준이 다른 재시험의 값과 성적서 번호를 옮기지 않는다", async () => {
  for (const [first, second] of [
    [observation, "공기량 4.5%"], [observation, "슬럼프 180mm, 호칭 슬럼프 180mm"],
    [observation, "슬럼프 150mm"],
    ["압축강도 3회 시험값 19, 19, 20 MPa, 호칭강도 24MPa", "압축강도 3회 시험값 28, 29, 30 MPa, 호칭강도 27MPa"],
  ]) {
    const r = await ncr({ observation: first, followUp: { ...followUp, retestObservation: second } });
    const result = r.drafts.find((d) => d.docId === "nc_corrective_result").formValues;
    assert.equal(r.retestLinked, false);
    assert.equal(result.retestReportNo, undefined);
    assert.equal(result.actionResult, undefined);
    assert.match(r.recheck.join(" "), /대조/);
  }
});

test("재시험이 또 미달이면 재검측 기록이 있어도 추가 조치를 안내한다", async () => {
  const r = await ncr({ observation, followUp: {
    ...followUp, retestObservation: "슬럼프 110mm, 호칭 슬럼프 150mm", reinspectionRecord: "현장 확인서 1번",
  } });
  assert.match(r.recheck.join(" "), /추가 조치/);
  assert.match(r.drafts.at(-1).formValues.actionResult, /현장 확인서 1번/);
  assert.equal(r.autoClose, false);
});

test("시험성적서의 진행 안내에서 부적합, 조치 결과, 재검측을 순서대로 이어간다", async () => {
  const report = await callTool("chain_test_report_review", { observations: ["공기량 4.5%", observation] }, { graph });
  const next = report.nextSteps.filter((step) => step.tool === "chain_nonconformance_report");
  assert.equal(next.length, 1);
  assert.deepEqual(next[0].args, report.result.verdicts[1].ncrInput);
  const original = await callTool(next[0].tool, next[0].args, { graph });
  assert.equal(original.humanCheckpoint.required, true);
  assert.ok(original.result.recheck.some((reason) => reason.includes("실제로")));
  const incomplete = await ncr({ ...next[0].args, followUp: { requiredAction: "추가 조사", actionTaken: "   " } });
  assert.deepEqual(incomplete.drafts.map((d) => d.docId), ["ncr", "corrective_action_request"]);
  const inspected = await ncr({ ...next[0].args, followUp: {
    ncrRef: "NCR-B", actionTaken: "조사서 확인", reinspectionRecord: "사진 2번 대조",
  } });
  assert.equal(inspected.drafts.at(-1).formValues.actionResult, "재검측 — 사진 2번 대조");
  assert.equal(inspected.retestLinked, false);
  assert.equal(inspected.autoClose, false);
});

test("후보만 조회할 때 자료를 제공하고 관측값과 반대 방향으로 지정한 조치는 제외한다", async () => {
  const lookup = await ncr({ testId: "test.slump" });
  assert.ok(lookup.ncrPackage.ncrs.length >= 2);
  assert.deepEqual(lookup.drafts, []);
  const incompatible = await ncr({ observation, ncrId: "ncr.slump_too_low" });
  assert.equal(incompatible.ncrPackage, null);
  assert.match(incompatible.recheck.join(" "), /부적합 유형/);
});

test("담당자 확인과 양쪽 시험의 추적 근거가 갖춰진 경우만 결과를 옮긴다", async () => {
  for (const changes of [
    { sameTargetConfirmed: false }, { sameTargetConfirmed: undefined }, { retestNcrRef: "NCR-Z" },
    { retestReportNo: "" }, { sampleId: " " }, { retestedOn: "2026-02-30" }, { testedOn: "2026-03-08" },
    { retestLocation: "나 구역" }, { retestSampleId: "B" },
  ]) {
    const r = await ncr({ observation, followUp: { ...followUp, ...changes } });
    assert.equal(r.retestLinked, false, JSON.stringify(changes));
    assert.ok(r.recheck.length > 0);
    assert.equal(r.drafts.at(-1).formValues.actionResult, undefined);
    assert.equal(r.drafts.at(-1).formValues.retestReportNo, undefined);
    if (changes.retestSampleId) assert.match(r.recheck.join(" "), /새 시료/);
  }
});

test("확인 표시가 있어도 원문 동·시료·날짜가 다르면 재시험을 별도 대조한다", async () => {
  const trace = { ...followUp, location: "1동", retestLocation: "1동", retestedOn: "2026-03-08" };
  for (const [first, second] of [["1동", "2동"], ["시료 A", "시료 B"], ["2026-03-07", "2026-03-06"]]) {
    const r = await ncr({ observation: observation + " " + first, followUp: {
      ...trace, retestObservation: retestObservation + " " + second,
    } });
    assert.equal(r.retestLinked, false, second);
    assert.equal(r.drafts.at(-1).formValues.actionResult, undefined);
    assert.equal(r.drafts.at(-1).formValues.retestReportNo, undefined);
    assert.match(r.recheck.join(" "), /대조/);
  }
  const linked = await ncr({ observation: observation + " 시료 A", followUp: {
    ...trace, retestObservation: retestObservation + " 시료 A",
  } });
  assert.equal(linked.retestLinked, true);
  assert.equal(linked.autoClose, false);
});

test("시험 번호를 지정해도 복합 기록과 미확인 표기를 후속 서류에 쓰지 않는다", async () => {
  const mixed = await ncr({ testId: "test.slump", observation: observation + ", 공기량 4.5%", followUp });
  assert.deepEqual(mixed.drafts, []);
  assert.equal(mixed.ncrPackage, null);
  for (const placeholder of ["미정", "없음", "<br>", "미기재", "&nbsp;"]) {
    const r = await ncr({ observation, followUp: { actionTaken: placeholder, reinspectionRecord: placeholder } });
    assert.deepEqual(r.drafts.map((d) => d.docId), ["ncr"]);
    assert.match(r.recheck.join(" "), /실제로 이행/);
    const missing = await ncr({ observation, followUp: { ...followUp, ncrRef: placeholder, retestNcrRef: placeholder } });
    assert.equal(missing.retestLinked, false);
  }
});
