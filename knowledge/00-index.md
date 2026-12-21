# 현장 품질관리와 검측 자료 인계 기준

## 1-1. 검측 대상과 시점

[원문] 2026-12-21 확인. `src/ontology/standard-bridge.json` 판 1의 대응 관계와 공종별 검측점의 `stage`, `requiresEvidence`를 따른다. 공종 코드는 한 공종으로 좁혀지는 closeMatch, narrowMatch만 채택한다. 범위가 일부 겹치는 코드로 공종을 추정하지 않는다. 검측 시점은 전(pre 또는 before), 중(during), 후(post 또는 after)로 나누며 지정한 시점의 증빙만 요청한다. `src/tools/compile-inspection-references.ts`의 「건설공사 품질관리 업무지침」 제38조 참조는 `standard.guideline.art38`로 유지한다. 현장별 「검측업무지침」과 계약으로 현장별 일정을 확인한다. 날짜를 자동 기입하지 않는다.

해석 선택 — 검측표에서 혼합물 시험 빈도를 포장 두께·평탄성에 옮기거나 관 제품 시험 빈도를 현장 수압시험에 옮기지 않는다. 업무지침 별표 2의 시험 행은 종목별로 확인한다.

해석 선택 — 시험의 relatedWork와 자재의 requiresTest를 합치되, 공종 범위가 명시된 시험을 다른 공종으로 옮기지 않는다. 거푸집 해체 직전 확인은 수록한 KCS 14 20 12 표 3.3-1의 측면·내구성·밑면 조건과 현장양생공시체 기록을 구분한다. 검측 문구는 원래 검측점의 조건을 그대로 나누며 원자료가 없는 판정값은 만들지 않는다.

지금 코드 — 있음. `src/knowledge/work-tests.ts`, `src/knowledge/inspection-items.ts`, `src/tools/chain-quality-inspection.ts`, `src/ontology/resolver.ts`, `src/tools/compile-inspection-request-references.ts`, `tests/inspection-evidence.test.mjs`

## 1-2. 현장 증빙과 검측 초안

[원문] 2026-12-21 확인. 문서 필드는 `src/schemas/document-schemas.json`의 inspection_checklist와 inspection_request를 따른다. 입력 규격은 [검측 자료 연동](../docs/inspection-evidence.md)의 1판을 따른다.

해석 선택 — 기본 입력은 현장 검측표다. 현장·검측 번호·위치·공종과 항목별 명칭·기준·단위·출처를 고정하고 매번 새 검측 기록을 받는다. 실측값이 없으면 미측정으로 남긴다. 외부 서비스나 도면 판독 결과 없이 검측과 재검측, 서류 작성, 로컬 기록이 가능해야 한다.

사례 직접검측: 가상 검측표에 피복두께 37mm(예제 하한 40mm), 간격 미측정 → 재확인 2건. 같은 기준으로 42mm·190mm(예제 상한 200mm) 재측정 → 담당자 확인 대기 ([입력](../examples/inspection.json)과 [재검측](../examples/reinspection.json)).

해석 선택 — 외부 부재별 자료를 받는 경우 도면 부재·출처와 기록의 연결이 확인되는 범위에서만 기준을 옮긴다. 평균과 개별 결과를 별도 보존하고 기준 누락, 불일치, 미결 질문은 원자료로 돌아갈 수 있게 남긴다. 문서의 검사 결과·판정·서명은 담당자가 확인한다. 질문 수나 재검토 건수로 적합성을 판단하지 않는다.

해석 선택 — 필수 표는 각 행의 핵심 열에 내용이 있는지 본다. 시점에 따라 나중에 적는 결과와 서명은 자동 입력하지 않는다. 시험 빈도 보완을 거쳐 생성과 검수에 같은 값을 쓴다.

해석 선택 — 부재별 연동은 현장·도면·부재·시료가 같은 재검측본만 대조한다. 기준이 달라지거나 항목이 사라지면 보류한다. 직무별 참고 자료는 시방 기준이 될 수 없다.

지금 코드 — 있음. `src/lib/inspection-record.ts`, `src/lib/inspection-import.ts`, `tests/inspection-standalone.test.mjs`, `src/tools/review-inspection-followup.ts`, `tests/inspection-followup.test.mjs`, `src/tools/review-inspection-evidence.ts`, `src/tools/review-quality-document.ts`, `tests/inspection-evidence.test.mjs`

## 1-3. 시험성적서 관측값

[원문] 2026-12-21 확인. `src/tools/evaluate-observation.ts`의 관측값 계약과 `src/tools/chain-test-report-review.ts`의 항목별 결과를 따른다.

참조 범위 — 관측값 처리기가 연결하는 근거는 압축강도 후속 확인의 KCS 14 20 10, 기온과 콘크리트 온도를 구분하는 KCS 14 20 40 및 KCS 14 20 41, 반품 관련 안내의 건설공사 품질관리 업무지침 제41조다. 현장 시방서의 적용 조건을 별도로 확인한다.

해석 선택 — 도면·시방서에 제시된 요구값과 실측값을 구분할 수 없거나 별도 현장 기준과 내장 기준의 일치 여부가 불분명하면 자동 판정을 보류한다. 관측값 처리 오류가 있는 묶음에 전항 기준 내라는 요약을 붙이지 않는다.

해석 선택 — 부적합 후속 문서는 원 시험 결과와 담당자가 준 조치·재시험·재검측 기록을 구분한다. 다른 항목과 다른 기준의 재시험을 혼용하지 않는다. 최종 승인과 종결은 담당자가 결정한다.

해석 선택 — 교체된 압축강도 단순 비교 기준은 기록에 보존한다. `deprecated`가 참이면 현재 판정에 쓰지 않고 `supersededBy`에서 확인할 기준을 알린다. 원본 번호·시료·시험 행이 같은 기록은 한 묶음에서 중복 대조하지 않는다.

해석 선택 — 내장 기준이 검증된 시험과 현장 시방서 수치 대조를 분리한다. 현장 대조는 같은 시험 행·규격·단위의 개별 측정값에만 적용한다. `src/ontology/project-quantities.json`은 시험명과 단위의 조합만 담는다. 한계값은 출처를 밝힌 현장 문서에서 받으며 자동 합부·종결에 쓰지 않는다.

지금 코드 — 있음. `src/lib/project-comparison.ts`, `src/lib/nonconformance-followup.ts`, `src/judgment/veto.ts`, `src/tools/chain-test-report-review.ts`, `tests/inspection-evidence.test.mjs`

## 1-4. 품질시험계획과 물량

[원문] 2026-12-21 확인. `src/knowledge/test-standard-links.ts`가 잇는 업무지침 별표 2 행과 `src/schemas/document-schemas.json`의 quality_test_plan 열을 대조한다.

참조 범위 — 시험계획 근거 도구에서 건축법 시행령 제2조의 다중이용 건축물 입력과 건설공사 품질관리 업무지침 제8조의 빈도 조정 확인을 구분한다. 수립 대상 여부와 물량별 횟수 계산은 별개다.

해석 선택 — 수공구조물공사의 함수비·다짐·현장밀도·투수는 별표 2의 해당 절(t09-r001~012)에서만 조회한다. 일반 토공은 그 절을 제외한다. 흙 다짐도는 현장밀도와 연결하며 실내 다짐과 구분한다. 포장 공종에는 흙의 별칭 규칙을 적용하지 않는다. 수공구조물의 다짐도에 노체·노상 수치를 적용하지 않는다.

해석 선택 — 공종과 자재가 함께 맞는 시험을 올린다. 연결된 원문에서 빈도가 구분되지 않으면 후보를 남기고, 물량의 단위·하루·동일 배합 등 원문 조건을 확인할 수 있을 때만 횟수를 계산한다. 잔량 처리·조정 빈도는 담당자가 확인한다. 자재나 별표 2로 연결되지 않는 시험은 별도 확인 대상으로 보인다.

지금 코드 — 있음. `src/tools/chain-quality-test-plan.ts`, `src/lib/plan-rows.ts`, `src/lib/test-plan-fill.ts`, `src/tools/compile-quality-test-plan-references.ts`

## 1-5. 자재 반입과 서류 대조

[원문] 2026-12-21 확인. `src/ontology/graph/nodes/materials`의 requiresDocument, requiresTest와 시험별 requiresEvidence를 구분한다.

해석 선택 — 반입 자료는 같은 자재·규격·공급원·로트인지 원본별로 대조한다. 연결 자료가 없거나 서로 다르면 해당 항목을 보류한다. 서류 값의 일치만으로 자재 성능이나 사용 승인을 판정하지 않는다.

지금 코드 — 있음. `src/lib/material-receipt.ts`, `src/tools/get-material-quality-profile.ts`, `tests/material-receipt.test.mjs`
