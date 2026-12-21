// 오프라인 브라우저에서 실행하는 입력·인쇄·저장 화면. 외부 스크립트와 통신하지 않는다.
export const PAGE_SCRIPT = String.raw`
'use strict';
const $ = id => document.getElementById(id);
const DEFAULT_DOC = 'inspection_request';
const SAVE_DELAY = 800;
const SHEET_DELAY = 100;
const TABLE_COLUMNS = 6;
const samples = new Map();
let current, bindings, sample = false, revision = 0;
let saveTimer, sheetTimer, writing = Promise.resolve(), dirty = false;
let sheetRequest, draftRevision;

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function button(title, action) {
  const b = el('button', title);
  b.type = 'button';
  b.onclick = action;
  return b;
}

async function request(path, data, signal) {
  const res = await fetch('/api/' + path, data ? {
    method: 'POST', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
  } : { cache: 'no-store' });
  const result = await res.json();
  if (!res.ok || result.error) throw new Error(result.error || '요청을 처리하지 못했습니다.');
  return result;
}

function notice(text = '', error = false) {
  $('message').textContent = text;
  $('message').classList.toggle('error', error);
}

// 입력값은 화면 코드로 해석하지 않는다. 데이터 경로는 양식이 준 JSON Pointer를 따른다.
function pathOf(c) {
  return c.value['@path'].split('/').slice(2).map(s => s.replace(/~1/g, '/').replace(/~0/g, '~'));
}

function collect() {
  const formValues = {};
  for (const { path, get } of bindings) {
    let parent = formValues;
    for (const key of path.slice(0, -1)) parent = parent[key] ??= {};
    parent[path.at(-1)] = get();
  }
  return { docId: current.result.docId, formValues };
}

function labelFor(title, required, id) {
  const label = el(id ? 'label' : 'h3', title);
  if (id) label.htmlFor = id;
  if (required) label.append(el('span', ' (필수)', 'need'));
  return label;
}

function rowsEditor(c, path, values, columns, required) {
  const wrap = el('div', null, 'wide');
  const rows = el('div', null, 'fields');
  function numberRows() {
    Array.from(rows.children).forEach((row, i) => {
      row.querySelector('h3').textContent = (i + 1) + '행';
      row.querySelector('button').setAttribute('aria-label', c.label + ' ' + (i + 1) + '행 삭제');
    });
  }
  function addRow(value = {}) {
    const row = el('div', null, 'group');
    row.setAttribute('role', 'group');
    const tools = el('div', null, 'row-tools');
    const title = el('h3');
    title.id = 'row_' + c.id + '_' + (++rowId);
    row.setAttribute('aria-labelledby', title.id);
    tools.append(title, button('삭제', () => {
      if (Array.from(row.querySelectorAll('input')).some(i => i.value) && !confirm('이 행의 입력을 지울까요?')) return;
      row.remove();
      numberRows();
      add.focus();
      changed();
    }));
    row.append(tools);
    for (const col of columns) {
      const label = el('label', col.label, 'field');
      const input = el('input');
      input.dataset.col = col.key;
      input.value = value[col.key] ?? '';
      label.append(input);
      row.append(label);
    }
    rows.append(row);
    numberRows();
    return row;
  }
  let rowId = 0;
  const add = button('행 추가', () => addRow().querySelector('input').focus());
  add.setAttribute('aria-label', c.label + ' 행 추가');
  const tools = el('div', null, 'row-tools');
  tools.append(labelFor(c.label, required), add);
  wrap.append(tools, rows);
  if (Array.isArray(values) && values.length) values.forEach(v => addRow(v ?? {}));
  else addRow();
  bindings.push({ path, get: () => Array.from(rows.children, row => {
    const record = {};
    for (const input of row.querySelectorAll('input')) {
      if (input.value !== '') record[input.dataset.col] = input.value;
    }
    return record;
  }).filter(record => Object.keys(record).length) });
  return wrap;
}

// 선택지가 적은 칸은 한 번에 펼친다. 같은 항목을 다시 누르면 선택을 해제한다.
function choiceField(c, path, value, required) {
  const wrap = el('div', null, 'field wide');
  const title = labelFor(c.label, required);
  title.id = 'label_' + c.id;
  const options = el('div', null, 'switch choices');
  options.id = 'in_' + c.id;
  options.setAttribute('role', 'group');
  options.setAttribute('aria-labelledby', title.id);
  const raw = (Array.isArray(value) ? value[0] : value) ?? '';
  let selected = c.options.find(o => o.value === raw || o.label === raw)?.value ?? raw;
  function sync() {
    for (const item of options.children) item.setAttribute('aria-pressed', String(item.value === selected));
  }
  for (const option of c.options) {
    const item = button(option.label, () => {
      selected = selected === option.value ? '' : option.value;
      sync();
      changed();
    });
    item.value = option.value;
    options.append(item);
  }
  sync();
  wrap.append(title, options);
  bindings.push({ path, get: () => selected ? [selected] : [] });
  return wrap;
}

function inputField(c, values) {
  const ext = c['@metadata'].extensions;
  const path = pathOf(c);
  const value = path.reduce((obj, key) => obj?.[key], values);
  const required = c['@checks']?.some(check => check.condition?.['@call'] === 'required');
  if (ext.inputKind === 'rows') return rowsEditor(c, path, value, ext.columns, required);
  if (c.component === 'ChoicePicker') return choiceField(c, path, value, required);
  const input = el(c.variant === 'longText' ? 'textarea' : 'input');
  input.id = 'in_' + c.id;
  input.required = Boolean(required);
  if (c.component === 'DateTimeInput') input.type = c.enableTime ? 'datetime-local' : 'date';
  if (c.variant === 'number') { input.type = 'number'; input.step = 'any'; }
  if (c.placeholder) input.placeholder = c.placeholder;
  const text = Array.isArray(value) ? value.join('\n') : String(value ?? '');
  input.value = text;
  // 날짜만 적은 일시 등 브라우저 기본 입력이 표시할 수 없는 기존 값도 그대로 복원한다.
  if (text && !input.value) { input.type = 'text'; input.value = text; }
  bindings.push({ path, get: () => input.value });
  const compact = path.length > 1 || c.variant === 'number' || c.component === 'DateTimeInput' && !c.enableTime
    || ['documentNo','documentId','inspector','siteRepresentative','inspectionPart'].includes(path[0]);
  const wrap = el('div', null, compact ? 'field' : 'field wide');
  wrap.append(labelFor(path.length > 1 ? c.label.split(' — ').at(-1) : c.label, required, input.id), input);
  return wrap;
}

function renderForm(values) {
  bindings = [];
  const form = $('formArea');
  form.replaceChildren();
  const { result, basis } = current;
  const { components } = result.messages.find(m => m.updateComponents).updateComponents;
  const byId = new Map(components.map(c => [c.id, c]));
  for (const key of byId.get(result.root).children) {
    const card = byId.get(key);
    if (card.component !== 'Card') continue;
    const section = el('section', null, 'section');
    const fields = el('div', null, 'fields');
    let group;
    for (const id of byId.get(card.child).children) {
      const c = byId.get(id);
      if (c.value) {
        (pathOf(c).length > 1 && group ? group : fields).append(inputField(c, values));
      } else if (id.endsWith('_title')) {
        section.append(el('h2', c.text.replace(/^## /, '')));
      } else if (id.endsWith('_label')) {
        group = el('div', null, 'group');
        group.setAttribute('role', 'group');
        group.setAttribute('aria-labelledby', id);
        const label = labelFor(c.text.replace(/ \*$/, ''), c.text.endsWith(' *'));
        label.id = id;
        label.className = 'wide';
        group.append(label);
        fields.append(group);
      } else if (id.endsWith('_hint')) {
        const field = byId.get(id.slice(0, -5));
        if (c.text === field?.label) continue;
        const hint = field && c.text.startsWith(field.label + ' — ') ? c.text.slice(field.label.length + 3) : c.text;
        const p = el('p', hint, 'hint wide');
        p.id = id;
        if (field) fields.querySelector('#in_' + field.id)?.setAttribute('aria-describedby', id);
        fields.append(p);
      }
    }
    section.append(fields);
    form.append(section);
  }
  const meta = $('metaArea');
  meta.replaceChildren(el('p', result.title));
  for (const [label, value] of [['근거', result.reference], ['참조 표준', result.referenceStandard],
    ['보존기간', result.retention], ['작성 기준', result.guidance]]) {
    if (value) meta.append(el('p', label + ' · ' + value));
  }
  for (const item of basis) meta.append(el('p', [item.id, item.sourceStatus].filter(Boolean).join(' · ')));
  meta.append(el('p', current.official ? '한글 파일은 원본 서식의 칸에 값을 채웁니다. 인쇄 미리보기와 배치가 다릅니다.'
    : '한글 파일은 문서 항목 순서로 만듭니다.'));
}

// 긴 표는 한 행을 세로로 펼친다. 열 머리글과 빈 행을 그대로 두어 종이에도 적을 수 있다.
function appendTable(paper, field, sectionTitle) {
  const { header, lines } = field.table;
  if (field.label !== sectionTitle.replace(/\([^)]*\)/g, '').trim()) paper.append(el('h4', field.label));
  if (header.length > TABLE_COLUMNS) {
    lines.forEach((line, i) => {
      const record = el('div', null, 'record');
      record.append(el('h4', (i + 1) + '행'));
      const meta = el('dl', null, 'meta');
      header.forEach((label, j) => addPair(meta, label, line[j]));
      record.append(meta);
      paper.append(record);
    });
    return;
  }
  const table = el('table');
  table.setAttribute('aria-label', field.label);
  const tr = table.createTHead().insertRow();
  for (const label of header) {
    const th = el('th', label);
    th.scope = 'col';
    tr.append(th);
  }
  const tbody = table.createTBody();
  for (const line of lines) {
    const row = tbody.insertRow();
    line.forEach((value, j) => {
      const cell = row.insertCell();
      cell.dataset.label = header[j];
      cell.textContent = value;
    });
  }
  paper.append(table);
}

function addPair(meta, label, value) {
  const pair = el('div');
  if (value.length > 20 || label.length > 10 || value.includes('\n')) pair.className = 'wide';
  pair.append(el('dt', label), el('dd', value));
  meta.append(pair);
}

function renderSheet(data) {
  const paper = $('sheet');
  const mast = el('div', null, 'mast');
  const title = el('div');
  title.append(el('div', '건설공사 품질관리', 'kicker'), el('div', data.title, 'doc-title'));
  const serial = el('div', null, 'serial');
  if (sample) serial.append(el('span', '작성 예시', 'stamp'));
  mast.append(title, serial);
  const fragment = document.createDocumentFragment();
  fragment.append(mast);
  for (const [index, section] of data.sections.entries()) {
    const heading = section.title + (section.outsideForm ? ' (서식 밖 실무 항목)' : '');
    if (index || section.title !== data.title) fragment.append(el('h3', heading));
    if (section.statement) fragment.append(el('p', section.statement));
    let meta;
    for (const field of section.fields) {
      if (field.table) {
        appendTable(fragment, field, section.title);
        meta = null;
        continue;
      }
      for (const { label, value } of field.pairs) {
        if (!index && (field.name === 'documentNo' || field.name === 'documentId')) {
          const number = el('span', '문서번호');
          number.append(el('strong', value));
          serial.append(number);
        } else if (field.kind === 'longText' || field.kind === 'list' || field.name === 'inspectionItems') {
          const main = field.name === 'inspectionItems';
          const line = el('div', null, main ? 'task' : 'note');
          const output = el(main ? 'strong' : 'span', value);
          output.dataset.out = field.name;
          line.append(el('b', label), output);
          fragment.append(line);
          meta = null;
        } else {
          if (!meta) {
            meta = el('dl', null, 'meta');
            fragment.append(meta);
          }
          addPair(meta, label, value);
        }
      }
    }
  }
  $('notes').replaceChildren(...data.notes.map(note => el('li', note)));
  $('notes').hidden = !data.notes.length;
  paper.replaceChildren(fragment);
  paper.removeAttribute('aria-busy');
  $('print').disabled = false;
}

async function updateSheet() {
  const version = revision;
  sheetRequest?.abort();
  sheetRequest = new AbortController();
  try {
    const data = await request('sheet', collect(), sheetRequest.signal);
    if (version === revision) renderSheet(data);
  } catch (error) {
    if (version !== revision || error.name === 'AbortError') return;
    $('sheet').replaceChildren(el('p', '미리보기를 불러오지 못했습니다.'), button('다시 불러오기', updateSheet));
    notice(error.message, true);
  }
}

function invalidate() {
  ++revision;
  clearTimeout(sheetTimer);
  $('notes').hidden = true;
  $('sheet').setAttribute('aria-busy', 'true');
  $('print').disabled = true;
  $('review').replaceChildren();
  $('review-empty').hidden = false;
  $('contextArea').replaceChildren();
  notice();
}

// 날짜나 숫자가 입력 도중이면 브라우저가 빈 문자열을 준다. 의도적으로 지운 값과 구분한다.
function incomplete() {
  return Array.from($('formArea').querySelectorAll('input')).find(input => input.validity.badInput);
}

function changed() {
  invalidate();
  clearTimeout(saveTimer);
  dirty = !sample;
  if (incomplete()) {
    if (dirty) saved('날짜나 숫자 입력을 마치면 저장됩니다.');
    return;
  }
  sheetTimer = setTimeout(updateSheet, SHEET_DELAY);
  if (sample) return;
  saved('입력 중…');
  saveTimer = setTimeout(saveDraft, SAVE_DELAY);
}

function saved(text, error = false) {
  $('saved').textContent = text;
  $('saved').classList.toggle('error', error);
}

// 요청을 예약하는 순간 문서와 값을 함께 고정한다. 먼저 보낸 저장이 끝난 뒤에만 다음 값을 보낸다.
function saveDraft() {
  clearTimeout(saveTimer);
  if (sample || !dirty || incomplete()) return writing;
  const version = revision;
  const data = collect();
  saved('저장 중…');
  writing = writing.then(async () => {
    try {
      const result = await request('draft/save', { ...data, revision: draftRevision });
      draftRevision = result.revision;
      if (version === revision) {
        dirty = false;
        saved('이 컴퓨터에 임시 저장됨');
      }
    } catch (error) {
      if (version === revision) saved('저장 실패 · ' + error.message, true);
    }
  });
  return writing;
}

function showForm(isSample, values) {
  sample = isSample;
  dirty = false;
  invalidate();
  $('sheet').replaceChildren();
  document.querySelector('.scroll').scrollTop = 0;
  $('brand').textContent = current.displayTitle;
  document.title = $('heading').textContent = current.displayTitle + ' 작성';
  $('mode-sample').setAttribute('aria-pressed', String(sample));
  $('mode-real').setAttribute('aria-pressed', String(!sample));
  $('mode-note').hidden = !sample;
  $('real-tools').hidden = $('save-draft').hidden = sample;
  $('assistant').open = false;
  renderForm(values ?? {});
  saved(values ? '이전 입력을 불러왔습니다.' : '입력하면 자동 저장됩니다.');
  updateSheet();
  window.scrollTo(0, 0);
}

// 복원 중에는 다른 양식으로 전환하거나 입력하지 못하게 한다. 저장 실패 시 원래 양식을 유지한다.
async function openForm(docId, isSample = false) {
  $('error').hidden = true;
  $('docSelect').value = '';
  if (incomplete()) { incomplete().reportValidity(); return; }
  $('docSelect').disabled = true;
  $('edit').inert = true;
  $('preview').inert = true;
  try {
    if (current) {
      if (sample) samples.set(current.result.docId, collect().formValues);
      await saveDraft();
      if (dirty) throw new Error('입력한 내용을 저장하지 못해 문서를 전환하지 않았습니다.');
    }
    const form = current?.result.docId === docId ? current : await request('form', { docId });
    const draft = isSample ? null : (await request('draft/load?docId=' + encodeURIComponent(docId))).draft;
    const values = isSample ? samples.get(docId) ?? form.sample : draft?.formValues;
    draftRevision = draft?.revision ?? draft?.savedAt ?? null;
    current = form;
    showForm(isSample, values);
    const url = new URL(location.href);
    url.hash = '';
    url.searchParams.set('doc', docId);
    history.replaceState(null, '', url);
  } catch (error) {
    $('error').hidden = false;
    $('error').textContent = error.message;
    $('error').scrollIntoView({ block: 'center' });
    if (!current) saved('불러오기 실패', true);
  } finally {
    $('docSelect').disabled = false;
    $('edit').inert = $('preview').inert = !current;
  }
}

function download(name, blob) {
  const a = el('a');
  a.href = URL.createObjectURL(blob);
  a.download = sample ? name.replace(/(\.[^.]+)$/, '-예시$1') : name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

function reviewDocument({ document: doc, review }) {
  $('review-empty').hidden = true;
  const area = $('review');
  const findings = review.findings.filter(f => f.code !== 'guide_left');
  area.replaceChildren(el('strong', '필수 항목 ' + doc.requiredFilled + '/' + doc.requiredTotal + ' 입력'));
  area.append(el('p', '고칠 점 ' + review.summary.errors + '건 · 확인할 점 ' + review.summary.warnings + '건'));
  const list = el('ul');
  for (const finding of findings) {
    const item = el('li', null, finding.severity);
    const label = finding.severity === 'error' ? '고칠 점' : finding.severity === 'warning' ? '확인' : '참고';
    item.append(el('span', label, 'tag'), finding.where + ' — ' + finding.message);
    list.append(item);
  }
  area.append(list, el('p', review.remaining, 'hint'));
}

function showContext({ result }) {
  const area = $('contextArea');
  const tools = el('div', null, 'line');
  const copy = button('클립보드 복사', async () => {
    try {
      await navigator.clipboard.writeText(result.markdown);
      copy.textContent = '복사했습니다';
    } catch { copy.textContent = '아래 글을 직접 복사하세요'; }
  });
  tools.append(copy, button('Markdown 다운로드', () => {
    download(result.docId + '-context.md', new Blob([result.markdown], { type: 'text/markdown' }));
  }));
  area.replaceChildren();
  for (const [title, items] of [['미입력 필수 항목', result.missingRequired], ['확인이 필요한 값', result.problems]]) {
    if (items?.length) area.append(el('p', title + ' · ' + items.join(', '), 'notice'));
  }
  area.append(tools, el('pre', result.markdown));
}

function showDownload({ file, missingRequired }) {
  const bytes = Uint8Array.from(atob(file.contentBase64), c => c.charCodeAt(0));
  download(file.fileName, new Blob([bytes], { type: file.mimeType }));
  const notes = [file.hwpxLayout === 'official_form' ? '원본 서식에 채웠습니다. 인쇄 미리보기와 배치가 다릅니다.'
    : file.hwpxLayout ? '한글 파일을 기재 항목 순서로 만들었습니다.' : 'DocLang 파일을 만들었습니다.'];
  if (missingRequired.length) notes.push('필수 항목 ' + missingRequired.length + '개가 비어 있습니다. 검토 결과를 확인하세요.');
  if (file.notInForm?.length) notes.push('한글 서식에 넣지 못한 값은 DocLang으로 저장하세요.', ...file.notInForm);
  notice(notes.join('\n'));
}

// 응답 도중 양식·보기·입력값이 바뀌었으면 이전 검토나 파일을 현재 문서의 것으로 내보내지 않는다.
async function action(id) {
  if (incomplete()) { incomplete().reportValidity(); return; }
  const version = revision;
  const data = collect();
  $(id).disabled = true;
  try {
    if (id === 'compose') {
      const context = await request('compose', data);
      if (version === revision) showContext(context);
      return;
    }
    notice('검토 중…');
    const preview = await request('preview', data);
    if (version !== revision) return;
    reviewDocument(preview);
    notice();
    if (id === 'check' || preview.document.problems.length) {
      $('review-box').focus();
      $('review-box').scrollIntoView({ block: 'start' });
      if (id !== 'check') notice('입력 형식을 고친 뒤 다시 저장하세요.', true);
      return;
    }
    const result = await request(id === 'save-hwpx' ? 'export-hwpx' : 'export-dclx', data);
    if (version === revision) showDownload(result);
  } catch (error) {
    if (version !== revision) return;
    if (id === 'compose') $('contextArea').textContent = error.message;
    else notice(error.message, true);
  } finally {
    $(id).disabled = false;
  }
}

$('formArea').oninput = changed;
$('docSelect').onchange = e => openForm(e.target.value, sample);
$('mode-real').onclick = () => sample && openForm(current.result.docId);
$('mode-sample').onclick = () => !sample && openForm(current.result.docId, true);
$('save-draft').onclick = () => {
  if (incomplete()) { incomplete().reportValidity(); return; }
  dirty = true;
  saveDraft();
};
$('reset').onclick = () => {
  if (!confirm('이 문서의 임시 저장 내용을 지우고 새로 쓸까요? 내려받은 파일은 그대로 남습니다.')) return;
  showForm(false, null);
  dirty = true;
  saveDraft();
};
for (const id of ['check', 'save-hwpx', 'save-dclx', 'compose']) $(id).onclick = () => action(id);
$('print').onclick = () => window.print();
window.onbeforeunload = event => {
  if (dirty) { event.preventDefault(); event.returnValue = true; }
};
async function start() {
  $('edit').inert = $('preview').inert = true;
  const { docs } = await request('list-docs');
  for (const doc of docs) $('docSelect').add(new Option(doc.title, doc.id));
  const id = new URL(location.href).searchParams.get('doc');
  await openForm(docs.some(doc => doc.id === id) ? id : DEFAULT_DOC);
}
start().catch(error => {
  $('error').hidden = false;
  $('error').textContent = error.message;
  saved('불러오기 실패 · 새로고침해 주세요.', true);
});
`;
