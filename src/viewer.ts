// ─────────────────────────────────────────────────────────────────────────────
// viewer.ts — 브라우저 입력 폼 (CLI·AI 비서 불필요).
//
// `npx agent-quality-oss viewer` 한 줄로 뜨는 로컬 웹 폼. 품질 문서를 골라 선택하면
// 입력하는 동안 인쇄본을 확인하고 한글·DocLang 파일을 받거나 "작성 컨텍스트"를
// 생성해 AI 비서에게 그대로 넘길 수 있다. (결재는 품질관리자·감리원)
//
// 의존성 0 — node:http + 인라인 HTML. 그래프를 1회 로드해 in-process 로 도구를 호출한다.
// 폼은 render_quality_form 이 주는 A2UI 1.0 메시지를 화면 스크립트가 그린다.
// 작성 컨텍스트는 compose_writing_context 가 만든다.
// ─────────────────────────────────────────────────────────────────────────────

import { HTML } from "./viewer/page.js";
import { printSheet } from "./viewer/sheet.js";
import { SAMPLES } from "./viewer/samples.js";
import { DCLX_MIME_TYPE, packDclx } from "./lib/dclx.js";
import { documentTitle } from "./lib/document-body.js";
import { officialFormMap } from "./lib/official-form-map.js";
import { getDraftsDir } from "./config/paths.js";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { spawn } from "node:child_process";
import {
  readFileSync,
  writeFileSync,
  renameSync,
  rmSync,
  existsSync,
  mkdirSync,
} from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { SERVER_NAME, VERSION, PROVIDED_BY, DEVELOPED_BY } from "./version.js";
import { loadOntologySync } from "./ontology/loader.js";
import { OntologyGraph } from "./ontology/graph.js";
import { validateOntology } from "./ontology/validator.js";
import { callTool } from "./tool-registry.js";
import { listSchemaIds, getSchema } from "./schemas/loader.js";
import {
  BodyTooLargeError,
  LOOPBACK_ADDRESS,
  readBodyText,
  requestRejection,
} from "./lib/request-guard.js";

// 파일 최상단 상수
const DEFAULT_PORT = 5273; // safety viewer(5174)와 구분
/** 임시 저장 파일·폴더는 소유자만 읽고 쓴다 (입력한 현장 정보가 들어 있다) */
const DRAFT_DIR_MODE = 0o700;
const DRAFT_FILE_MODE = 0o600;

// ───── draft 로컬 저장 (viewer 전용) ─────
function safeId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_]/g, "_");
}
// 저장 위치는 부를 때마다 읽는다 — QUALITY_LOCAL_DIR 로 바꾼 폴더를 한글 파일 저장과 똑같이 따른다
function saveDraft(docId: string, formValues: Record<string, unknown>): string {
  const dir = getDraftsDir();
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true, mode: DRAFT_DIR_MODE });
  const file = path.join(dir, `${safeId(docId)}.json`);
  const revision = randomUUID();
  const temporary = file + "." + revision;
  try {
    const data = { docId, formValues, savedAt: new Date().toISOString(), revision };
    writeFileSync(temporary, JSON.stringify(data, null, 2), { mode: DRAFT_FILE_MODE, flag: "wx" });
    renameSync(temporary, file);
    return revision;
  } finally {
    rmSync(temporary, { force: true });
  }
}
function loadDraft(docId: string): { revision?: string; savedAt: string; formValues: unknown } | null {
  const file = path.join(getDraftsDir(), `${safeId(docId)}.json`);
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
}

// ───── 그래프 로드 + 검증 ─────
function loadGraph(): OntologyGraph {
  const data = loadOntologySync();
  const graph = new OntologyGraph(data);
  const report = validateOntology(graph);
  if (!report.ok) {
    throw new Error("온톨로지 검증 실패 — viewer 를 기동할 수 없습니다.");
  }
  return graph;
}

// ───── HTTP 헬퍼 ─────
function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}
/** 본문(JSON)을 상한까지만 읽는다. JSON 이 아니면 빈 객체로 본다. */
async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const raw = await readBodyText(req);
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

// ───── 요청 핸들러 ─────
async function handle(
  req: IncomingMessage,
  res: ServerResponse,
  graph: OntologyGraph,
): Promise<void> {
  const host = req.headers.host ?? "localhost";
  const url = new URL(req.url ?? "/", `http://${host}`);
  const pathname = url.pathname.replace(/\/+$/, "") || "/";
  const method = (req.method ?? "GET").toUpperCase();

  // 이 컴퓨터의 주소로 온 같은 출처 요청만 받는다 — 다른 웹 페이지가 저장·조회를 시키지 못하게
  const rejection = requestRejection(req.headers, req.socket.localPort ?? 0);
  if (rejection) {
    sendJson(res, 403, { error: rejection });
    return;
  }

  try {
    // 브라우저가 자동으로 찾는 아이콘 — 없다는 오류를 콘솔에 남기지 않게 빈 응답을 준다
    if (pathname === "/favicon.ico") {
      res.statusCode = 204;
      res.end();
      return;
    }
    if (pathname === "/" && method === "GET") {
      res.statusCode = 200;
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.end(HTML);
      return;
    }

    if (pathname === "/api/list-docs" && method === "GET") {
      const docs = listSchemaIds().map((id) => {
        const s = getSchema(id);
        return { id, title: s?.title ?? id, reference: s?.reference ?? null };
      });
      sendJson(res, 200, { docs });
      return;
    }

    if (pathname === "/api/form" && method === "POST") {
      const body = await readBody(req);
      const docId = String(body["docId"] ?? "");
      const result = await callTool("render_quality_form", { docId }, { graph });
      const schema = getSchema(docId);
      sendJson(res, 200, {
        ...result, displayTitle: schema ? documentTitle(schema) : docId,
        sample: SAMPLES[docId], official: Boolean(officialFormMap(docId)),
      });
      return;
    }

    // 입력할 때마다 본문만 갱신하고, 전체 검토는 사용자가 요청했을 때 실행한다.
    if (pathname === "/api/sheet" && method === "POST") {
      const body = await readBody(req);
      const schema = getSchema(String(body["docId"] ?? ""));
      if (!schema) {
        sendJson(res, 400, { error: "문서 양식을 찾을 수 없습니다." });
        return;
      }
      sendJson(res, 200, printSheet(schema, body["formValues"] ?? {}));
      return;
    }

    if (pathname === "/api/compose" && method === "POST") {
      const body = await readBody(req);
      const docId = String(body["docId"] ?? "");
      const formValues = (body["formValues"] as Record<string, unknown>) ?? {};
      const result = await callTool(
        "compose_writing_context",
        { docId, formValues },
        { graph },
      );
      sendJson(res, 200, result);
      return;
    }

    // 문서 본문 — 입력값을 양식 구조대로 옮긴 본문과 자동 검토 결과
    if (pathname === "/api/preview" && method === "POST") {
      const body = await readBody(req);
      const docId = String(body["docId"] ?? "");
      const formValues = (body["formValues"] as Record<string, unknown>) ?? {};
      const generated = await callTool("generate_quality_document", { docId, formValues, format: "md" }, { graph });
      const markdown = String((generated.result as { markdown?: string }).markdown ?? "");
      // 입력값의 형식 문제(숫자·선택지·날짜)와 본문의 인용 조문·날짜를 함께 본다
      const review = await callTool("review_quality_document", { docId, formValues, markdown }, { graph });
      sendJson(res, 200, { document: generated.result, review: review.result });
      return;
    }

    // 한글·DocLang 파일 — 브라우저가 내려받도록 내용을 돌려준다(이 컴퓨터에 따로 저장하지 않는다).
    // 정본(DocLang)에서 만든다 — 법정 서식 원본이 있는 문서는 그 서식의 칸에 값을 채운 파일이 된다
    if ((pathname === "/api/export-hwpx" || pathname === "/api/export-dclx") && method === "POST") {
      const body = await readBody(req);
      const docId = String(body["docId"] ?? "");
      const formValues = (body["formValues"] as Record<string, unknown>) ?? {};
      const generated = await callTool("generate_quality_document", { docId, formValues, format: "doclang" }, { graph });
      const { doclang, problems, missingRequired } = generated.result as {
        doclang: string; problems: string[]; missingRequired: string[];
      };
      // XML은 검토용으로 잘못된 값도 담는다. 파일로 묶을 때는 생성 도구와 같은 기준으로 막는다.
      if (problems.length) {
        sendJson(res, 422, { error: problems.join("\n"), problems });
        return;
      }
      if (pathname === "/api/export-dclx") {
        sendJson(res, 200, {
          file: { fileName: docId + ".dclx", mimeType: DCLX_MIME_TYPE, contentBase64: packDclx(doclang).toString("base64") },
          missingRequired,
        });
        return;
      }
      const exported = await callTool("export_quality_document", { docId, doclang, returnContent: true }, { graph });
      sendJson(res, 200, { file: exported.result, missingRequired });
      return;
    }

    if (pathname === "/api/draft/save" && method === "POST") {
      const body = await readBody(req);
      const docId = String(body["docId"] ?? "");
      const formValues = (body["formValues"] as Record<string, unknown>) ?? {};
      if (!getSchema(docId)) {
        sendJson(res, 400, { error: "문서 양식을 찾을 수 없습니다." });
        return;
      }
      // 같은 서버의 다른 탭에서 저장한 초안을 덮어쓰지 않는다. 이전 판 초안은 저장 시각으로 구분한다.
      if ("revision" in body) {
        const previous = loadDraft(docId);
        if (body["revision"] !== (previous?.revision ?? previous?.savedAt ?? null)) {
          sendJson(res, 409, { error: "다른 창에서 저장한 문서가 있습니다. 현재 내용을 파일로 받은 뒤 새로고침하세요." });
          return;
        }
      }
      sendJson(res, 200, { ok: true, revision: saveDraft(docId, formValues) });
      return;
    }

    if (pathname === "/api/draft/load" && method === "GET") {
      const docId = url.searchParams.get("docId") ?? "";
      res.setHeader("Cache-Control", "no-store");
      sendJson(res, 200, { draft: docId && getSchema(docId) ? loadDraft(docId) : null });
      return;
    }

    sendJson(res, 404, { error: `not found: ${method} ${pathname}` });
  } catch (err: unknown) {
    if (err instanceof BodyTooLargeError) {
      sendJson(res, 413, { error: err.message });
      return;
    }
    const msg = err instanceof Error ? err.message : String(err);
    sendJson(res, 500, { error: msg });
  }
}

// ───── 브라우저 자동 오픈 (크로스플랫폼) ─────
function openBrowser(targetUrl: string): void {
  const platform = process.platform;
  const cmd = platform === "darwin" ? "open" : platform === "win32" ? "cmd" : "xdg-open";
  const args = platform === "win32" ? ["/c", "start", "", targetUrl] : [targetUrl];
  try {
    const child = spawn(cmd, args, { stdio: "ignore", detached: true });
    child.on("error", () => {
      process.stderr.write(`브라우저에서 ${targetUrl} 주소를 열어 주세요.\n`);
    });
    child.unref();
  } catch {
    /* 자동 오픈 실패는 무시 — 사용자가 직접 주소 입력 */
  }
}

// ───── 진입점 ─────
export async function startViewer(opts: { port?: number } = {}): Promise<void> {
  const graph = loadGraph();
  const port = opts.port ?? Number(process.env["PORT"] ?? DEFAULT_PORT);
  const server = createServer((req, res) => {
    void handle(req, res, graph);
  });
  // 실행한 컴퓨터에서만 열린다 — 같은 네트워크의 다른 기기에서는 접속할 수 없다
  server.listen(port, LOOPBACK_ADDRESS, () => {
    const targetUrl = `http://localhost:${port}`;
    process.stdout.write(
      `[${SERVER_NAME} v${VERSION}] 입력 폼 ${targetUrl}\n` +
        `  제공: ${PROVIDED_BY} · 개발: ${DEVELOPED_BY}\n` +
        `  (자동으로 안 열리면 위 주소를 브라우저에 직접 입력)\n`,
    );
    if (!process.env["QUALITY_VIEWER_NO_OPEN"]) openBrowser(targetUrl);
  });
}
