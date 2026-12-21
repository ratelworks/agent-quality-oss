// 사용자가 '작성 예시'를 선택했을 때만 쓰는 가상 현장이다. 서명·승인·판정은 비워 둔다.
const projectName = "한빛 업무시설 신축공사";
const location = "1층 A구획 보 B-01";
const workType = "철근 배근";
const day = "2026-12-21";
const description = "보 하부 피복두께 실측값이 도면과 다릅니다.";
const ncrRef = "예제-부적합-01";
const placement = { projectName, inspectionDate: day, supplyPlant: "예제 공장" };

export const SAMPLES: Record<string, Record<string, unknown>> = {
  inspection_request: {
    documentNo: "예제-검측-01", requestDate: day, addressee: "예제 현장 건설사업관리기술인",
    locationAndWork: "1층 A구획 · 철근 배근", inspectionPart: "보 B-01", requestedAt: "2026-12-22T09:30",
    inspectionItems: "피복두께와 철근 간격 확인", attachments: "검측 체크리스트 1부\n공사 참여자 실명부 1부",
    reinspection: ["최초"], inspector: "예제 점검직원", siteRepresentative: "예제 현장대리인",
  },
  inspection_checklist: {
    projectName, workCode: "예제-철근-01", locationAndPart: location, workType, contractorCheckDate: day,
    items: [
      { checkItem: "피복두께", criterion: "예제 시방 3쪽 · 40 mm 이상", contractorResult: "37 mm" },
      { checkItem: "철근 간격", criterion: "예제 시방 3쪽 · 200 mm 이하" },
    ],
  },
  ncr: {
    documentId: ncrRef, projectName, reportDate: day, workType, location, description,
    reportedBy: { name: "예제 담당자", role: "품질관리자" }, detectionMethod: "줄자로 실측",
    referenceCriterion: "예제 시방 3쪽", observedValue: "37 mm", expectedValue: "40 mm 이상",
  },
  concrete_delivery_record: {
    documentId: "예제-반입-01", truckNo: "예제 1호차", supplier: "예제 레미콘",
    batchTime: day + "T08:00", arrivalTime: day + "T08:40", volume_m3: 6, strengthGrade: "24 MPa",
  },
  specimen_record: {
    documentId: "예제-공시체-01", pourLocation: location, pourDate: day, linkedDeliveryRecordId: "예제-반입-01",
    specimenId: "예제-시료-01", ageDay: ["28"], curingMethod: ["표준양생"],
  },
  itp: {
    documentId: "예제-검사-01", workType, revision: "1", activityName: "타설 전 철근 배근 확인",
    criterion: "예제 시방 3쪽", method: "피복두께와 철근 간격 실측", record: "검측 체크리스트",
  },
  test_report_review: {
    documentId: "예제-검토-01", testedBy: "예제 시험기관", reportNo: "예제-시험-01",
    issuedAt: day, testItem: "콘크리트 압축강도", sealId: "예제-시료-01",
  },
  qc_assignment_notice: {
    documentId: "예제-배치-01", projectName, noticeType: ["initial"], noticeDate: day, effectiveFrom: day,
    contractor: { companyName: "예제 시공사" }, workTypes: "철근콘크리트공사",
  },
  quality_test_plan: {
    projectName, contractorName: "예제 시공사", preparedDate: day,
    testItems: [{ workType: "콘크리트공", testItem: "슬럼프", plannedQuantity: "120 m³" }],
    labEquipment: [{ equipmentName: "슬럼프 콘", unit: "개", quantity: "1" }],
  },
  quality_inspection_register: {
    projectName, registerPeriod: { startDate: "2026-12-01", endDate: "2026-12-31" },
    entries: [{ seq: "1", inspectionDate: day, material: "레미콘", inspectionPlace: "1층 A구획",
      inspectionItem: "슬럼프", criterion: "예제 시방 4쪽", testResult: "150 mm" }],
  },
  quality_plan: {
    projectName, documentId: "예제-계획-01", planVersion: "1", planDate: day,
    c1: "한빛 업무시설 신축공사의 자재 반입부터 시공과 검측까지 적용합니다.",
  },
  quality_inspection_summary: {
    projectName, progressPercent: 30, preparedAt: day,
    items: [{ workType: "콘크리트공", testKind: "슬럼프", planned: "12", executed: "4" }],
  },
  nc_corrective_result: {
    projectName, ncrRef, location, description, actionTaken: "간격재를 재배치하고 같은 위치를 재측정했습니다.",
  },
  quality_inspection_report: {
    projectName, inspectionDate: day, inspectionType: ["regular"],
    items: [{ checkItem: "타설 전 철근 배근", result: "추가 확인 필요", finding: description }],
  },
  test_request: {
    projectName, requestDate: day, testLab: "예제 시험기관", material: "철근", sampleId: "예제-철근-01",
    items: [{ testItem: "인장강도", method: "인장시험", standard: "예제 시방 2쪽" }],
  },
  material_source_approval: {
    documentNo: "예제-공급-01", projectName, workCategory: ["건축"], productName: "철근",
    manufacturer: "예제 제강", requestDate: day, attachments: "제품 규격서 1부",
  },
  quality_daily_log: {
    projectName, logDate: day, weather: "맑음", workActivities: [{ workType, location, activity: "간격재 설치" }],
    qualityChecks: [{ checkItem: "피복두께", result: "37 mm" }], nonconformances: description,
  },
  corrective_action_request: {
    projectName, ncrRef, issueDate: day, description,
    requiredAction: "간격재 배치를 확인하고 조치 전후의 실측 기록을 제출해 주세요.",
  },
  quality_audit_report: {
    projectName, auditDate: day, auditType: ["internal"], auditScope: "자재 입고 기록",
    items: [{ clause: "자재 관리", finding: "반입 기록에 차량번호 누락", evidence: "예제 반입대장 3쪽" }],
  },
  ready_mixed_placement_check: {
    ...placement, structureName: "업무동", part: location,
    equipment: [{ equipmentName: "펌프카", unitsUsed: "1", checkResult: "장비 점검표 수령" }],
  },
  asphalt_placement_check: {
    siteName: projectName, inspectionDate: day, supplyPlant: "예제 공장", placementLocation: "진입로 A구간",
    equipment: [{ equipmentName: "피니셔", unitsUsed: "1", checkResult: "장비 점검표 수령" }],
  },
  monthly_test_report: {
    projectName, reportMonth: "2026-12", submittedAt: day,
    items: [{ workType: "콘크리트공", testKind: "슬럼프", planned: "12", prevExecuted: "3", monthExecuted: "1" }],
  },
  defective_material_disposal_pledge: {
    projectName, truckNo: "예제 1호차", materialAndSpec: "레미콘 25-24-150", returnSite: "예제 공장",
    returnedAt: day + "T10:20", returnCause: "발주 규격과 납품서의 규격이 다름",
  },
};
