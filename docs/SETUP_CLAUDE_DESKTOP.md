# Claude Desktop 설정

`agent-quality-oss` 를 Claude Desktop 에 MCP 서버로 연결하는 방법입니다.

## 준비물

- Claude Desktop
- Node.js 22.12 이상 ([nodejs.org](https://nodejs.org))
- [Git](https://git-scm.com/)과 처음 소스 및 패키지를 내려받을 인터넷 연결

설치 후 품질관리 도구 64개는 별도 API 키 없이 이 컴퓨터에서 실행됩니다. AI 앱을 통한 대화에는 해당 앱의 계정과 인터넷 연결이 필요할 수 있습니다.

## 1. 소스 빌드

> npm 에 게시된 판은 이 단계 없이 `npx -y agent-quality-oss serve` 로 바로 쓸 수 있습니다(게시된 버전은 `npm view agent-quality-oss version` 으로 확인). 아래는 현재 소스 기준입니다. 게시된 판과 도구 구성이 다를 수 있습니다.

```bash
git clone https://github.com/ratelworks/agent-quality-oss.git
cd agent-quality-oss
npm ci
npm run build
node -p "require('node:path').resolve('build/cli.js')"
```

## 2. 설정 파일 위치

| OS | 경로 |
|---|---|
| macOS | `~/Library/Application Support/Claude/claude_desktop_config.json` |
| Windows | `%APPDATA%\Claude\claude_desktop_config.json` |

파일이 없으면 새로 만듭니다.

## 3. 설정 추가

위 명령이 출력한 경로로 `args`의 첫 번째 값 전체를 바꿉니다. Windows에서는 경로의 역슬래시를 `/`로 바꿔 적습니다.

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

> 소스를 받지 않고 쓰려면 `"command": "npx"`, `"args": ["-y", "agent-quality-oss", "serve"]` 로 적습니다 — 절대 경로가 필요 없습니다.

## 4. 재시작·확인

Claude Desktop 을 **완전 종료 후 재시작**합니다. 도구 목록에 `agent-quality-oss` 가 보이면 성공입니다.

다음처럼 한국어로 요청해 보세요.

```text
콘크리트 타설 공종의 검측·시험 항목과 판정 기준을 ITP 형식으로 정리해줘.
```

## 브라우저 입력 폼만 쓰고 싶다면

1단계의 소스 빌드를 마쳤다면 앱 설정 없이 같은 폴더에서 다음 명령을 실행하세요.

```bash
node build/cli.js viewer
# → http://localhost:5273
```

자세한 내용은 [README 의 브라우저 입력 폼](../README.md#브라우저에서-시작하기) 참조.

## 문제 해결

| 증상 | 확인 |
|---|---|
| 도구가 안 보임 | Claude Desktop 완전 종료 후 재시작했는지 / 설정 JSON 문법(쉼표·따옴표) |
| `Cannot find module` | `npm run build` 를 했는지 / `build/cli.js` 절대 경로가 정확한지 |
| `node: command not found` | Node.js 22.12 이상 설치 확인 (`node -v`) · 설치 상태 점검은 `node build/cli.js doctor` |
