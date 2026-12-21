# 품질관리 예제

가상 현장 1층 A구획의 보 B-01을 검측하는 예제입니다. 한글 파일은 설치 전에 내려받아 열어 볼 수 있습니다.

| 작성 방법 | 한글 파일 | 확인할 부분 |
| --- | --- | --- |
| [브라우저에 요청 내용 입력](../README.md#첫-문서로-검측요청서-작성하기) | [검측요청서](inspection-request.hwpx) | 검측 요구일시와 붙임 목록, 비워 둔 검측결과 |
| [검측표 1호의 기준과 출처 사용](../README.md#검측-체크리스트에는-무엇이-들어갈까요) | [검측 체크리스트](inspection-checklist.hwpx) | 검사기준 표의 피복두께와 철근 간격, 비워 둔 합격·불합격 칸 |

두 파일은 각각 다른 방식으로 만든 초안입니다. 현장에 제출할 때는 원자료를 대조해 필요한 항목을 보완하세요.

명령을 직접 실행하려면 저장소의 최상위 폴더에서 먼저 빌드하세요.

```bash
npm ci
npm run build
```

## 현장 검측 예제

[`inspection.json`](inspection.json)에 현장 기준과 실측값을 직접 적고 [`reinspection.json`](reinspection.json)으로 재측정 결과를 대조합니다. 별도 계정이나 프로그램이 필요하지 않습니다. [실행 방법](../docs/inspection-evidence.md)

## 선택 사항 — 외부 자료

[`inspection-evidence.json`](inspection-evidence.json)은 가상 부재의 피복두께와 철근 간격을 대조한 결과입니다. [현장 검측표 작성과 재확인](../docs/inspection-evidence.md)의 명령으로 서류 초안과 재확인 항목을 확인합니다.

## CLI 스크립트

| 스크립트 | 설명 |
|---|---|
| `mcp-list-tools.sh` | 등록된 MCP 도구 64개 목록 |
| `work-profile.sh [공종]` | 공종 하나의 자재·시험·검측·리스크 프로파일 (기본: 콘크리트 타설) |

```bash
./examples/mcp-list-tools.sh
./examples/work-profile.sh 철근
```

## Claude Desktop 연결

`claude-desktop-config.json` 의 절대 경로를 본인 환경(`pwd` 결과)에 맞게 수정한 뒤 Claude Desktop 설정 파일에 넣으세요. 자세한 안내: [../docs/SETUP_CLAUDE_DESKTOP.md](../docs/SETUP_CLAUDE_DESKTOP.md).

## 브라우저에서 직접 작성하기

```bash
node build/cli.js viewer
# → http://localhost:5273
```

터미널에서 위 명령을 실행한 뒤 브라우저의 **작성 예시**에서 가상 현장의 검측요청서를 열어 보세요. **내 문서**에 입력하면 **인쇄 미리보기**에 반영됩니다. **검토**로 빠진 항목을 확인하고 **한글 저장**으로 파일을 받습니다. AI 비서 연결은 선택 사항입니다.
