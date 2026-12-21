# ![agent-quality-oss · 건설현장 품질관리, 검측부터 재확인까지](./docs/assets/readme-cover.svg)

[![npm 버전](https://img.shields.io/npm/v/agent-quality-oss?color=08766e)](https://www.npmjs.com/package/agent-quality-oss)
[![Node.js 22.12 이상](https://img.shields.io/badge/Node.js-22.12%2B-236344)](https://nodejs.org/)
[![CI](https://github.com/ratelworks/agent-quality-oss/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/ratelworks/agent-quality-oss/actions/workflows/ci.yml)
[![CodeQL](https://github.com/ratelworks/agent-quality-oss/actions/workflows/codeql.yml/badge.svg?branch=main)](https://github.com/ratelworks/agent-quality-oss/actions/workflows/codeql.yml)
[![MIT 라이선스](https://img.shields.io/badge/License-MIT-245370)](./LICENSE)

**agent-quality-oss**는 건설현장 품질관리자와 감리원이 **품질 문서 23종**을 작성하고 검토하는 오픈소스 도구입니다. 품질시험계획서와 검측요청서를 한글 파일로 만들고, 시험 방법과 빈도의 근거를 찾고, 시정 후에도 확인이 필요한 항목을 추적합니다.

**제공** 황룡건설(주)<br>
**개발** 주식회사 라텔웍스 (Ratelworks Inc.)<br>
**코드 기여자** [라텔웍스 (@ratelworks)](https://github.com/ratelworks)

[바로 시작](#브라우저에서-시작하기) · [현장 업무](#현장-운영-흐름) · [현장 질문](#현장에서-자주-묻는-질문) · [검측과 재확인](#현장-검측표로-바로-시작하기) · [AI 연결](#ai-비서에-연결하기) · [결재 전 확인](#결재-전-확인할-사항) · [개발 문서](#개발과-기여)

## 타설 전에 무엇을 다시 확인해야 할까요?

1층 A구획 보 B-01의 철근을 검측했습니다. 피복두께는 37 mm로 기록했고 철근 간격은 비어 있습니다. [검측표 1호](./examples/inspection.json)를 읽으면 **기준에 못 미친 값**과 **측정하지 않은 항목**을 구분해 보여 줍니다. 각각 어떤 조치가 필요한지 살펴보세요.

<picture>
  <source media="(max-width: 600px)" srcset="./docs/assets/inspection-flow-mobile.svg">
  <img src="./docs/assets/inspection-flow.svg" width="1040" alt="가상 현장 보 B-01에서 피복두께 37 mm는 기준보다 3 mm 부족하고 철근 간격은 미측정입니다. 조치 후 각각 42 mm와 190 mm를 기록하면 담당자 확인을 기다립니다.">
</picture>

이 예제에서는 간격재를 조정한 뒤 같은 보에서 두 항목을 측정합니다. [재검측표 2호](./examples/reinspection.json)의 수치는 예제 시방에 맞습니다. 이제 담당자가 측정 기록과 현장을 대조할 차례입니다. **도구가 타설을 승인하지는 않습니다.**

설치 전에 가상 현장으로 만든 [검측요청서](./examples/inspection-request.hwpx)와 [검측 체크리스트](./examples/inspection-checklist.hwpx)를 한글에서 열어 볼 수 있습니다. GitHub에서 파일을 선택한 뒤 내려받기 버튼을 누르세요.

## 브라우저에서 시작하기

**AI 앱이나 회사 계정 없이 내 컴퓨터에서 작성할 수 있습니다.** [Node.js 22.12 이상](https://nodejs.org/)과 [Git](https://git-scm.com/)을 설치하고 터미널이나 PowerShell에서 아래 명령을 한 줄씩 실행하세요. 처음에는 소스와 패키지를 내려받을 인터넷 연결이 필요합니다.

```sh
git clone https://github.com/ratelworks/agent-quality-oss.git
cd agent-quality-oss
npm ci
npm run build
node build/cli.js viewer
```

브라우저가 열리지 않으면 [localhost:5273](http://localhost:5273)으로 접속하세요. 터미널에 다른 주소가 표시되면 그 주소를 사용하세요. 종료할 때는 터미널에서 `Ctrl+C`를 누릅니다. 다음부터는 `agent-quality-oss` 폴더에서 마지막 명령만 실행하면 됩니다.

> 이 안내는 현재 소스를 기준으로 합니다. npm에 게시된 판은 지원하는 기능이 다를 수 있습니다. [현장 검측 예제](#현장-검측표로-바로-시작하기)를 쓰려면 `node build/cli.js tools describe review_inspection_followup`으로 도구 설명이 나오는지 확인하세요.

### 첫 문서로 검측요청서 작성하기

내일 아침 1층 보의 철근 배근 상태를 확인받으려면 어떻게 적을까요? 처음 열리는 **검측요청서**에서 **작성 예시**를 눌러 보세요. 예시를 고쳐도 내 문서에 저장되지 않습니다. **다른 문서 작성**에서 양식을 바꾸면 해당 문서의 예시를 볼 수 있습니다.

[![검측요청서 작성 예시. 왼쪽에서 위치와 공종을 입력하면 오른쪽 인쇄 미리보기에 바로 나타납니다. 아래에는 검토, 한글 저장, DocLang 저장, 인쇄와 PDF 저장 버튼이 있습니다.](./docs/assets/viewer-inspection.png)](./docs/assets/viewer-inspection.png)

1. **내 문서**로 돌아와 **번호**, **요청일**, **받음**에 문서번호, 요청 날짜와 수신자를 적습니다.
2. **위치 및 공종**에 `1층 A구획 · 철근 배근`, **검측부위**에 `보 B-01`을 적습니다. **검측 요구일시**에는 실제 검측을 요청할 날짜와 시간을 넣습니다.
3. **검측사항**에 `피복두께와 철근 간격 확인`을 적습니다. **붙임**에 실제 첨부할 자료를 한 줄에 하나씩 적고 점검직원과 현장대리인을 입력합니다. 검측결과 통보란은 검측 담당자가 작성합니다.
4. 오른쪽 **인쇄 미리보기**에서 입력한 내용을 대조합니다. 휴대폰에서는 **양식 보기**를 누르세요. **검토**를 누르면 빠진 항목과 확인할 점이 표시됩니다. 예시의 **필수 항목 10/10 입력**은 필수 칸을 채웠다는 뜻입니다. 검측과 승인은 담당자가 진행합니다.
5. **한글 저장**을 눌러 `.hwpx` 파일을 받습니다. 한글에서 열어 검측부위, 날짜, 붙임 목록이 원자료와 일치하는지 확인하세요.

**인쇄 / PDF 저장**을 누르면 화면의 본문을 인쇄할 수 있습니다. 인쇄 창에서 용지가 A4 세로로 설정되어 있는지 확인하세요. **한글 저장**은 원본 서식이 있는 문서의 경우 그 서식에 맞춰 배치합니다. 한글 서식에 넣지 못한 내용이 표시되면 **DocLang 저장**으로 전체 항목이 담긴 정본(`.dclx`)도 받아 두세요.

> [!IMPORTANT]
> **내 문서의 입력값은 이 컴퓨터에 양식별로 한 건씩 임시 저장됩니다.** 같은 양식에 다른 현장 내용을 적기 전에 기존 문서를 내려받으세요. 현장마다 저장 위치를 나누려면 실행 전에 `QUALITY_LOCAL_DIR`을 서로 다른 폴더로 지정하세요.

### 한글 파일에서 확인할 내용

아래는 위 화면에서 저장한 **검측요청서**의 일부입니다. 요청일은 12월 21일이고, 검측을 받으려는 시각은 **12월 22일 오전 9시 30분**입니다. 두 날짜가 바뀌지 않았는지 확인하세요.

<p align="center">
  <a href="./docs/assets/inspection-request.png"><img src="./docs/assets/inspection-request.png" width="530" alt="한글 파일에 들어간 검측요청서와 검측결과 통보란. 보 B-01의 검측 요구일시와 확인할 두 항목이 위쪽에 적혀 있고, 아래쪽 검측결과와 지시사항은 비어 있습니다."></a>
</p>

- **점선 위**에는 누가, 어디를, 언제 검측해 달라는지 적혀 있습니다. 붙임에 문서 이름을 적어도 실제 자료가 첨부되지는 않습니다. 체크리스트와 참여자 명부를 따로 준비하세요.
- **점선 아래**에는 요청 번호와 수신자가 들어갑니다. 검측결과와 지시사항은 검측 후 담당자가 작성합니다. 이름을 입력해도 서명은 남지 않습니다.

[검측요청서 한글 파일 보기](./examples/inspection-request.hwpx) · 그림은 한글 파일을 렌더링한 예시입니다. 사용 환경에 따라 글꼴이나 줄바꿈이 달라질 수 있습니다.

## 현장 운영 흐름

| 업무 | 확인할 내용 | 작성하거나 검토할 문서 |
| --- | --- | --- |
| 시험계획 수립 | 공종·자재별 시험종목, 시험방법, 빈도와 근거 | 품질시험계획서, 검사 및 시험 계획(ITP) |
| 자재 반입 | 승인 자료·납품서·성적서의 규격과 공급원, 납품서와 성적서의 로트 번호 | 자재 공급원 승인 요청서, 시험성적서 검토 보고서 |
| 검측 준비 | 검측 위치와 시점, 현장 시방 기준, 실측값과 누락 항목 | 검측요청서, 검측 체크리스트 |
| 부적합 조치 | 원기록, 원인과 조치 내용, 재측정 자료와 담당자 확인 | 부적합 보고서(NCR), 시정조치 요구서(CAR), 부적합 조치결과 확인서 |

브라우저에서는 문서를 골라 직접 작성합니다. 여러 기록을 대조할 때는 아래 명령이나 [AI 비서](#ai-비서에-연결하기)를 사용하세요. [업무별 입력과 결과 예제](./docs/quality-workflow.md)에서 시험계획부터 시정조치까지 따라 할 수 있습니다.

<details>
<summary><strong>작성할 수 있는 문서 23종 보기</strong></summary>

<!-- stat:forms -->법령·고시가 서식이나 기재 내용을 정한 문서 11종(품질시험계획서 · 검측요청서 · 품질검사 실시대장 · 품질관리계획서 · 품질검사 성과 총괄표 · 검측 체크리스트 · 자재 공급원 승인 요청서 · 레미콘 시공품질관리 점검표 · 아스콘 시공품질관리 점검표 · 품질시험·검사실적 보고서 · 불량자재폐기 확약서) + 실무 서식 12종(부적합 보고서(NCR) · 레미콘 차량별 입회시험 기록지 · 공시체 제작·관리 기록지 · 검사 및 시험 계획(ITP) · 시험성적서 검토 보고서 · 품질관리 건설기술인 배치 내역서 · 부적합 조치결과 확인서 · 자체 품질점검 결과 보고서 · 품질검사 대행 의뢰서 · 품질관리 일지 · 시정조치 요구서(CAR) · 내부심사(품질감사) 보고서)<!-- /stat:forms -->

검측요청서처럼 원본 서식이 들어 있는 문서는 해당 서식의 칸에 값을 채웁니다. 원본에 칸이 없는 항목은 한글 파일에서 빠질 수 있습니다. 품질관리계획서와 실무 서식은 기재 항목에 맞춰 본문을 만듭니다.

</details>

### 현장에서 자주 묻는 질문

아래는 [가상 현장 예제](./docs/quality-workflow.md)를 실행한 결과입니다. 시험 횟수와 수치 기준은 해당 현장의 설계도서와 시방서로 확인하세요.

**“하루에 같은 배합으로 레미콘 240㎥를 타설합니다. 시험계획서에 몇 회로 적을까요?”**

예제에서는 슬럼프, 공기량, 염화물량, 콘크리트 온도, 단위수량, 압축강도 여섯 행에 각각 **2회**가 들어갑니다. 타설 날짜나 배합이 달라지면 물량을 다시 나누고 시험 빈도의 근거를 확인합니다. [시험계획 입력 예제](./docs/quality-workflow.md#1-오늘-할-시험과-검측-준비)

**“철근 규격과 공급원은 같은데 납품서에는 로트 007, 성적서에는 008이라고 적혀 있습니다.”**

서류가 같은 생산 묶음의 것인지 확인할 수 없어 공급원 승인 요청서 초안 작성을 보류합니다. 납품서 `D-1`에 해당하는 성적서를 받아 다시 대조하세요. [반입 예제](./docs/quality-workflow.md#2-반입한-자재와-서류-대조)에서 성적서의 `lot`만 `"008"`로 바꾸면 재현됩니다. 두 번호를 모두 `"007"`로 맞춰도 자재 사용 여부는 담당자가 결정합니다.

**“슬럼프 실측값이 205 mm입니다. 부적합 보고서를 써야 하나요?”**

| 입력한 내용 | 예제에서 확인한 결과 | 다음에 확인할 일 |
| --- | --- | --- |
| 실측 205 mm | 호칭값이 없어 판정 보류 | 납품서나 배합설계서에서 호칭 슬럼프 확인 |
| 호칭 150 mm, 실측 205 mm | 예제 상한 175 mm보다 30 mm 높음 | 현장 시방을 대조하고 성적서 검토 보고서 초안과 부적합 검토 자료 확인 |
| 조치 기록과 같은 대상의 재시험 150 mm | 조치결과 확인서 초안에 재시험 기록 반영 | 담당자가 시료, 위치, 원보고서 번호와 조치 근거를 대조한 뒤 종결 여부 결정 |

[시험성적서 대조](./docs/quality-workflow.md#3-시험성적서-대조) · [부적합과 후속 문서](./docs/quality-workflow.md#4-부적합과-후속-문서)

## 현장 검측표로 바로 시작하기

현장명, 검측 번호, 위치와 공종, 기준 출처와 실측값을 [현장 검측표](./docs/inspection-evidence.md#현장-검측표-직접-입력)에 적으면 검측 서류 초안과 재확인할 항목을 받을 수 있습니다. **도면 프로그램이나 외부 서버가 필요 없습니다.** 브라우저 입력 폼과 별도로, 저장소 최상위 폴더에서 새 터미널을 열어 실행하세요.

```sh
node build/cli.js call review_inspection_evidence --inputJson - < examples/inspection.json
```

PowerShell에서는 다음 명령을 사용하세요.

```powershell
cmd /c "node build/cli.js call review_inspection_evidence --inputJson - < examples/inspection.json"
```

[검측표 1호](./examples/inspection.json)를 대조하면 결과의 `result.recheck`에 두 항목이 남습니다. 아래 수치는 가상의 현장 시방을 사용한 예시입니다.

| 항목 | 예제 기준 | 첫 검측 | 재확인 사유 | [재검측표 2호](./examples/reinspection.json) |
| --- | --- | --- | --- | --- |
| 피복두께 | 40 mm 이상 | 37 mm | 기준 미달 (`mismatch`) | 42 mm |
| 철근 간격 | 200 mm 이하 | 미측정 | 실측값 누락 (`missing`) | 190 mm |

### 검측 체크리스트에는 무엇이 들어갈까요?

`result.drafts`에는 검측 체크리스트와 검측요청서 초안이 들어 있습니다. 아래는 [검측표 1호](./examples/inspection.json)의 체크리스트 초안을 한글 파일로 저장해 **검사항목과 검사기준** 부분을 렌더링한 그림입니다.

[![검측 체크리스트의 검사기준은 피복두께 40 mm 이상, 철근 간격 200 mm 이하이고 출처는 예제 시방 3쪽입니다. 합격과 불합격, 조치사항은 비어 있습니다.](./docs/assets/inspection-checklist.png)](./docs/assets/inspection-checklist.png)

체크리스트에는 **기준과 출처**가 들어갑니다. 피복두께 실측값 37 mm와 간격 누락은 위의 재확인 목록에서 확인합니다. 공사량, 시공자 점검일자, 점검직원은 원본을 보고 보완하세요. 검사결과와 조치사항은 담당자가 기록합니다.

[검측 체크리스트 한글 파일 보기](./examples/inspection-checklist.hwpx) · [내 검측표로 한글 파일 만들기](./docs/inspection-evidence.md#예제-실행)

### 조치 후 같은 보를 다시 검측하기

[재검측표 2호](./examples/reinspection.json)에서는 검측 번호, 위치, 항목과 기준을 유지하고 기록 번호와 실측값을 갱신했습니다. 대상이나 기준이 달라졌다면 원본부터 확인하세요.

다음 명령은 두 검측표를 대조합니다. Windows에서는 명령 프롬프트(cmd)에서 실행하세요.

```sh
node -e "console.log(JSON.stringify({initial:require('./examples/inspection.json'),current:require('./examples/reinspection.json')}))" | node build/cli.js call review_inspection_followup --inputJson -
```

이 예제의 결과에서 `result.pending`은 빈 목록이고 `result.readyForReview`는 `true`입니다. 두 항목 모두 수치 대조를 마치고 **담당자의 확인을 기다립니다**. 자동으로 합격 처리하거나 다음 작업을 승인하지 않습니다.

실제 응답의 `result.issues`에 다음 확인 질문이 남습니다.

> 피복두께 42mm 재측정 기록과 원본이 맞는지 확인해 주시겠어요?
>
> 철근 간격 190mm 재측정 기록과 원본이 맞는지 확인해 주시겠어요?

### 담당자와 기한을 지정해 이력 남기기

위 두 대조 명령은 기록을 저장하지 않습니다. 담당자와 기한을 지정하고 재측정 이력을 남기려면 [이 컴퓨터에서 재확인 관리하기](./docs/inspection-evidence.md#이-컴퓨터에서-담당자와-기한을-관리하는-방법)를 따르세요.

| 업무 | 어떤 기록을 남기나요? |
| --- | --- |
| 등록과 조회 | `open`으로 검측표 1호에 담당자와 기한, 사진 번호를 붙입니다. `list`로 현장별 미결 건을 조회합니다. |
| 재검측 | `reinspect`로 조치 내용과 재검측표 2호를 추가합니다. 원본과 새 기록을 함께 보관합니다. |
| 확인 | 담당자가 검토를 마친 뒤 `acknowledge`로 확인자와 확인 기록 번호를 남깁니다. |

사진은 번호만 기록하므로 원본 파일을 따로 보관하세요. 다른 시스템에서 받은 [부재별 검측 자료](./docs/inspection-evidence.md#선택-사항--외부-검측-자료-가져오기)도 선택해서 가져올 수 있습니다.

## AI 비서에 연결하기

브라우저에서 작성한 내용을 한 번만 전달하려면 **AI 비서에게 전달할 자료**를 펼쳐 **작성 완료**를 누르고 **클립보드 복사** 또는 **Markdown 다운로드**를 선택하세요. 입력값·양식·근거를 한데 모은 자료를 받을 수 있습니다. 외부에 전달하기 전에 현장 정보와 개인정보가 포함되어 있는지 확인하세요.

AI 비서가 직접 도구를 호출하도록 연결하려면 아래에서 사용하는 앱을 고르세요. 빌드한 폴더에서 다음 명령으로 실행 파일의 전체 경로를 확인합니다. Windows에서는 두 앱 모두 경로의 역슬래시를 `/`로 바꿔 적으세요.

```sh
node -p "require('node:path').resolve('build/cli.js')"
```

<details>
<summary><strong>Claude Desktop</strong></summary>

[설정 파일](./docs/SETUP_CLAUDE_DESKTOP.md)에 아래 서버를 추가합니다. `args`의 첫 번째 값을 앞에서 확인한 전체 경로로 바꾸고 앱을 완전히 종료한 뒤 다시 여세요.

```json
{
  "mcpServers": {
    "agent-quality-oss": {
      "command": "node",
      "args": ["/absolute/path/to/agent-quality-oss/build/cli.js", "serve"]
    }
  }
}
```

</details>

<details>
<summary><strong>Codex CLI</strong></summary>

`~/.codex/config.toml`에 다음 설정을 추가합니다. `args`의 첫 번째 값을 앞에서 확인한 전체 경로로 바꾸세요.

```toml
[mcp_servers.agent-quality-oss]
command = "node"
args = ["/absolute/path/to/agent-quality-oss/build/cli.js", "serve"]
```

</details>

연결한 뒤에는 다음처럼 요청해 보세요.

- “콘크리트 타설 전 검측 항목과 시험 빈도를 근거와 함께 정리해 줘.”
- “호칭 슬럼프 150 mm, 실측 205 mm야. 적용 기준과 대조하고 재시험 전에 확인할 사항을 알려 줘.”
- “철근 시험성적서와 납품서의 로트가 달라. 부적합 보고서를 작성하기 전에 어떤 자료가 필요해?”

## 결재 전 확인할 사항

1. **현장 기준을 대조하세요.** 계약서, 특기시방서, 승인 배합설계서가 정한 기준과 적용 판본을 확인합니다. 예제의 수치와 시험 빈도를 그대로 다른 현장에 쓰지 마세요.
2. **측정값과 근거를 구분하세요.** 시험종목과 빈도의 출처가 확인되어도 그 시험의 합격 기준은 따로 확인해야 합니다. 실측값 하나만으로 기준을 정할 수 없는 경우에는 호칭값 등 필요한 정보를 확인합니다.
3. **제출할 파일을 열어 보세요.** 검측 결과, 첨부 자료, 발주처 양식과 서명란을 점검합니다. 최종 판정과 승인, 서명, 제출은 담당자가 직접 합니다.

### 근거 등급

도구 응답의 `basis`에서 `sourceStatus`를 확인할 수 있습니다.

| 등급 | 확인할 내용 |
| --- | --- |
| `verified` | 수록한 원문과 대조했습니다. 적용 시점과 해당 현장의 조건을 확인하세요. |
| `indirect_source` | 간접 인용입니다. 인용하기 전에 원문과 발행기관을 확인하세요. |
| `skeleton` | 출처나 기준값이 확정되지 않았습니다. 판정 근거로 인용하지 마세요. |
| `unknown` | 현장 검측표 등 제공받은 자료의 원본을 확인해야 합니다. |

<details>
<summary><strong>수록한 자료와 수치 판정 범위</strong></summary>

- **법령과 고시** · <!-- stat:laws -->건설기술 진흥법 · 건설기술 진흥법 시행령 · 건설기술 진흥법 시행규칙 · 건설공사 사업관리방식 검토기준 및 업무수행지침 · 건설공사 품질관리 업무지침 — 다섯 법령·고시의 **조문 566개 · 별표 37개 · 별지 서식 134개**<!-- /stat:laws -->. 수록한 판본의 공포번호와 시행일을 확인하세요.
- **품질시험기준** · 건설공사 품질관리 업무지침 별표 2의 <!-- stat:test-rows -->시험종목 **1,959행**(자재·공종 244종)<!-- /stat:test-rows -->에서 시험종목·방법·빈도를 찾습니다.
- **수치 판정** · 시험 33종 중 슬럼프·공기량·염화물·압축강도·단위수량·타설 온도·거푸집 해체강도·흙쌓기 다짐도에 내장 기준을 적용할 수 있습니다. 철근 기계적 성질 등 14종은 [현장 시방서와 성적서의 개별 수치](./docs/quality-workflow.md)를 대조합니다. 나머지 11종은 담당자가 기준을 확인하고 판단합니다.
- **원문과 서식** · KCS/KDS와 KS의 본문은 패키지에 싣지 않습니다. 발주처별 서식과 전자결재, 문서번호 관리, 서명·제출 이력은 현장의 문서 관리 절차를 따르세요.

</details>

## 개발과 기여

[![소스 버전](https://img.shields.io/badge/release-v1.0.0-blue.svg)](./CHANGELOG.md)
[![도구 목록](https://img.shields.io/badge/MCP%20tools-64-orange.svg)](./docs/IDENTITY.md)

[도구 목록](./docs/IDENTITY.md) · [기술 구조](./docs/ARCHITECTURE.md) · [품질 데이터 작성법](./docs/ONTOLOGY.md) · [설계 결정](./decisions) · [로드맵](./ROADMAP.md) · [변경 기록](./CHANGELOG.md)

<details>
<summary><strong>문서 작성 도구와 연동 방법</strong></summary>

1. `resolve_worktype`과 `get_work_quality_profile`로 공종에 맞는 시험과 검측 항목을 찾습니다. `compile_document_references`로 문서에 쓸 근거를 모읍니다.
2. `render_quality_form`으로 양식을 열거나 `review_inspection_evidence`에 현장 검측표를 전달합니다. AI 비서에 줄 작성 자료가 필요할 때는 `compose_writing_context`를 사용합니다.
3. `generate_quality_document`로 입력값을 옮긴 문서 본문을 만듭니다. `review_quality_document`로 누락·날짜·인용 조문을 점검하고 `export_quality_document`로 정본(`.dclx`)에서 한글 파일을 만듭니다.

공종 <!-- stat:work-types -->19종<!-- /stat:work-types -->과 관련된 자재·시험·판정기준·검측·시정조치·증빙을 연결합니다. <!-- stat:graph -->그래프 노드 **415개** · 관계 **1015개**<!-- /stat:graph -->. [안전관리 도구](https://github.com/ratelworks/agent-safety-oss)와 함께 쓸 때는 [공공 공종 코드 대응표](./src/ontology/standard-bridge.json)로 같은 공종을 찾습니다.

```sh
node build/cli.js doctor
node build/cli.js tools
node build/cli.js call get_work_quality_profile --workType 콘크리트
```

`node build/cli.js serve`는 표준 입출력으로 MCP 서버를 실행합니다. `node build/cli.js serve --http`는 기본적으로 이 컴퓨터에서만 접속할 수 있습니다. 다른 컴퓨터에 열려면 `HOST`, 접근 토큰(`AGENT_QUALITY_HTTP_TOKEN`), 허용할 브라우저 출처(`AGENT_QUALITY_HTTP_ORIGINS`)를 설정하세요. 사용량 제한과 감사 로그는 별도로 마련해야 합니다.

</details>

<details>
<summary><strong>검증 방법과 결과</strong></summary>

```sh
npm run build
npm run typecheck
npm test
npm run validate:shapes
npm run docs:check
npm run check:oss-hygiene
```

- 데이터 관계 검사 · <!-- stat:integrity -->통과 (노드 415 · 관계 1015 · orphan 0)<!-- /stat:integrity -->
- 원문 대조를 마친 노드 · <!-- stat:verified -->174/415 노드 (42%)<!-- /stat:verified -->
- smoke 회귀 · <!-- stat:smoke -->94/94 통과<!-- /stat:smoke -->

시험용 문장은 실제 현장에서 수집하지 않았습니다. 다음 결과는 당시 평가용 사례에서 측정했습니다.

- **수치 판정**(2026-11-17) · AI가 쓴 문장 2,430건 중 2,309건은 정답을 냈고, 판정할 수 있던 121건은 되물었습니다. 이 문장과 측정값 외의 숫자를 섞은 변형 14,580건에서 잘못된 합격·불합격 판정은 각각 0건입니다. 수정 전 최근 열 묶음의 오판은 묶음마다 0~3건이었습니다. [첫 실행 결과](./evaluation/field-judgment/history.json)는 따로 보관합니다.
- **현장 질문**(2026-11-16) · 한 사람이 작성한 질문에서 정답을 모두 찾은 건수는 개발용 31/32건, 별도 평가용 21/22건, 도구를 고정한 뒤 추가한 질문 15/20건입니다.

</details>

잘못된 근거나 빠진 항목을 발견하면 **문서명, 재현할 수 있는 가상 입력값, 기대한 결과와 근거**를 [이슈](https://github.com/ratelworks/agent-quality-oss/issues)에 남겨 주세요. 현장 원본과 개인정보는 제외하세요. [기여 방법](./CONTRIBUTING.md)과 [보안 문제 신고 방법](./SECURITY.md)도 확인할 수 있습니다.

황룡건설(주)이 현장 사례를 제공하고 업무 흐름을 검증합니다. 주식회사 라텔웍스가 도구를 설계·개발하고 오픈소스를 유지합니다.

코드와 온톨로지 구조는 [MIT 라이선스](./LICENSE)로 배포합니다. 법령·고시와 표준 자료의 출처 및 이용 조건은 [NOTICE](./NOTICE.md)와 각 기관의 공시 원문에서 확인하세요.
