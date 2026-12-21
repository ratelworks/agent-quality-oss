# 검측 자료 인계 기준

## 1-1. 검측 대상과 시점

[원문] 2026-12-21 확인. `src/ontology/standard-bridge.json` 판 1의 대응 관계와 공종별 검측점의 `stage`, `requiresEvidence`를 따른다. 공종 코드는 한 공종으로 좁혀지는 closeMatch, narrowMatch만 채택한다. 범위가 일부 겹치는 코드로 공종을 추정하지 않는다. 검측 시점은 전(pre 또는 before), 중(during), 후(post 또는 after)로 나누며 지정한 시점의 증빙만 요청한다. `src/tools/compile-inspection-references.ts`의 「건설공사 품질관리 업무지침」 제38조 참조는 `standard.guideline.art38`로 유지한다. 현장별 「검측업무지침」과 계약으로 현장별 일정을 확인한다. 날짜를 자동 기입하지 않는다.

지금 코드 — 있음. `src/ontology/resolver.ts`, `src/tools/compile-inspection-request-references.ts`, `tests/inspection-evidence.test.mjs`

## 1-2. 현장 증빙과 검측 초안

[원문] 2026-12-21 확인. 문서 필드는 `src/schemas/document-schemas.json`의 inspection_checklist와 inspection_request를 따른다. 입력 규격은 [검측 자료 연동](../docs/inspection-evidence.md)의 1판을 따른다.

해석 선택 — 도면 부재·출처와 기록의 연결이 확인되는 범위에서만 기준을 옮긴다. 평균과 개별 결과를 별도 보존하고 기준 누락, 불일치, 미결 질문은 원자료로 돌아갈 수 있게 남긴다. 문서의 검사 결과·판정·서명은 담당자가 확인한다. 질문 수나 재검토 건수로 적합성을 판단하지 않는다.

지금 코드 — 있음. `src/tools/review-inspection-evidence.ts`, `src/tools/review-quality-document.ts`, `tests/inspection-evidence.test.mjs`

## 1-3. 시험성적서 관측값

[원문] 2026-12-21 확인. `src/tools/evaluate-observation.ts`의 관측값 계약과 `src/tools/chain-test-report-review.ts`의 항목별 결과를 따른다.

해석 선택 — 도면·시방서에 제시된 요구값과 실측값을 구분할 수 없거나 별도 현장 기준과 내장 기준의 일치 여부가 불분명하면 자동 판정을 보류한다. 관측값 처리 오류가 있는 묶음에 전항 기준 내라는 요약을 붙이지 않는다.

지금 코드 — 있음. `src/judgment/veto.ts`, `src/tools/chain-test-report-review.ts`, `tests/inspection-evidence.test.mjs`
