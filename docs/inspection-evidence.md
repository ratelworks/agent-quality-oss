# 검측 자료 연동

`review_inspection_evidence`는 현장 기록을 읽어 확인할 원본과 작성 가능한 서류를 구분합니다. JSON 한 건을 MCP 도구의 인자로 주거나 명령줄에서 표준 입력으로 보냅니다. 도면을 해석하거나 원본 파일을 내려받는 단계는 자료를 제공하는 쪽에서 수행합니다. 별도 서버나 계정이 필요하지 않습니다.

## 예제 실행

저장소 루트에서 빌드한 뒤 다음 명령을 실행합니다.

```sh
node build/cli.js call review_inspection_evidence --inputJson - < examples/inspection-evidence.json
```

[가상 현장 자료](../examples/inspection-evidence.json)에서 1층 A구획 B-01의 피복두께는 37mm이고 예제 시방 기준은 40mm 이상입니다. 철근 간격 실측은 빠져 있습니다. 두 항목 모두 `result.recheck`에 남습니다. 서류에는 40mm 이상, 200mm 이하라는 예제 기준과 자료 위치가 들어갑니다. 다른 현장에 적용할 때는 해당 현장 기준이 필요합니다.

명령줄에서 첫 번째 체크리스트의 본문을 보려면 다음과 같이 연결합니다. `format`을 `hwpx`로 바꾸면 이 컴퓨터에 문서 파일이 만들어집니다.

```sh
node build/cli.js call review_inspection_evidence --inputJson - < examples/inspection-evidence.json |
  node --input-type=module -e '
    import { text } from "node:stream/consumers";
    const { result } = JSON.parse(await text(process.stdin));
    const draft = result.drafts.find(d => d.docId === "inspection_checklist");
    if (!draft) throw Error("검측 대상과 원자료를 확인하세요.");
    console.log(JSON.stringify({ ...draft, format: "md" }));
  ' |
  node build/cli.js call generate_quality_document --inputJson -
```

## 입력과 출력

입력의 `schema`가 아래 세 값 중 하나여야 합니다. 공통으로 `reviewOnly=true`, `canStart=false`가 필요합니다. `autoPromote=false`는 현장 대조표에서만 생략할 수 있습니다. 응답은 항상 사람의 검토를 요구하며 작업 개시·승인·기록 승격을 허가하지 않습니다.

| 입력 | 필요한 자료 | 검토 결과 |
|---|---|---|
| `cask.qc-records/1` | 한 부재의 `trace`, `checks`, `summary` | 원본 대조 내역, 재확인 항목, 보류 사유, 검측 체크리스트와 요청서 초안 |
| `cask.qc-audit/1` | 구획별 `checks`와 `recheck` 번호 목록 | 일치·이상·보류를 구분하고 이상·보류 행에 구획과 출처를 붙여 반환 |
| `cask.cooper-qc/1` | `orchestrator`가 Cooper인 검토 요약과 `inputs`, `sessions`, `priorChecks`, `cases` | 사례별 질문 수와 재검토·미결 번호, 제출본 식별값. 미결이 없어도 원답 확인 필요 |

- 부재 기록의 `trace`에는 프로젝트, 원도면 식별값 목록, 부재 번호·구획·타설 차수·참조, 배치·전표·시료 번호가 들어갑니다. `checks` 각 행은 `id`, `status`, `actual`, `expected`, `refs`를 갖습니다. 누락값은 null로 둡니다. `summary`에는 match, mismatch, missing, no_criterion, not_applicable 다섯 상태의 건수가 모두 필요합니다.
- `member.drawing`과 `member.source`가 도면 참조와 구획까지 일치해야 서류를 만듭니다. 철근(bar), 배합(mix), 반입(delivery), 강도(strength)는 각각 대조 결과나 연결 행(.link)이 있어야 합니다. 관련 배합·전표·시료 연결이 끊어지면 해당 서류를 `withheld`에 남깁니다. 계량표가 비해당이면 전표부터 확인합니다.
- 원본에 명시된 항목 중 단위와 뜻을 아는 기준만 옮깁니다. 설계 본수·가공 길이의 검산이 맞지 않으면 해당 값은 빼고, 개별 공시체와 평균은 각각 기록합니다. 측정값과 적용 기준이 다른 경우에는 요구 기준을 초안에 적고 실측값은 원자료에 남깁니다. `checks`의 시정 문구와 참조는 제공자가 쓴 자료입니다.
- 현장 대조표의 행에는 `id`, `lot`, `kind`, `ref`, `basis`, `status`, `facts`가 필요합니다. 종류는 cover, sampling, standard, core, indirect, waterBinder, displayRatio를 받습니다. 재확인 번호와 이상·보류 행이 다르면 입력을 거절합니다.
- Cooper 요약은 사례별 `questions`, `retry`, `unresolved`, `submission`을 읽습니다. 같은 질문 번호가 여러 사례에 있어도 분리합니다. 전표·부재·실측값이 없는 요약과 구획별 대조표에서는 서류를 만들지 않습니다.

중복 번호와 집계 불일치를 검사합니다. 원본 식별값은 대조를 위한 기록으로 보존합니다. 입력의 진위, 대조 계산의 정확성, 도면 최신 여부는 원본과 함께 확인하세요. `result.drafts`의 한 건을 `review_quality_document`에 넣어 누락을 확인하고, 담당자가 공사량·일정·결과와 서명을 보완합니다.

## 공종과 시점으로 준비 자료 찾기

`resolve_worktype`은 공종명과 공공 공종 코드 한 개를 받습니다. 대응표에서 범위가 가까운 W253·W2551·W21과 더 좁은 W254·W0322를 연결하며 W23은 범위가 일부만 겹쳐 선택을 보류합니다. `resolved.classification`에서 코드·관계·대응표 판을 확인하세요.

```sh
node build/cli.js call compile_inspection_request_references --workType W2551 --stage before
```

검측요청서와 검측 준비 자료 모두 before(pre), during, after(post)를 받습니다. 현장별 검측 요청 기한은 계약과 검측업무지침에서 별도로 확인합니다.
