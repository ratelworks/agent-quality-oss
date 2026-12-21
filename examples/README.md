# Examples

`agent-quality-oss` 사용 예시 모음입니다. 먼저 빌드하세요.

```bash
npm install && npm run build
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

## 브라우저 입력 폼 (CLI·AI 비서 불필요)

```bash
node build/cli.js viewer
# → http://localhost:5273
```

문서 양식을 선택하면 적용 근거·보존기간이 자동 표시되고, 입력값을 LLM 작성 컨텍스트로 묶어 줍니다.
