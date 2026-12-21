# 품질시험계획부터 시정조치 확인까지

현장별로 담당자가 자료를 대조하고 다음 서류를 선택한다. 도구 사이에 자동으로 저장되는 업무 상태는 없다. 단독 사용 시 [재확인 기록](inspection-evidence.md)을 명령줄에서 명시적으로 관리할 수 있다. 각 호출의 `result`와 `basis`를 현장 기록과 함께 보관한다. 아래 수치와 번호는 호출을 재현하기 위한 가상 자료다.

## 1. 오늘 할 시험과 검측 준비

`chain_daily_quality_briefing`에 `workTypes`를 주면 공종별 시험과 준비할 서류를 볼 수 있다. `chain_quality_test_plan`에는 계획 물량도 줄 수 있다.

```json
{
  "workTypes": ["콘크리트 타설"],
  "quantities": [{
    "workTypeId": "work.concrete_placement",
    "materialId": "material.ready_mixed_concrete",
    "quantity": 240, "unit": "㎥", "singleDaySingleMix": true
  }]
}
```

- 물량과 단위, 하루 한 배합인 조건을 위와 같이 주면 예제에서는 6개 행에 2회씩 채운다. 잔량 처리 등 확인할 점은 `pending`에 남는다.
- `frequencyBasis`로 시험 빈도의 출처를 확인한다. 빈도가 여러 가지면 적용할 자재 종별과 시험방법을 확인하고 직접 보완한다. `additionalTests`는 계획에 별도로 검토할 시험이다.
- `chain_quality_inspection`은 다음과 같이 호출한다. 해당 시점의 `drafts`에서 검측점별 `checklist`와 `request`를 한 건씩 꺼낸다. `requiredEvidence`는 준비할 서류다. 실제 붙임은 따로 등록한다.

```json
{"workType":"콘크리트 타설","stage":"before","projectName":"견본 공사","locationAndPart":"가 구역","workQuantity":"240㎥"}
```

`stage`는 전·중·후에 각각 `before`·`during`·`after`를 쓴다. 거푸집 해체 직전처럼 같은 시점 안에서도 구별해야 할 때는 `inspectionPoint`에 `inspection.formwork_stripping`처럼 검측점 하나를 지정한다. 전체 목록은 `profile.inspectionCheckpoints`에 있다. 부재별 도면과 현장 확인 기록을 받았을 때는 [검측 자료 연동](inspection-evidence.md)의 `review_inspection_evidence`로 위치와 자료 출처를 먼저 대조한다.

## 2. 반입한 자재와 서류 대조

`get_material_quality_profile`은 세 원본의 자재·규격·공급원과 납품서·성적서의 로트를 대조한다. 번호의 앞자리 0을 유지한다.

```json
{
  "material":"철근",
  "receipt":{
    "approval":{"sourceRef":"A-1","material":"철근","specification":"SD400 D16","supplier":"공장 A"},
    "delivery":{"sourceRef":"D-1","material":"철근","specification":"SD400 D16","supplier":"공장 A","lot":"007"},
    "certificate":{"sourceRef":"C-1","material":"철근","specification":"SD400 D16","supplier":"공장 A","lot":"007"}
  }
}
```

`receipt.status`가 `held`면 `recheck`에서 누락과 불일치를 확인한다. `matched`여도 성능, 공급원 승인 여부와 현장 사용 가능 여부는 담당자가 원본을 보고 판단한다.

## 3. 시험성적서 대조

`chain_test_report_review`에는 두 가지 입력 방법이 있다. 한 번에 하나만 쓴다.

**수록한 기준을 적용할 때**는 시험마다 문장을 나눈다. 하나의 시험에서 평균을 내는 시료들은 한 문장에 함께 적는다.

```json
{"observations":["슬럼프 205mm, 호칭 슬럼프 150mm","공기량 4.5%"]}
```

`verdicts`에서 비교 결과와 `draft`를 확인한다. 예제의 첫 번째 항목에는 부적합 검토 입력인 `ncrInput`이 생긴다. 종목이 섞여 있거나 기준을 고를 수 없는 경우는 원본으로 돌아간다.

**현장 문서로 수치를 대조할 때**는 공종·자재 프로필의 `tests[].projectRows`에서 종별과 시험종목에 맞는 `rowId`와 단위를 찾는다. 내장 합격 기준이 없는 시험 중 지원하는 항목만 나온다. `limit`과 `reading`에 각 원본의 실제 문서 번호와 위치를 적는다.

```json
{
  "testItem":"test.rebar_mechanical", "material":"철근",
  "projectChecks":[{
    "limit":{"sourceRef":"견본 시방서 1쪽","specification":"시험용 가상 규격","rowId":"t02-r135","unit":"MPa","min":405},
    "reading":{"sourceRef":"견본 성적서 1쪽","specification":"시험용 가상 규격","rowId":"t02-r135","unit":"MPa","sampleId":"가","value":400}
  }]
}
```

`material`을 함께 지정할 때는 자재 ID 또는 정식 명칭을 쓴다. 강종과 세부 제품명 등 검색 별칭은 두 원본의 규격에 적는다. 같은 성적서·시험 행·시료가 중복되면 재측정 여부와 각 기록의 출처를 먼저 확인한다.

하한 `min`과 상한 `max`는 경계를 포함한다. 둘 중 하나 이상이 필요하다. `projectChecks[].status`는 범위 안(`within`), 밖(`outside`), 보류(`held`)를 구분한다. 이 예제는 범위 밖이다. 단위를 변환하거나 시료를 평균 내지 않는다. 시험 전체의 합부와 부적합 보고서 발행은 담당자가 판단한다.

## 4. 부적합과 후속 문서

`chain_nonconformance_report`에 원 시험의 `ncrInput`을 넘긴다. 후속 기록을 받으면 같은 입력에 `followUp`을 추가한다. 확인하지 않은 항목은 생략한다.

```json
{
  "testId":"test.slump","observation":"슬럼프 205mm, 호칭 슬럼프 150mm",
  "followUp":{
    "projectName":"견본 공사","location":"가 구역","ncrRef":"NCR-A1",
    "requiredAction":"공급자 조사 요청","actionTaken":"공급자 조사서 수령",
    "sampleId":"A","testedOn":"2026-03-07",
    "retestNcrRef":"NCR-A1","retestLocation":"가 구역","retestReportNo":"재시험-1",
    "retestSampleId":"A","retestedOn":"2026-03-07",
    "retestObservation":"슬럼프 150mm, 호칭 슬럼프 150mm","sameTargetConfirmed":true
  }
}
```

`sameTargetConfirmed`는 담당자가 원본을 대조한 경우에만 참으로 준다. 다른 시료·다른 위치·다른 시험 기준 등은 `recheck`를 확인한다. 동일 대상의 확인 기록과 실제 조치가 있을 때 재시험 결과를 조치 결과서로 옮긴다. 현장 재검측은 별도 `reinspectionRecord`에 적는다. 자동 종결은 하지 않는다.

## 5. 문서 만들기와 재검토

초안 한 건에서 `docId`와 `formValues`만 꺼내 `generate_quality_document`에 넣는다. 먼저 `format`을 `md`로 지정해 미리 본다. `review_quality_document`에 같은 두 값을 주면 필수 표의 누락 열과 수치·날짜 오류 등을 확인한다. 실제 본문과의 대조에는 `markdown`도 함께 보낸다. 보완 뒤 `format`을 `hwpx`로 지정하면 한글 파일을 만든다. 문서 번호·실측값·확인자·서명 등은 현장 기록으로 채운다.
