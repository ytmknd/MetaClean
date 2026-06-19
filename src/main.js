import './style.css';
import * as exifr from 'exifr';
import { PDFDict, PDFName, PDFDocument } from 'pdf-lib';
import { zipSync } from 'fflate';

const copy = {
  ja: {
    eyebrow: 'LOCAL METADATA UTILITY', title: 'ファイルのメタデータを確認・削除',
    lead: '画像やPDFに潜む位置情報、撮影日時、作成者名などを確認し、ブラウザの中だけで削除します。',
    private: '完全ローカル処理', privateSub: 'ファイルは端末の外へ送信されません',
    drop: 'ここにファイルをドロップ', dropSub: 'またはクリックして選択', formats: 'JPEG / PNG / WebP / PDF ・ 複数選択可',
    files: '処理するファイル', clear: 'すべてクリア', cleanAll: 'すべて削除', downloadZip: 'ZIPで一括保存',
    ready: '準備完了', analyzing: '解析中', cleaning: '削除中', cleaned: '削除済み', error: 'エラー',
    before: '削除前', after: '削除後', pending: '未処理', none: '対象メタデータなし', removed: '削除されました',
    clean: 'メタデータを削除', download: '保存', remove: '一覧から削除', unknown: '不明',
    emptyTitle: 'ファイルを追加すると、ここに解析結果が表示されます',
    emptySub: '処理はすべてこのブラウザ内で完結します。',
    fileCount: '{n}件', size: '合計 {size}', failed: '処理できませんでした',
    privacy: 'プライバシー情報', technical: 'その他のメタデータ',
    gps: '位置情報', date: '撮影・作成日時', author: '作成者', software: '使用ソフト', camera: 'カメラ', description: '説明',
    pdfNotice: 'PDFの文書情報とXMPメタデータを削除します。電子署名は無効になる場合があります。',
    unsupported: '対応していないファイル形式です。', cleanDone: '{n}件のメタデータを削除しました。', zipName: 'metaclean-files.zip'
  },
  en: {
    eyebrow: 'LOCAL METADATA UTILITY', title: 'Review and remove file metadata',
    lead: 'Inspect and remove location, capture date, author, and other hidden metadata from images and PDFs, entirely in your browser.',
    private: '100% local processing', privateSub: 'Your files never leave this device',
    drop: 'Drop files here', dropSub: 'or click to browse', formats: 'JPEG / PNG / WebP / PDF · Multiple files supported',
    files: 'Files to process', clear: 'Clear all', cleanAll: 'Remove all', downloadZip: 'Download ZIP',
    ready: 'Ready', analyzing: 'Analyzing', cleaning: 'Removing', cleaned: 'Cleaned', error: 'Error',
    before: 'Before', after: 'After', pending: 'Not processed', none: 'No removable metadata found', removed: 'Removed',
    clean: 'Remove metadata', download: 'Save', remove: 'Remove from list', unknown: 'Unknown',
    emptyTitle: 'Analysis results will appear here after you add files',
    emptySub: 'Everything is processed locally in this browser.',
    fileCount: '{n} files', size: '{size} total', failed: 'Could not process this file',
    privacy: 'Privacy metadata', technical: 'Other metadata',
    gps: 'Location', date: 'Captured / created', author: 'Author', software: 'Software', camera: 'Camera', description: 'Description',
    pdfNotice: 'Removes PDF document info and XMP metadata. Existing digital signatures may become invalid.',
    unsupported: 'Unsupported file format.', cleanDone: 'Removed metadata from {n} files.', zipName: 'metaclean-files.zip'
  }
};

const browserLanguage = () => (navigator.languages?.[0] || navigator.language || 'en').toLowerCase().startsWith('ja') ? 'ja' : 'en';
let lang = browserLanguage();
let items = [];
let dragDepth = 0;

const t = (key, values = {}) => Object.entries(values).reduce((s, [k, v]) => s.replace(`{${k}}`, v), copy[lang][key] ?? key);
const app = document.querySelector('#app');

function shell() {
  document.documentElement.lang = lang;
  app.innerHTML = `
    <header class="topbar">
      <a class="brand" href="#" aria-label="MetaClean"><span class="brand-mark">M</span><span>MetaClean</span></a>
    </header>
    <main>
      <section class="hero">
        <div class="hero-copy"><p class="eyebrow">${t('eyebrow')}</p><h1>${t('title')}</h1><p class="lead">${t('lead')}</p>
          <div class="privacy-pill"><span class="shield">✓</span><span><strong>${t('private')}</strong><small>${t('privateSub')}</small></span></div>
        </div>
        <div class="dropzone" id="dropzone" tabindex="0" role="button" aria-label="${t('drop')}">
          <input id="file-input" type="file" accept="image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf" multiple hidden>
          <div class="drop-icon"><span></span><span></span><span></span></div>
          <h2>${t('drop')}</h2><p>${t('dropSub')}</p><small>${t('formats')}</small>
        </div>
      </section>
      <section class="workspace">
        <div class="section-head"><div><p class="eyebrow">WORKSPACE</p><h2>${t('files')}</h2></div><div id="summary" class="summary"></div></div>
        <div id="toolbar" class="toolbar"></div><div id="file-list" class="file-list"></div>
      </section>
    </main>
    <div id="toast" class="toast" role="status"></div>
    <footer><span>MetaClean</span><span>${t('privateSub')}</span></footer>`;
  bindShell();
  renderList();
}

function bindShell() {
  const zone = document.querySelector('#dropzone');
  const input = document.querySelector('#file-input');
  zone.addEventListener('click', () => input.click());
  zone.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') input.click(); });
  input.addEventListener('change', e => addFiles(e.target.files));
  ['dragenter', 'dragover'].forEach(name => zone.addEventListener(name, e => { e.preventDefault(); if (name === 'dragenter') dragDepth++; zone.classList.add('dragging'); }));
  zone.addEventListener('dragleave', e => { e.preventDefault(); dragDepth--; if (dragDepth <= 0) { dragDepth = 0; zone.classList.remove('dragging'); } });
  zone.addEventListener('drop', e => { e.preventDefault(); dragDepth = 0; zone.classList.remove('dragging'); addFiles(e.dataTransfer.files); });
}

async function addFiles(fileList) {
  const accepted = [...fileList].filter(isSupported);
  if (!accepted.length) { showToast(t('unsupported'), true); return; }
  const added = accepted.map(file => ({ id: crypto.randomUUID(), file, status: 'analyzing', before: [], after: null, output: null, error: '' }));
  items.push(...added); renderList();
  await Promise.all(added.map(analyze));
}

function isSupported(file) {
  return ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(file.type) || /\.(jpe?g|png|webp|pdf)$/i.test(file.name);
}

async function analyze(item) {
  try {
    const bytes = new Uint8Array(await item.file.arrayBuffer());
    item.before = await readMetadata(bytes, item.file.type, item.file.name);
    item.status = 'ready';
  } catch (error) { item.status = 'error'; item.error = error.message; }
  renderList();
}

async function readMetadata(bytes, type, name) {
  if (isPdf(type, name)) return readPdfMetadata(bytes);
  const parsed = await exifr.parse(bytes, { tiff: true, xmp: true, icc: false, iptc: true, jfif: false, ihdr: false, translateKeys: true, translateValues: true, reviveValues: true }).catch(() => null) || {};
  const rows = isPng(type, name) ? readPngTextMetadata(bytes) : [];
  const add = (key, label, category = 'technical') => {
    if (parsed[key] !== undefined && parsed[key] !== null && parsed[key] !== '') rows.push({ key, label, value: formatValue(parsed[key]), category });
  };
  const gps = parsed.latitude != null && parsed.longitude != null ? `${Number(parsed.latitude).toFixed(6)}, ${Number(parsed.longitude).toFixed(6)}` : null;
  if (gps) rows.push({ key: 'gps', label: t('gps'), value: gps, category: 'privacy' });
  ['DateTimeOriginal', 'CreateDate', 'DateTimeDigitized', 'ModifyDate'].forEach(k => add(k, t('date'), 'privacy'));
  ['Artist', 'Author', 'Creator', 'Copyright', 'OwnerName'].forEach(k => add(k, t('author'), 'privacy'));
  ['ImageDescription', 'Description', 'Caption'].forEach(k => add(k, t('description'), 'privacy'));
  ['Make', 'Model', 'LensModel'].forEach(k => add(k, t('camera')));
  ['Software', 'CreatorTool', 'ProcessingSoftware'].forEach(k => add(k, t('software')));
  const used = new Set(rows.map(r => r.key));
  Object.entries(parsed).forEach(([key, value]) => {
    if (!used.has(key) && !['latitude', 'longitude'].includes(key) && isSimple(value)) rows.push({ key, label: key, value: formatValue(value), category: 'technical' });
  });
  return uniqueRows(rows);
}

function readPngTextMetadata(data) {
  const rows = []; let pos = 8;
  while (pos + 12 <= data.length) {
    const length = readU32(data, pos); const chunkEnd = pos + 12 + length;
    if (chunkEnd > data.length) break;
    const chunkName = ascii(data, pos + 4, pos + 8);
    const payload = data.slice(pos + 8, pos + 8 + length);
    let key = ''; let value = '';
    if (chunkName === 'tEXt') {
      const separator = payload.indexOf(0);
      if (separator > 0) {
        key = new TextDecoder('latin1').decode(payload.slice(0, separator));
        value = new TextDecoder('latin1').decode(payload.slice(separator + 1));
      }
    } else if (chunkName === 'iTXt') {
      const first = payload.indexOf(0);
      if (first > 0 && payload[first + 1] === 0) {
        key = new TextDecoder().decode(payload.slice(0, first));
        const languageEnd = payload.indexOf(0, first + 3);
        const translatedEnd = languageEnd < 0 ? -1 : payload.indexOf(0, languageEnd + 1);
        if (translatedEnd >= 0) value = new TextDecoder().decode(payload.slice(translatedEnd + 1));
      }
    }
    if (key && value) rows.push({ key: `png:${key}`, label: metadataLabel(key), value, category: metadataCategory(key) });
    pos = chunkEnd; if (chunkName === 'IEND') break;
  }
  return rows;
}

function metadataLabel(key) {
  if (/author|artist|creator|copyright|owner/i.test(key)) return t('author');
  if (/date|time/i.test(key)) return t('date');
  if (/gps|location|latitude|longitude/i.test(key)) return t('gps');
  if (/description|caption|title|subject/i.test(key)) return t('description');
  if (/software|producer|tool/i.test(key)) return t('software');
  return key;
}
function metadataCategory(key) { return /author|artist|creator|copyright|owner|date|time|gps|location|latitude|longitude|description|caption|title|subject/i.test(key) ? 'privacy' : 'technical'; }

async function readPdfMetadata(bytes) {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true });
  const getters = [
    ['Title', t('description'), () => doc.getTitle(), 'privacy'], ['Author', t('author'), () => doc.getAuthor(), 'privacy'],
    ['Subject', t('description'), () => doc.getSubject(), 'privacy'], ['Keywords', 'Keywords', () => doc.getKeywords(), 'privacy'],
    ['Creator', t('software'), () => doc.getCreator(), 'technical'], ['Producer', t('software'), () => doc.getProducer(), 'technical'],
    ['CreationDate', t('date'), () => doc.getCreationDate(), 'privacy'], ['ModDate', t('date'), () => doc.getModificationDate(), 'privacy']
  ];
  return getters.flatMap(([key, label, get, category]) => {
    try { const value = get(); return value ? [{ key, label, value: formatValue(value), category }] : []; } catch { return []; }
  });
}

function isSimple(value) { return ['string', 'number', 'boolean'].includes(typeof value) || value instanceof Date || (Array.isArray(value) && value.length < 12); }
function formatValue(value) {
  if (value instanceof Date) return new Intl.DateTimeFormat(lang === 'ja' ? 'ja-JP' : 'en-US', { dateStyle: 'medium', timeStyle: 'medium' }).format(value);
  if (Array.isArray(value)) return value.map(formatValue).join(', ');
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}
function uniqueRows(rows) {
  const seen = new Set(); return rows.filter(row => { const id = `${row.label}:${row.value}`; if (seen.has(id)) return false; seen.add(id); return true; });
}

async function cleanItem(id, quiet = false) {
  const item = items.find(entry => entry.id === id);
  if (!item || item.status === 'cleaning' || item.status === 'analyzing') return;
  item.status = 'cleaning'; renderList();
  try {
    const input = new Uint8Array(await item.file.arrayBuffer());
    const output = isPdf(item.file.type, item.file.name) ? await cleanPdf(input) : cleanImage(input, item.file.type, item.file.name);
    item.output = output;
    item.after = await readMetadata(output, item.file.type, item.file.name);
    item.status = 'cleaned';
  } catch (error) { item.status = 'error'; item.error = error.message; }
  renderList();
  if (!quiet && item.status === 'cleaned') showToast(t('cleanDone', { n: 1 }));
}

async function cleanAll() {
  const targets = items.filter(item => ['ready', 'error'].includes(item.status));
  await Promise.all(targets.map(item => cleanItem(item.id, true)));
  const count = targets.filter(item => item.status === 'cleaned').length;
  if (count) showToast(t('cleanDone', { n: count }));
}

function cleanImage(bytes, type, name) {
  const ext = name.split('.').pop().toLowerCase();
  if (type === 'image/jpeg' || /jpe?g/.test(ext)) return cleanJpeg(bytes);
  if (type === 'image/png' || ext === 'png') return cleanPng(bytes);
  if (type === 'image/webp' || ext === 'webp') return cleanWebp(bytes);
  throw new Error(t('unsupported'));
}

function cleanJpeg(data) {
  if (data[0] !== 0xff || data[1] !== 0xd8) throw new Error(t('unsupported'));
  const parts = [data.slice(0, 2)]; let pos = 2;
  while (pos < data.length) {
    if (data[pos] !== 0xff) { parts.push(data.slice(pos)); break; }
    const start = pos; while (data[pos] === 0xff) pos++;
    const marker = data[pos++];
    if (marker === 0xda) { parts.push(data.slice(start)); break; }
    if (marker === 0xd9) { parts.push(data.slice(start, pos)); break; }
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) { parts.push(data.slice(start, pos)); continue; }
    if (pos + 1 >= data.length) throw new Error(t('failed'));
    const length = (data[pos] << 8) | data[pos + 1];
    if (length < 2 || pos + length > data.length) throw new Error(t('failed'));
    const isMetadata = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
    if (!isMetadata) parts.push(data.slice(start, pos + length));
    pos += length;
  }
  return concat(parts);
}

function cleanPng(data) {
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (!signature.every((v, i) => data[i] === v)) throw new Error(t('unsupported'));
  const parts = [data.slice(0, 8)]; let pos = 8;
  const remove = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME']);
  while (pos + 12 <= data.length) {
    const length = readU32(data, pos); const end = pos + 12 + length;
    if (end > data.length) throw new Error(t('failed'));
    const name = String.fromCharCode(...data.slice(pos + 4, pos + 8));
    if (!remove.has(name)) parts.push(data.slice(pos, end));
    pos = end; if (name === 'IEND') break;
  }
  return concat(parts);
}

function cleanWebp(data) {
  if (ascii(data, 0, 4) !== 'RIFF' || ascii(data, 8, 12) !== 'WEBP') throw new Error(t('unsupported'));
  const chunks = []; let pos = 12;
  while (pos + 8 <= data.length) {
    const name = ascii(data, pos, pos + 4); const length = readU32LE(data, pos + 4); const end = pos + 8 + length + (length % 2);
    if (end > data.length) throw new Error(t('failed'));
    if (!['EXIF', 'XMP '].includes(name)) {
      const chunk = data.slice(pos, end);
      if (name === 'VP8X' && chunk.length > 8) chunk[8] &= ~0x0c;
      chunks.push(chunk);
    }
    pos = end;
  }
  const body = concat(chunks); const out = new Uint8Array(12 + body.length);
  out.set(new TextEncoder().encode('RIFF'), 0); writeU32LE(out, 4, 4 + body.length); out.set(new TextEncoder().encode('WEBP'), 8); out.set(body, 12);
  return out;
}

async function cleanPdf(bytes) {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: false });
  const infoRef = doc.context.trailerInfo.Info;
  if (infoRef) {
    const info = doc.context.lookup(infoRef);
    if (info instanceof PDFDict) ['Title', 'Author', 'Subject', 'Keywords', 'Creator', 'Producer', 'CreationDate', 'ModDate', 'Trapped'].forEach(key => info.delete(PDFName.of(key)));
  }
  doc.catalog.delete(PDFName.of('Metadata'));
  return doc.save({ useObjectStreams: false, addDefaultPage: false, updateFieldAppearances: false });
}

function renderList() {
  const list = document.querySelector('#file-list'); if (!list) return;
  const total = items.reduce((sum, item) => sum + item.file.size, 0);
  document.querySelector('#summary').innerHTML = items.length ? `<span>${t('fileCount', { n: items.length })}</span><span>${t('size', { size: formatBytes(total) })}</span>` : '';
  const cleaned = items.filter(item => item.status === 'cleaned');
  document.querySelector('#toolbar').innerHTML = items.length ? `
    <button class="button ghost" data-action="clear">${t('clear')}</button>
    <div class="toolbar-right"><button class="button secondary" data-action="clean-all" ${items.every(i => !['ready', 'error'].includes(i.status)) ? 'disabled' : ''}>${t('cleanAll')}</button>
    <button class="button primary" data-action="zip" ${!cleaned.length ? 'disabled' : ''}>${downloadIcon()} ${t('downloadZip')}</button></div>` : '';
  if (!items.length) {
    list.innerHTML = `<div class="empty"><div class="empty-ring">+</div><h3>${t('emptyTitle')}</h3><p>${t('emptySub')}</p></div>`;
  } else list.innerHTML = items.map(fileCard).join('');
  bindActions();
}

function fileCard(item) {
  const ext = item.file.name.split('.').pop().toUpperCase();
  const status = item.status;
  const isBusy = ['analyzing', 'cleaning'].includes(status);
  return `<article class="file-card">
    <div class="file-top"><div class="file-identity"><span class="file-type ${ext === 'PDF' ? 'pdf' : ''}">${ext}</span><div><h3 title="${escapeHtml(item.file.name)}">${escapeHtml(item.file.name)}</h3><p>${formatBytes(item.file.size)}</p></div></div>
      <div class="file-status ${status}">${isBusy ? '<i class="spinner"></i>' : '<i></i>'}${t(status)}</div>
      <button class="icon-button" data-action="remove" data-id="${item.id}" title="${t('remove')}" aria-label="${t('remove')}">×</button>
    </div>
    ${item.error ? `<div class="error-note">${t('failed')}: ${escapeHtml(item.error)}</div>` : ''}
    ${isPdf(item.file.type, item.file.name) ? `<div class="pdf-note">${t('pdfNotice')}</div>` : ''}
    <div class="comparison">
      <section><div class="comparison-head"><span>${t('before')}</span><b>${item.before.length}</b></div>${metadataRows(item.before, false)}</section>
      <div class="comparison-arrow">→</div>
      <section class="after"><div class="comparison-head"><span>${t('after')}</span><b>${item.after === null ? '—' : item.after.length}</b></div>${item.after === null ? `<div class="pending-state">${t('pending')}</div>` : metadataRows(item.after, true)}</section>
    </div>
    <div class="card-actions">${status === 'cleaned' ? `<button class="button primary" data-action="download" data-id="${item.id}">${downloadIcon()} ${t('download')}</button>` : `<button class="button primary" data-action="clean" data-id="${item.id}" ${isBusy ? 'disabled' : ''}>${t('clean')}</button>`}</div>
  </article>`;
}

function metadataRows(rows, after) {
  if (!rows.length) return `<div class="no-metadata"><span>${after ? '✓' : '—'}</span>${after ? t('removed') : t('none')}</div>`;
  return `<div class="metadata-list">${rows.slice(0, 12).map(row => `<div class="metadata-row"><span>${escapeHtml(row.label)}</span><strong title="${escapeHtml(row.value)}">${escapeHtml(row.value)}</strong></div>`).join('')}${rows.length > 12 ? `<div class="more">+${rows.length - 12}</div>` : ''}</div>`;
}

function bindActions() {
  document.querySelectorAll('[data-action]').forEach(button => button.addEventListener('click', async () => {
    const { action, id } = button.dataset;
    if (action === 'clear') { items = []; renderList(); }
    if (action === 'remove') { items = items.filter(item => item.id !== id); renderList(); }
    if (action === 'clean') await cleanItem(id);
    if (action === 'clean-all') await cleanAll();
    if (action === 'download') downloadItem(id);
    if (action === 'zip') downloadZip();
  }));
}

function downloadItem(id) {
  const item = items.find(entry => entry.id === id); if (!item?.output) return;
  saveBlob(new Blob([item.output], { type: item.file.type || 'application/octet-stream' }), cleanedName(item.file.name));
}

function downloadZip() {
  const files = {}; const names = new Set();
  items.filter(item => item.output).forEach(item => {
    let name = cleanedName(item.file.name); let n = 2;
    while (names.has(name)) name = cleanedName(item.file.name, n++);
    names.add(name); files[name] = item.output;
  });
  const zipped = zipSync(files, { level: 6 }); saveBlob(new Blob([zipped], { type: 'application/zip' }), t('zipName'));
}

function cleanedName(name, suffix = '') {
  const dot = name.lastIndexOf('.'); const tag = suffix ? `-clean-${suffix}` : '-clean';
  return dot > 0 ? `${name.slice(0, dot)}${tag}${name.slice(dot)}` : `${name}${tag}`;
}
function saveBlob(blob, name) { const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
function showToast(message, isError = false) { const toast = document.querySelector('#toast'); toast.textContent = message; toast.className = `toast show ${isError ? 'error' : ''}`; setTimeout(() => toast.classList.remove('show'), 2800); }
function isPdf(type, name) { return type === 'application/pdf' || name.toLowerCase().endsWith('.pdf'); }
function isPng(type, name) { return type === 'image/png' || name.toLowerCase().endsWith('.png'); }
function formatBytes(bytes) { if (!bytes) return '0 B'; const units = ['B', 'KB', 'MB', 'GB']; const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), 3); return `${(bytes / 1024 ** i).toFixed(i ? 1 : 0)} ${units[i]}`; }
function escapeHtml(value) { return String(value).replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char])); }
function concat(parts) { const length = parts.reduce((n, p) => n + p.length, 0); const out = new Uint8Array(length); let offset = 0; parts.forEach(p => { out.set(p, offset); offset += p.length; }); return out; }
function ascii(data, a, b) { return String.fromCharCode(...data.slice(a, b)); }
function readU32(data, pos) { return ((data[pos] << 24) | (data[pos + 1] << 16) | (data[pos + 2] << 8) | data[pos + 3]) >>> 0; }
function readU32LE(data, pos) { return (data[pos] | (data[pos + 1] << 8) | (data[pos + 2] << 16) | (data[pos + 3] << 24)) >>> 0; }
function writeU32LE(data, pos, value) { data[pos] = value; data[pos + 1] = value >>> 8; data[pos + 2] = value >>> 16; data[pos + 3] = value >>> 24; }
function downloadIcon() { return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m0 0 5-5m-5 5-5-5M5 20h14"/></svg>'; }

window.addEventListener('languagechange', () => {
  lang = browserLanguage();
  shell();
});

shell();
