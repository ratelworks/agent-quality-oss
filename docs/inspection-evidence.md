# 현장 검측표 작성과 재확인

`review_inspection_evidence`는 현장 기록을 읽어 확인할 원본과 작성 가능한 서류를 구분합니다. JSON 한 건을 MCP 도구의 인자로 주거나 명령줄에서 표준 입력으로 보냅니다. 현장 기록만으로 사용할 수 있으며 서버나 외부 제품 계정이 필요하지 않습니다. 검토 도구 두 개는 자료를 저장하지 않습니다. 이 컴퓨터에 기록을 남길 때만 명령줄의 `followup`을 사용하세요.

## 현장 검측표 직접 입력

`schema`는 `quality.inspection/1`입니다. 아래 정보는 현장 기록에서 가져옵니다. 단위 변환이나 기준 추정은 하지 않습니다.

| 항목 | 입력 방법 |
|---|---|
| `project`, `inspectionId` | 현장명과 그 현장 안에서 고유한 검측 번호 |
| `location`, `workType` | 위치·대상과 공종. 도면 번호나 타설 차수는 없어도 됩니다. |
| `recordRef` | 이번 실측 기록의 번호나 위치. 재검측 때는 새 기록을 사용합니다. |
| `items` | 각 행에 고유 번호 `id`, 항목명 `name`, 기준 출처 `basis`, 실측값 `actual`을 적습니다. 미측정은 `null`입니다. |
| 수치 기준 | 단위 `unit`과 하한 `min` 또는 상한 `max`를 적습니다. 둘 다 적으면 양 끝을 포함한 범위로 비교합니다. |
| 문자 기준 | `expected`에 현장 기준 문구를 적습니다. 양 끝 공백을 제외하고 같은 문자일 때 일치로 봅니다. |

## 예제 실행

저장소 루트에서 빌드한 뒤 다음 명령을 실행합니다. 설치한 패키지에서는 `node build/cli.js` 대신 `agent-quality-oss`를 사용합니다. [설치 후 바로 실행하는 예제](../README.md#현장-검측표로-바로-시작하기)도 있습니다.

```sh
node build/cli.js call review_inspection_evidence --inputJson - < examples/inspection.json
```

[가상 현장 자료](../examples/inspection.json)에서 1층 A구획 B-01의 피복두께는 37mm이고 예제 시방 기준은 40mm 이상입니다. 철근 간격 실측은 빠져 있습니다. 두 항목 모두 `result.recheck`에 남습니다. 서류에는 40mm 이상, 200mm 이하라는 예제 기준과 자료 위치가 들어갑니다. 다른 현장에 적용할 때는 해당 현장 기준이 필요합니다.

명령줄에서 첫 번째 체크리스트의 본문을 보려면 다음과 같이 연결합니다. `format`을 `hwpx`로 바꾸면 이 컴퓨터에 문서 파일이 만들어집니다.

```sh
node build/cli.js call review_inspection_evidence --inputJson - < examples/inspection.json |
  node --input-type=module -e '
    import { text } from "node:stream/consumers";
    const { result } = JSON.parse(await text(process.stdin));
    const draft = result.drafts.find(d => d.docId === "inspection_checklist");
    if (!draft) throw Error("검측 대상과 원자료를 확인하세요.");
    console.log(JSON.stringify({ ...draft, format: "md" }));
  ' |
  node build/cli.js call generate_quality_document --inputJson -
```

## 공종과 시점으로 준비 자료 찾기

`resolve_worktype`은 공종명과 공공 공종 코드 한 개를 받습니다. 대응표에서 범위가 가까운 W253·W2551·W21과 더 좁은 W254·W0322를 연결하며 W23은 범위가 일부만 겹쳐 선택을 보류합니다. `resolved.classification`에서 코드·관계·대응표 판을 확인하세요.

```sh
node build/cli.js call compile_inspection_request_references --workType W2551 --stage before
```

검측요청서와 검측 준비 자료 모두 before(pre), during, after(post)를 받습니다. 현장별 검측 요청 기한은 계약과 검측업무지침에서 별도로 확인합니다.

## 조치 후 재확인

`review_inspection_followup`은 `initial`에 [현장 검측표](../examples/inspection.json)를 받습니다. 다시 확인한 뒤에는 `current`에 [전체 재검측표](../examples/reinspection.json)를, 그 사이에 받은 검측본은 `history` 배열에 시간순으로 넣습니다. 제공한 모든 판을 대조합니다. 다른 사용자의 기록을 열거나 저장하지 않습니다.

- `issues`는 확인 질문, 실측값, 적용 기준과 원기록 위치입니다. `pending`은 아직 대조가 끝나지 않은 항목 번호입니다. `withheld`에 보류 사유가 남을 수도 있습니다.
- 같은 현장·검측 번호·위치·공종끼리 비교합니다. 항목 번호와 이름, 단위, 기준과 출처를 유지하고 실측값과 기록 위치를 갱신하세요. 새 검측에서 행이 빠지거나 원래 기준이 달라지면 담당자에게 돌려보냅니다.
- `methodRefs`는 검토자가 제공한 참고 자료의 제목과 식별값입니다. 현장에 맞는지는 확인해야 합니다. 실측값과 시방 기준이 대조되어도 `readyForReview`는 담당자의 원자료 검토를 기다린다는 뜻입니다. 합격·종결·작업 개시는 따로 판단합니다.

### 이 컴퓨터에서 담당자와 기한을 관리하는 방법

`followup`은 표준 입력으로 JSON 한 건을 받습니다. 다음 예제는 저장소에서 실행합니다. 예제의 수치와 자료 이름은 모두 가상입니다. 시험용으로 별도 저장 폴더를 쓰려면 `QUALITY_LOCAL_DIR`을 지정하세요.

```sh
node --input-type=module -e '
  import { readFileSync } from "node:fs";
  const initial = JSON.parse(readFileSync("examples/inspection.json", "utf8"));
  console.log(JSON.stringify({op:"open", initial,
    assignee:"철근 담당", dueOn:"2026-12-22", photoRefs:["사진 1"]}));
' | node build/cli.js followup

echo '{"op":"list","project":"예제 현장","workTypes":["철근 배근"]}' | node build/cli.js followup
```

조회 결과의 `items`는 기한순 현장 미결 건 전체입니다. `through`에 날짜를 지정하면 그날까지인 건만 나옵니다. `workTypes`를 주면 `daily`에 해당 공종의 준비 사항이 함께 나옵니다.

1. 재검측 자료를 받으면 `op`를 `reinspect`로 둡니다. 직전 조회의 `id`·`revision`, 조치 내용 `action`, 전체 재검측본 `current`를 넣습니다. 현장과 증빙 위치는 검측표에서 가져옵니다. 사진 번호는 `photoRefs` 배열에 추가할 수 있습니다. 사진 번호는 참조로만 저장합니다.
2. `awaiting_review`는 수치 대조 후 확인 대기입니다. 담당자가 직접 검토한 기록이 있다면 `op`를 `acknowledge`로 두고 `project`, 최신 `id`·`revision`, 확인자 `reviewer`와 확인 기록 번호 `confirmationRef`를 보냅니다. 이 기록은 현장 서명을 대신하지 않습니다.
3. `list`에 `includeAcknowledged`를 참으로 주면 확인한 건도 보입니다. 같은 판에 동시에 기록하면 한 건만 저장되므로 다시 조회하세요.

기본 저장 폴더는 `~/.agent-quality-oss/followups`입니다. 현장 원본과 담당자 정보가 들어갑니다. 개인별 권한과 백업을 관리하는 폴더에서 사용하세요. 여러 사람이 공유하는 서비스에서는 서비스의 현장별 권한과 저장소를 사용하고, 대조 도구에 필요한 자료만 전달하세요.

다음 명령은 위 가상 현장에서 검측-01의 현재 판을 조회해 재측정 자료를 등록합니다. 첫 기록을 만든 뒤 한 번만 실행하세요.

```sh
echo '{"op":"list","project":"예제 현장"}' | node build/cli.js followup |
  node --input-type=module -e '
    import { readFileSync } from "node:fs";
    const { items } = JSON.parse(readFileSync(0, "utf8"));
    const { id, revision } = items.find(r => r.trace.inspectionId === "검측-01");
    const current = JSON.parse(readFileSync("examples/reinspection.json", "utf8"));
    console.log(JSON.stringify({op:"reinspect", id, revision, current, action:"간격재 조정 후 재측정"}));
  ' | node build/cli.js followup
```

## 선택 사항 — 외부 검측 자료 가져오기

외부에서 작성한 자료가 있다면 [부재별 입력 예제](../examples/inspection-evidence.json)처럼 그대로 전달할 수 있습니다. 외부 자료는 다음 세 형식을 지원합니다. 세 형식 모두 `reviewOnly=true`, `canStart=false`가 필요합니다. `autoPromote=false`는 현장 대조표에서만 생략할 수 있습니다. 응답은 항상 사람의 검토를 요구하며 작업 개시·승인·기록 승격을 허가하지 않습니다.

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

재확인 추적에는 `cask.qc-records/1` 원본도 쓸 수 있습니다. 최초부터 재검측까지 같은 형식을 유지하세요. 도면 판본과 파일 식별값, 부재·구획·차수, 배치·전표·시료가 달라지면 같은 건으로 묶지 않습니다. 출처는 도면, 시방, 측정 기록 순으로 둡니다. 로컬 등록 시 `project`와 `sourceRef`, 재검측 시 `project`와 `evidenceRef`를 명시합니다.
