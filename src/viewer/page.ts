import { PROVIDED_BY, DEVELOPED_BY } from "../version.js";
import { PAGE_SCRIPT } from "./client.js";

// 안전관리 작성 화면과 같은 분할 비율·조작부·인쇄 규격을 사용한다. 외부 자산은 불러오지 않는다.
const PAGE_STYLE = String.raw`
:root{
  --bg:#F5F5F5;--card:#FFFFFF;--ink:#212121;--sub:#616161;--line:#E0E0E0;--edge:#757575;
  --strong:#0A0A0A;--strong-hover:#424242;--on-strong:#FFFFFF;
  --bad:#B91C1C;--warn:#B45309;--good:#15803D;
  --s1:4px;--s2:8px;--s3:12px;--s4:16px;--s6:24px;--s8:32px;
  --r1:4px;--r2:8px;--hit:48px;
}
*{box-sizing:border-box}
[hidden]{display:none!important}
body,h1,h2,h3,p,figure,dl,dd,fieldset,ul{margin:0}
ul{padding:0;list-style:none}
body{font:1rem/1.5 "Pretendard","Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif;color:var(--ink);background:var(--bg);word-break:keep-all;overflow-wrap:anywhere}
button,input,textarea,select{font:inherit;color:inherit}
button{cursor:pointer;font-weight:700}
a{color:var(--ink)}
:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
.top{background:var(--card);border-bottom:1px solid var(--line)}
.top>div,.split{width:min(100%,84rem);margin-inline:auto;padding-inline:var(--s6)}
.top>div,.actions,.titlebar,.switch,.line{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:var(--s2)}
.top>div{padding-block:var(--s3)}
.brand{font-size:1.375rem;letter-spacing:-.04em;font-weight:900}
.hint,.top span,.titlebar span{color:var(--sub)}
.top a,.jump{display:inline-flex;align-items:center;min-height:var(--hit);font-weight:700}
.top nav{display:flex;align-items:center;flex-wrap:wrap;gap:var(--s2) var(--s4)}
.split{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,8fr);align-items:start;gap:var(--s6);padding-block:var(--s6)}
#docSelect{width:10rem;font-weight:700;cursor:pointer}
summary{cursor:pointer;font-weight:700;min-height:var(--hit);display:list-item;align-content:center}
details p,details li{margin-block:var(--s2)}
pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}
#message{white-space:pre-line;color:var(--sub);max-height:8rem;overflow:auto}
#message.error,#saved.error{color:var(--bad)}
#saved{flex:1;min-width:8rem}
#saved.error,.notice{white-space:pre-line}
.row-tools{display:flex;align-items:center;justify-content:space-between;gap:var(--s2);grid-column:1/-1}
.fields>.hint{margin-top:calc(-1 * var(--s2))}
.fields .group{margin-top:0}
.editor,aside{min-width:0}
.editor{container-type:inline-size;background:var(--card);border:1px solid var(--line);border-radius:var(--r2)}
.editor h1{font-size:1.5rem;letter-spacing:-.04em}
.lead,.section{padding:var(--s6)}
.section{border-top:1px solid var(--line)}
.section h2,.titlebar h2{font-size:1.125rem}
.lead p,.section>.hint{margin-top:var(--s2)}
.fields,.group{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--s4);margin-top:var(--s4)}
.wide,.group{grid-column:1/-1}
.group{padding:var(--s4);border:1px solid var(--line);border-radius:var(--r1);min-width:0}
.group h3{font-size:1rem}
.field{display:flex;flex-direction:column;gap:var(--s2);min-width:0}
label{font-weight:650}
.need{color:var(--bad);font-weight:700}
input,textarea,select{scroll-margin-top:6rem;border:1px solid var(--edge);background:var(--card);padding:var(--s3);border-radius:var(--r1);width:100%;min-height:var(--hit);min-width:0}
textarea{resize:vertical;line-height:1.55}
button,.jump{background:var(--card);border:1px solid var(--edge);border-radius:var(--r1);min-height:var(--hit);min-width:var(--hit);padding:var(--s2) var(--s4);text-decoration:none}
button:hover:not(:disabled){background:var(--bg)}
button:disabled{cursor:default;border-style:dashed;color:var(--sub)}
.filled{background:var(--strong);color:var(--on-strong);border-color:var(--strong)}
.filled:hover:not(:disabled){background:var(--strong-hover)}
.switch{justify-content:flex-start;margin-top:var(--s4)}
.switch button{flex:1}
.choices{margin:0}
.choices button{flex:1 1 auto}
.field h3{font-size:1rem}
.switch button[aria-pressed=true]{background:var(--bg);border:2px solid var(--ink);text-decoration:underline;text-underline-offset:.24em}
.line{margin-top:var(--s4)}
.line>span{color:var(--sub)}
.titlebar{margin-bottom:var(--s3)}
.actions{background:var(--bg);justify-content:flex-end;padding-block:var(--s4)}
.sheet{border:1px solid var(--line);background:var(--card);padding:5%;container-type:inline-size}
aside{position:sticky;top:var(--s4)}
.scroll{max-height:max(15rem,calc(100dvh - 15rem));overflow:auto}
aside:has(#message:not(:empty)) .scroll{max-height:max(15rem,calc(100dvh - 23rem))}
.notice{margin-top:var(--s4);padding:var(--s3) var(--s4);border:1px solid var(--warn);border-left-width:4px;border-radius:var(--r1)}
.notice li+li{margin-top:var(--s2)}
.review{margin-top:var(--s4)}
.review li{margin-top:var(--s2);padding:var(--s2) var(--s3);border-left:4px solid var(--edge);background:var(--bg)}
.review li.error{border-left-color:var(--bad)}
.review li.warning{border-left-color:var(--warn)}
.review .tag{font-weight:700;margin-right:var(--s2)}
.foot{text-align:center;padding:var(--s6) var(--s4);color:var(--sub)}
.mobile-only{display:none!important}
@container(max-width:26rem){.group,.fields{grid-template-columns:1fr}}
@media(max-width:74rem){.split{grid-template-columns:minmax(0,2fr) minmax(0,3fr)}.group,.fields{grid-template-columns:1fr}}
@media(max-width:63.99rem){
  .split{display:block;max-width:48rem;padding:var(--s4)}
  .top>div{padding-inline:var(--s4)}
  aside{position:static}.scroll,aside:has(#message:not(:empty)) .scroll{max-height:none;overflow:visible}.mobile-only{display:inline-flex!important;justify-content:center;align-items:center}
  .top{position:sticky;top:0;z-index:2}.top span,.top .brand{display:none}.top nav{width:100%;justify-content:space-between;gap:var(--s2)}
  #docSelect{margin-left:auto;width:9rem;padding-inline:var(--s1)}
  .top .jump{padding-inline:var(--s2)}
  html{scroll-padding-top:6rem}
  .editor{margin-bottom:var(--s6)}.sheet{padding:var(--s4)}
  .actions{justify-content:stretch}.actions button{flex:auto}
  .lead,.section{padding:var(--s4)}
}
@media(max-width:23rem){.top #docSelect{width:7rem}.switch button,.top .jump{padding-inline:var(--s1)}}
/* A4 품질 문서 */
.paper{--p-ink:#122e41;--p-sea:#00695f;--p-sub:#405667;--p-faint:#eaf3f1;--p-grid:#a1b0b5;--p-line:#637984;color:var(--p-ink);font-size:1rem;line-height:1.46;letter-spacing:-.025em;background:#fff;font-variant-numeric:tabular-nums;print-color-adjust:exact;-webkit-print-color-adjust:exact}
.mast{display:flex;justify-content:space-between;gap:1em;align-items:flex-end;border-bottom:.22em solid var(--p-ink);padding-bottom:1em}
.kicker{font-weight:800;color:var(--p-sea);letter-spacing:.03em}
.doc-title{font-size:2.28em;font-weight:900;letter-spacing:-.055em;line-height:1.22;margin-top:.18em}
.serial{display:grid;text-align:right;justify-items:end;gap:.45em;max-width:50%;color:var(--p-sub)}
.stamp{color:var(--p-sea);font-weight:750;border:1px solid var(--p-sea);padding:.17em .64em}
.serial strong{color:var(--p-ink);margin-left:.6em}
.serial strong:empty{display:inline-block;min-width:8em;border-bottom:1px solid var(--p-line);vertical-align:bottom}
.meta{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));margin:0}
.meta div{display:grid;grid-template-columns:6.25em minmax(0,1fr);align-items:baseline;padding:.65em .5em .65em 0;border-bottom:1px solid var(--p-grid);gap:.4em}
.meta div.wide{grid-template-columns:minmax(6.25em,30%) minmax(0,1fr)}
.meta div:last-child:nth-child(odd){grid-column:1/-1}
.meta dt{color:var(--p-sub);font-weight:650}
.meta dd{font-weight:700}
.paper [data-out],.paper td,.paper dd{overflow-wrap:anywhere;white-space:pre-wrap;min-width:0}
.paper p{white-space:pre-wrap;margin:1em 0}
.paper .record h4{color:var(--p-sea)}
.paper h4{margin:1em 0 .4em;break-after:avoid}
.paper [data-out]:empty{min-height:1.46em}
.task{display:grid;grid-template-columns:6.65em 1fr;align-items:baseline;border-bottom:1.5px solid var(--p-line);padding-block:.85em}
.task b{color:var(--p-sea)}.task strong{font-size:1.19em;letter-spacing:-.035em}
.paper h3{font-weight:850;font-size:1.18em;letter-spacing:-.035em;line-height:1.3;margin:1.23em 0 .5em;break-after:avoid}
.paper table{border-collapse:collapse;table-layout:fixed;width:100%;font:inherit;border-top:1.6px solid var(--p-ink);border-bottom:1.2px solid var(--p-line)}
.paper th,.paper td{padding:.52em .62em;vertical-align:middle;text-align:left;border:1px solid var(--p-grid)}
.paper th{background:var(--p-faint);color:var(--p-ink);font-weight:750}
.paper tr>*:first-child{border-left:none}.paper tr>*:last-child{border-right:none}
.paper tr,.note,.mast,.meta div,.task{break-inside:avoid}
.paper thead{display:table-header-group}
.paper td{height:3.2em}
.note{display:grid;grid-template-columns:7em 1fr;align-items:baseline;gap:.5em;border-bottom:1px solid var(--p-grid);padding:.72em 0;min-height:3.2em}
.note b{color:var(--p-sea)}
@media screen{
  @container(max-width:38rem){
    .mast{display:block}.serial{display:flex;flex-wrap:wrap;max-width:none;align-items:center;text-align:left;margin-top:.75em}
    .meta{grid-template-columns:1fr}.meta div,.meta div.wide{grid-template-columns:minmax(5.25em,30%) minmax(0,1fr)}.doc-title{font-size:1.7em}
    .task,.note{grid-template-columns:1fr;gap:.45em}
    .paper table,.paper tbody{display:block}
    .paper thead{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
    .paper tr{display:grid;grid-template-columns:1fr;border-top:1px solid var(--p-line);padding:.4em 0}
    .paper td{display:grid;grid-template-columns:minmax(5.2em,30%) 1fr;gap:.6em;height:auto;min-height:2.5em;text-align:left!important;border:0!important;padding:.4em 0}
    .paper td::before{content:attr(data-label);color:var(--p-sub);font-weight:650}
  }
}
@page{size:A4 portrait;margin:12mm 14mm}
@media print{
  html,body,main,aside,.sheet,.scroll{display:block!important;position:static!important;border:0!important;padding:0!important;margin:0!important;width:100%!important;max-width:none!important;max-height:none!important;overflow:visible!important;container-type:normal!important;background:#fff!important}
  .top,.editor,.titlebar,.actions,.foot,.mobile-only,#message{display:none!important}
  .paper .record{break-inside:avoid}
  #sheet[aria-busy=true]>*{display:none}
  #sheet[aria-busy=true]::before{content:"미리보기가 갱신된 뒤 인쇄해 주세요."}
  .paper table{font-size:10pt}
  .paper td,.paper th{padding:.45em}
  .paper{font-size:10.5pt;line-height:1.42}
  .paper h3{margin-top:1.4em}
}
`;

export const HTML = `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>건설현장 품질관리 · 문서 작성</title>
<style>${PAGE_STYLE}</style>
</head>
<body>
<header class="top"><div>
  <strong class="brand" id="brand">품질 문서</strong>
  <span>건설현장 품질관리 · 문서 작성과 검토</span>
  <nav aria-label="다른 화면">
    <a class="jump mobile-only" href="#preview">양식 보기</a>
    <select id="docSelect" aria-label="다른 문서 작성" disabled><option value="" disabled selected>다른 문서 작성</option></select>
  </nav>
</div></header>
<main class="split">
  <section class="editor" id="edit" aria-label="품질 문서 입력">
    <div class="lead">
      <h1 id="heading">품질 문서 작성</h1>
      <p class="hint">입력한 내용이 양식에 바로 표시됩니다.</p>
      <div class="switch" role="group" aria-label="보기 고르기">
        <button type="button" id="mode-real" aria-pressed="true">내 문서</button>
        <button type="button" id="mode-sample" aria-pressed="false">작성 예시</button>
      </div>
      <p class="hint" id="mode-note" hidden>작성 예시는 가상의 현장입니다. 고쳐 볼 수 있지만 내 문서에는 저장되지 않습니다.</p>
      <div class="line" id="real-tools">
        <span id="saved" role="status">불러오는 중…</span>
        <button type="button" id="reset">새로 쓰기</button>
      </div>
      <p id="error" class="notice" role="alert" hidden></p>
    </div>
    <div id="formArea"></div>
    <div class="section" id="review-box" tabindex="-1">
      <h2>검토 결과</h2>
      <p class="hint" id="review-empty">검토를 누르면 빠진 항목과 확인할 점이 여기에 표시됩니다.</p>
      <ul class="notice" id="notes" hidden></ul>
      <div class="review" id="review"></div>
      <div class="line"><button type="button" id="save-draft">임시 저장</button><a href="#preview" class="jump mobile-only">양식 보기</a></div>
    </div>
    <details class="section"><summary>적용 근거와 보존기간</summary><div id="metaArea"></div></details>
    <details class="section" id="assistant"><summary>AI 비서에게 전달할 자료</summary>
      <p class="hint">입력한 내용과 작성 근거를 모읍니다. 외부에 전달하기 전에 현장 정보와 개인정보를 확인하세요.</p>
      <button type="button" id="compose">작성 완료</button><div id="contextArea"></div>
    </details>
  </section>
  <aside id="preview" aria-label="인쇄 미리보기">
    <div class="titlebar"><h2>인쇄 미리보기</h2><span>A4 세로 · 서명 전 · 길면 다음 장에 이어집니다</span></div>
    <div class="scroll" tabindex="0" role="region" aria-label="문서 본문"><div class="sheet"><article class="paper" id="sheet"></article></div></div>
    <div class="actions">
      <button type="button" id="check">검토</button>
      <button type="button" id="save-hwpx">한글 저장 (.hwpx)</button>
      <button type="button" id="save-dclx">DocLang 저장 (.dclx)</button>
      <button type="button" id="print" class="filled">인쇄 / PDF 저장</button>
    </div>
    <div id="message" role="status"></div>
    <a href="#edit" class="jump mobile-only">입력으로 돌아가기</a>
  </aside>
</main>
<footer class="foot">Provided by <strong>${PROVIDED_BY}</strong> · Developed by ${DEVELOPED_BY}</footer>
<script>${PAGE_SCRIPT}</script>
</body>
</html>`;
