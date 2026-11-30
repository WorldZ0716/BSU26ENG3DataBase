'use strict';

/* ============================================================
   班级资料库 · 前端
   四个页面用 hash 路由切换：#/home #/yuketang #/wechat #/library
   雨课堂与微信共用同一套列表版式（侧栏 + Hero + 三档视图 + 分页），
   首页与资料库各有独立排版。
   ============================================================ */

const CATS = {
  notice:   { label: '公告', color: '#0284c7' },
  homework: { label: '作业', color: '#c2740a' },
  exam:     { label: '考试', color: '#c0392b' },
  material: { label: '资料', color: '#7c50c8' },
  lesson:   { label: '课堂', color: '#0d7f74' },
};

// 微信文件按扩展名分色
const EXTS = {
  ppt:  { t: 'PPT', c: '#c2410c' }, pptx: { t: 'PPT', c: '#c2410c' },
  doc:  { t: 'DOC', c: '#1d4ed8' }, docx: { t: 'DOC', c: '#1d4ed8' },
  xls:  { t: 'XLS', c: '#15803d' }, xlsx: { t: 'XLS', c: '#15803d' },
  csv:  { t: 'CSV', c: '#15803d' },
  pdf:  { t: 'PDF', c: '#b91c1c' },
  zip:  { t: 'ZIP', c: '#7c3aed' }, rar: { t: 'ZIP', c: '#7c3aed' },
  '7z': { t: 'ZIP', c: '#7c3aed' },
  mp4:  { t: 'MP4', c: '#0e7490' }, mov: { t: 'MOV', c: '#0e7490' },
  m4a:  { t: 'M4A', c: '#0e7490' }, mp3: { t: 'MP3', c: '#0e7490' },
  wav:  { t: 'WAV', c: '#0e7490' },
  jpg:  { t: 'IMG', c: '#a16207' }, png: { t: 'IMG', c: '#a16207' },
  txt:  { t: 'TXT', c: '#525252' }, md: { t: 'MD', c: '#525252' },
};

const ROUTES = ['home', 'yuketang', 'wechat', 'library'];
const IS_STATIC = !!window.__STATIC_SITE__;

/* 视图偏好（localStorage）。键名带版本，避免结构变更时读到脏值 */
const PREF_KEY = 'classlib.ui.v2';
const VIEWS = ['grid', 'list', 'feature'];
const LIBVIEWS = ['grid', 'list'];
const PERS = [12, 24, 48];
const LIB_PER = 24;

function readPref() {
  try {
    const o = JSON.parse(localStorage.getItem(PREF_KEY) || '{}');
    return {
      view: VIEWS.includes(o.view) ? o.view : 'grid',
      per: PERS.includes(o.per) ? o.per : 12,
      libView: LIBVIEWS.includes(o.libView) ? o.libView : 'grid',
    };
  } catch (e) { return { view: 'grid', per: 12, libView: 'grid' }; }
}
function savePref() {
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify({
      view: state.view, per: state.per, libView: state.libView,
    }));
  } catch (e) { /* 隐私模式下写不了，忽略 */ }
}

const _pref = readPref();
const state = {
  route: 'home',
  src: 'ykt', q: '', course: '', cat: '', deck: false, sort: 'recent',
  items: [], wx: [], wxUnknown: false, wxDup: false, wxSens: false,
  view: _pref.view, per: _pref.per, page: 1,
  libCourse: '', libSort: 'recent', libView: _pref.libView, libQ: '', libPage: 1,
  pendingQ: null, pendingCourse: '',
};

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));
const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');
const rgba = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`;
};
const mb = (b) => b >= 1048576 ? (b / 1048576).toFixed(b >= 10485760 ? 0 : 1) + ' MB'
                                : Math.max(1, Math.round(b / 1024)) + ' KB';

/* 固定 URL 的 JSON 只取一次（静态站数据不变，省往返） */
const _j = {};
async function api(url) {
  if (_j[url]) return _j[url];
  const r = await (await fetch(url)).json();
  _j[url] = r;
  return r;
}

let wxCourses = [];
let wxPicked = '';

/* ============================================================
   路由
   ============================================================ */
const PLACEHOLDER = {
  home: '搜索全部资料…（会在雨课堂页打开结果）',
  yuketang: '搜索标题、正文、课程…（公告、作业、考试、课件都能搜）',
  wechat: '搜索文件名或文件内容…（Word / PPT / Excel / PDF 正文都能搜）',
  library: '搜索课件名、课程或教师…',
};

function currentRoute() {
  const h = location.hash.replace(/^#\/?/, '').split('?')[0];
  return ROUTES.includes(h) ? h : 'home';
}

function applyRoute() {
  const r = currentRoute();
  const changed = r !== state.route;
  state.route = r;

  $$('.navcard').forEach(a => a.classList.toggle('on', a.dataset.route === r));
  const showId = r === 'home' ? '#page-home'
    : r === 'library' ? '#page-library' : '#page-list';
  $$('.page').forEach(p => { p.hidden = ('#' + p.id) !== showId; });

  $('#q').placeholder = PLACEHOLDER[r];
  document.title = ({ home: '班级资料库 · 2026 秋', yuketang: '雨课堂 · 班级资料库',
    wechat: '微信群文件 · 班级资料库', library: '课件资料库 · 班级资料库' })[r];

  if (r === 'home') { $('#q').value = ''; return renderHome(); }
  if (r === 'library') { $('#q').value = state.libQ || ''; return renderLibrary(); }

  // 列表页：雨课堂 / 微信
  const src = r === 'wechat' ? 'wx' : 'ykt';
  if (state.src !== src) syncSrc(src);
  if (state.pendingQ != null) {
    state.q = state.pendingQ;
    state.pendingQ = null;
  }
  if (state.pendingCourse) {
    state.course = state.pendingCourse;
    state.pendingCourse = '';
  }
  $('#q').value = state.q || '';
  $('#sideNote').hidden = src !== 'wx';
  if (src === 'wx' && !$('#sideNote').textContent) {
    $('#sideNote').textContent = '原件保存在本机微信目录，站点只提供索引、摘要与归类信息。';
  }
  if (changed || !state.listReady) {
    state.listReady = true;
    loadBootstrap().then(load);
  } else {
    load();
  }
}

function gotoCourse(name) {
  // 从首页点课程是“只想看这门课”，不能带上上一轮的搜索词
  state.pendingCourse = name;
  state.pendingQ = '';
  if (location.hash === '#/yuketang') applyRoute();
  else location.hash = '#/yuketang';
}

/* ============================================================
   顶栏计数
   ============================================================ */
let COUNTS = null;
async function loadCounts() {
  if (COUNTS) return COUNTS;
  try {
    const [b, wx, cw] = await Promise.all([
      api('/api/bootstrap'), api('/api/wx/bootstrap'), api('/api/courseware'),
    ]);
    COUNTS = {
      courses: (b.courses || []).length,
      items: (b.total || {}).n || 0,
      decks: (cw.courseware || []).length,
      wx: (wx.total || {}).n || 0,
    };
    $('#brandSub').textContent = `北京体育大学 · 2026 秋 · ${COUNTS.courses} 门课`;
    $('#ncHome').textContent = COUNTS.items;
    $('#ncYkt').textContent = COUNTS.items;
    $('#ncWx').textContent = COUNTS.wx;
    $('#ncLib').textContent = COUNTS.decks;
  } catch (e) { /* 静默：顶栏计数缺了不影响主流程 */ }
  return COUNTS;
}

/* ============================================================
   首页
   ============================================================ */
async function renderHome() {
  loadCounts();
  let b, it, cw, wx;
  try {
    [b, it, cw, wx] = await Promise.all([
      api('/api/bootstrap'), api('/api/items?limit=8'),
      api('/api/courseware'), api('/api/wx/bootstrap'),
    ]);
  } catch (e) { return; }

  const cwl = cw.courseware || [];
  const files = wx.total || {};
  $('#homeKicker').textContent = '学期总览 · 2026 秋';

  $('#homeStats').innerHTML = `
    <div class="hh-stat"><b>${b.total.n || 0}</b><span>雨课堂条目</span></div>
    <div class="hh-stat"><b>${cwl.length}</b><span>本课件</span></div>
    <div class="hh-stat"><b>${b.total.pages || 0}</b><span>页幻灯片</span></div>
    <div class="hh-stat"><b>${files.n || 0}</b><span>个群文件索引</span></div>`;

  // 最近更新
  const recent = (it.items || []).slice(0, 7);
  $('#homeRecent').innerHTML = recent.map(x => {
    const c = CATS[x.category] || CATS.lesson;
    const meta = [x.course, c.label].filter(Boolean).join(' · ') +
      (x.has_deck ? ` · ${x.pdf_pages} 页` : '');
    return `<li data-id="${x.id}">
      <span class="rl-dot" style="background:${c.color}"></span>
      <span class="rl-main">
        <span class="rl-title">${esc(x.title)}</span>
        <span class="rl-meta">${esc(meta)}</span>
      </span>
      <span class="rl-when">${esc((x.published_at || '').slice(5, 10))}</span>
    </li>`;
  }).join('');
  $$('#homeRecent li').forEach(li =>
    li.onclick = () => openItem(+li.dataset.id));

  // 精选课件：取带封面的最新 4 本
  const picks = cwl.filter(x => x.cover).slice(0, 4);
  $('#homeDecks').innerHTML = picks.map(x => `
    <article class="mcw" data-item="${x.item_id}" data-id="${x.id}">
      <img src="${x.cover}" loading="lazy" alt="">
      <div class="mcw-body">
        <b>${esc(x.doc_title || x.item_title)}</b>
        <span>${esc(x.course)} · ${x.pages} 页</span>
      </div>
    </article>`).join('');
  $$('#homeDecks .mcw').forEach(el =>
    el.onclick = () => openCoursewareById(+el.dataset.item, +el.dataset.id));

  // 按课程
  $('#homeCourses').innerHTML = (b.courses || []).map(c => `
    <div class="cg" data-course="${esc(c.name)}" title="${esc(c.name)}">
      <b>${esc(c.name)}</b>
      <em>${c.n} 条<i>·</i>${c.decks} 课件</em>
    </div>`).join('');
  $$('#homeCourses .cg').forEach(el =>
    el.onclick = () => gotoCourse(el.dataset.course));
}

/* ============================================================
   资料库（课件独立页）
   ============================================================ */
let LIB = [];
let LIB_SLICE = [];

function libFiltered() {
  const q = (state.libQ || '').trim().toLowerCase();
  const c = state.libCourse;
  const out = LIB.filter(x => {
    if (c && x.course !== c) return false;
    if (q) {
      const hay = [x.doc_title, x.item_title, x.course, x.teacher]
        .map(v => String(v || '').toLowerCase()).join(' ');
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  if (state.libSort === 'course') {
    out.sort((a, b) => String(a.course).localeCompare(String(b.course), 'zh') ||
                       (a.ord || 0) - (b.ord || 0));
  } else if (state.libSort === 'pages') {
    out.sort((a, b) => (b.pages || 0) - (a.pages || 0));
  } else if (state.libSort === 'size') {
    out.sort((a, b) => (b.pdf_mb || 0) - (a.pdf_mb || 0));
  } else {
    out.sort((a, b) => String(b.published_at).localeCompare(String(a.published_at)) ||
                       (a.ord || 0) - (b.ord || 0));
  }
  return out;
}

async function renderLibrary() {
  loadCounts();
  let d;
  try { d = await api('/api/courseware'); } catch (e) { return; }
  LIB = d.courseware || [];

  const courses = [...new Set(LIB.map(x => x.course))]
    .sort((a, b) => String(a).localeCompare(String(b), 'zh'));
  $('#libCourse').innerHTML = `<option value="">全部课程（${LIB.length}）</option>` +
    courses.map(c => {
      const n = LIB.filter(x => x.course === c).length;
      return `<option value="${esc(c)}"${c === state.libCourse ? ' selected' : ''}>` +
             `${esc(c)}（${n}）</option>`;
    }).join('');
  $('#libSort').value = state.libSort;
  $$('#libViewSwitch button').forEach(b =>
    b.classList.toggle('on', b.dataset.view === state.libView));

  paintLib();
}

function libCardHTML(x, i) {
  const title = esc(x.doc_title || x.item_title);
  const dl = x.pdf_url
    ? `<a class="lc-btn dl" href="${x.pdf_url}" download="${esc(x.course)} · ${title}.pdf">下载</a>`
    : `<span class="lc-btn mute">无 PDF</span>`;
  return `<article class="lib-card" data-i="${i}">
    <div class="lc-cover">
      ${x.cover ? `<img src="${x.cover}" loading="lazy" alt="">` : ''}
      <span class="lc-pages">${x.pages || 0} 页</span>
    </div>
    <div class="lc-body">
      <h4 title="${title}">${title}</h4>
      <p class="lc-course">${esc(x.course)}${x.teacher ? ' · ' + esc(x.teacher) : ''}</p>
      <div class="lc-foot">
        <span class="lc-mb">${x.pdf_mb ? x.pdf_mb + ' MB' : ''}</span>
        <div class="lc-acts">
          <button class="lc-btn">查看</button>
          ${dl}
        </div>
      </div>
    </div>
  </article>`;
}

function paintLib() {
  const out = libFiltered();
  const pages = Math.max(1, Math.ceil(out.length / LIB_PER));
  state.libPage = Math.min(Math.max(1, state.libPage), pages);
  const start = (state.libPage - 1) * LIB_PER;
  LIB_SLICE = out.slice(start, start + LIB_PER);

  const totalPages = LIB.reduce((s, x) => s + (x.pages || 0), 0);
  const totalMB = LIB.reduce((s, x) => s + (x.pdf_mb || 0), 0);
  const courseN = new Set(LIB.map(x => x.course)).size;
  const filtered = out.length !== LIB.length;

  $('#libSub').textContent =
    `${LIB.length} 本课件，可逐页翻看或整本下载 PDF。`;
  $('#libStats').innerHTML = `
    ${filtered ? `<span class="ls acc">筛选出 <b>${out.length}</b> 本</span>` : ''}
    <span class="ls${filtered ? '' : ' acc'}">共 <b>${LIB.length}</b> 本</span>
    <span class="ls"><b>${totalPages}</b> 页</span>
    <span class="ls"><b>${totalMB.toFixed(0)}</b> MB 可下载</span>
    <span class="ls"><b>${courseN}</b> 门课</span>`;

  const grid = $('#libList');
  grid.className = 'lib-grid' + (state.libView === 'list' ? ' view-list' : '');
  grid.innerHTML = LIB_SLICE.map(libCardHTML).join('');
  $('#libEmpty').hidden = out.length > 0;

  paintPager($('#libPager'), state.libPage, pages,
    out.length
      ? `第 ${start + 1}–${start + LIB_SLICE.length} 本，共 ${out.length} 本 · 第 ${state.libPage} / ${pages} 页`
      : '',
    (p) => { state.libPage = p; paintLib(); scrollToLib(); });
}

function scrollToLib() {
  const el = $('#page-library');
  if (!el) return;
  const y = el.getBoundingClientRect().top + window.scrollY - 118;
  window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
}

async function openCoursewareById(itemId, docId) {
  const it = await api('/api/item/' + itemId);
  if (!it || !it.docs || !it.docs.length) return;
  const k = Math.max(0, it.docs.findIndex(d => d.id === docId));
  openViewer(it, k);
}

/* ============================================================
   侧栏与统计（列表页）
   ============================================================ */
async function loadBootstrap() {
  if (state.src === 'wx') return loadBootstrapWx();

  const d = await api('/api/bootstrap');
  const total = d.total || {};
  $('#brandSub').textContent = `北京体育大学 · 2026 秋 · ${d.courses.length} 门课`;
  $('#stats').innerHTML = `
    <div><b>${total.n || 0}</b><span>条目</span></div>
    <div><b>${total.decks || 0}</b><span>课件</span></div>
    <div><b>${total.pages || 0}</b><span>页幻灯片</span></div>`;

  const catCount = {};
  d.categories.forEach(c => catCount[c.category] = c.n);
  const all = d.categories.reduce((s, c) => s + c.n, 0);
  let html = `<li data-cat="" class="${state.cat ? '' : 'on'}"><span class="dot" style="background:#c9c8c2"></span>全部<span class="n">${all}</span></li>`;
  for (const [k, v] of Object.entries(CATS)) {
    html += `<li data-cat="${k}" class="${state.cat === k ? 'on' : ''}"><span class="dot" style="background:${v.color}"></span>${v.label}<span class="n">${catCount[k] || 0}</span></li>`;
  }
  $('#catList').innerHTML = html;

  $('#courseList').innerHTML = d.courses.map(c =>
    `<li data-course="${esc(c.name)}" class="${state.course === c.name ? 'on' : ''}" title="${esc(c.name)}${c.teacher ? ' · ' + esc(c.teacher) : ''} · ${c.n} 条 / ${c.decks} 个课件"><span class="nm">${esc(c.name)}</span><span class="n">${c.n}</span></li>`
  ).join('');

  bindPickList();
  $('#heroKicker').textContent = `北京体育大学 · 2026 秋 · ${d.courses.length} 门课`;
  $('#heroTitle').textContent = '课堂上的每一条通知，都在这里';
  $('#heroSub').textContent = '公告、作业、考试、资料与课件，按类型或课程收窄，翻到哪条看哪条。';
  renderHeroChips(d.categories);
}

const WXCATS = ['课件', '文档', '表格', '音视频', '压缩包', '图片', '其他'];
const WXCAT_COLOR = { '课件': '#c2410c', '文档': '#1d4ed8', '表格': '#15803d',
                      '音视频': '#0e7490', '压缩包': '#7c3aed', '图片': '#a16207',
                      '其他': '#6b7280' };

async function loadBootstrapWx() {
  const d = await api('/api/wx/bootstrap');
  const t = d.total || {};
  const uniq = (t.n || 0) - (t.dups || 0);
  $('#brandSub').textContent = '微信群文件 · 索引（原件在本机）';
  $('#stats').innerHTML = `
    <div><b>${uniq}</b><span>个文件</span></div>
    <div><b>${((t.sz || 0) / 1048576).toFixed(0)}</b><span>MB</span></div>
    <div><b>${t.unknown || 0}</b><span>待归类</span></div>`;

  wxCourses = [...new Set([...(d.catalog || []),
                           ...(d.courses || []).map(c => c.course)])]
                  .filter(c => c && c !== '未分类');

  const catCount = {};
  (d.categories || []).forEach(c => catCount[c.category] = c.n);
  const all = (d.categories || []).reduce((s, c) => s + c.n, 0);
  let html = `<li data-cat="" class="${state.cat ? '' : 'on'}"><span class="dot" style="background:#c9c8c2"></span>全部<span class="n">${all}</span></li>`;
  for (const k of WXCATS) {
    if (!catCount[k]) continue;
    html += `<li data-cat="${k}" class="${state.cat === k ? 'on' : ''}"><span class="dot" style="background:${WXCAT_COLOR[k]}"></span>${k}<span class="n">${catCount[k]}</span></li>`;
  }
  $('#catList').innerHTML = html;

  $('#courseList').innerHTML = (d.courses || []).map(c =>
    `<li data-course="${esc(c.course)}" class="${state.course === c.course ? 'on' : ''}" title="${esc(c.course)} · ${c.n} 个文件"><span class="nm">${esc(c.course)}</span><span class="n">${c.n}</span></li>`
  ).join('');

  bindPickList();
  $('#heroKicker').textContent = '微信群文件 · 来自本机缓存';
  $('#heroTitle').textContent = '群里发过的文件，不再被聊天刷走';
  $('#heroSub').textContent = '按类型、课程或关键词定位；原件保存在本机，站点给出索引与正文摘要。';
  renderHeroChips(d.categories || [], 'wx');
}

function bindPickList() {
  $$('#catList li').forEach(li => li.onclick = () => setCat(li.dataset.cat));
  $$('#courseList li').forEach(li => li.onclick = () => {
    const on = li.classList.contains('on');
    $$('#courseList li').forEach(x => x.classList.remove('on'));
    state.course = on ? '' : li.dataset.course;
    if (!on) li.classList.add('on');
    state.page = 1;
    load();
  });
}

/* ============================================================
   列表
   ============================================================ */
const sameTitle = (a, b) => String(a || '').replace(/\s+/g, '') === String(b || '').replace(/\s+/g, '');

function exLine(it) {
  if (it.excerpt) return it.excerpt;
  if (!it.doc_title) return '';
  if (sameTitle(it.doc_title, it.title)) {
    return it.doc_count > 1 ? `共 ${it.doc_count} 份课件` : '';
  }
  return it.doc_title + (it.doc_count > 1 ? ` 等 ${it.doc_count} 份课件` : '');
}

async function load() {
  if (state.src === 'wx') return loadWx();
  const p = new URLSearchParams({ q: state.q, course: state.course, cat: state.cat });
  if (state.deck) p.set('deck', '1');
  const d = await (await fetch('/api/items?' + p)).json();
  state.items = d.items || [];
  render();
}

async function loadWx() {
  const p = new URLSearchParams({ q: state.q, course: state.course, cat: state.cat,
                                 sort: state.sort });
  if (state.wxUnknown) p.set('unknown', '1');
  if (state.wxDup) p.set('dup', '1');
  if (state.wxSens) p.set('sens', '1');
  const d = await (await fetch('/api/wx/files?' + p)).json();
  state.wx = d.files || [];
  renderWx();
}

/* ---------------- 分页引擎 ---------------- */
function paginate(arr) {
  const per = state.per;
  const total = arr.length;
  const pages = Math.max(1, Math.ceil(total / per));
  state.page = Math.min(Math.max(1, state.page), pages);
  const start = (state.page - 1) * per;
  return { slice: arr.slice(start, start + per), pages, start, total };
}

function pageSeq(cur, pages) {
  const set = new Set([1, pages, cur, cur - 1, cur + 1]);
  if (cur <= 3) [2, 3, 4].forEach(p => set.add(p));
  if (cur >= pages - 2) [pages - 1, pages - 2, pages - 3].forEach(p => set.add(p));
  const arr = [...set].filter(p => p >= 1 && p <= pages).sort((a, b) => a - b);
  const out = [];
  arr.forEach((p, i) => {
    if (i && p - arr[i - 1] > 1) out.push('…');
    out.push(p);
  });
  return out;
}

function paintPager(el, page, pages, info, onGo) {
  if (!el) return;
  if (pages <= 1) { el.hidden = true; el.innerHTML = ''; return; }
  el.hidden = false;
  let h = `<button class="pg nav" data-p="${page - 1}" title="上一页"` +
          `${page === 1 ? ' disabled' : ''}>‹</button>`;
  for (const p of pageSeq(page, pages)) {
    h += p === '…' ? '<span class="gap">…</span>'
      : `<button class="pg${p === page ? ' on' : ''}" data-p="${p}">${p}</button>`;
  }
  h += `<button class="pg nav" data-p="${page + 1}" title="下一页"` +
       `${page === pages ? ' disabled' : ''}>›</button>`;
  if (info) h += `<span class="pg-info">${info}</span>`;
  el.innerHTML = h;
  el.querySelectorAll('.pg[data-p]').forEach(b => b.onclick = () => {
    const p = +b.dataset.p;
    if (p < 1 || p > pages || p === page) return;
    onGo(p);
  });
}

function renderPager(pages, start, shown, total, unit) {
  paintPager($('#pager'), state.page, pages,
    `第 ${start + 1}–${start + shown} ${unit}，共 ${total} ${unit} · 第 ${state.page} / ${pages} 页`,
    (p) => { state.page = p; render(); scrollToHead(); });
}

function scrollToHead() {
  const el = $('.toolbar');
  if (!el) return;
  const y = el.getBoundingClientRect().top + window.scrollY - 132;
  window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
}

function render() {
  let items = [...state.items];
  if (state.sort === 'course') items.sort((a, b) => a.course.localeCompare(b.course, 'zh') || (b.published_at || '').localeCompare(a.published_at || ''));
  if (state.sort === 'pages') items.sort((a, b) => (b.pdf_pages || 0) - (a.pdf_pages || 0));

  const { slice, pages, start, total } = paginate(items);

  $('#hero').hidden = state.page !== 1;

  $('#resultInfo').textContent = `${total} 条结果` +
    (state.course ? ` · ${state.course}` : '') +
    (state.cat ? ` · ${CATS[state.cat].label}` : '');
  const tag = $('#pageTag');
  tag.hidden = state.page === 1;
  tag.textContent = `第 ${state.page} / ${pages} 页`;
  $('#empty').hidden = total > 0;

  const grid = $('#list');
  grid.className = 'list view-' + state.view;

  grid.innerHTML = slice.map((it, i) => {
    const c = CATS[it.category] || CATS.lesson;
    const lead = (state.page === 1 && state.view === 'grid' && i === 0 && slice.length > 1) ? ' lead' : '';
    const chips = [];
    if (it.has_deck) chips.push(`<span class="chip pdf">${it.pdf_pages} 页 · ${it.pdf_mb} MB</span>`);
    if (it.score != null && it.total_score) chips.push(`<span class="chip done">${it.score}/${it.total_score}</span>`);
    if (it.subtype && it.category !== 'lesson') chips.push(`<span class="chip">${esc(it.subtype)}</span>`);
    return `<article class="card${lead}" data-id="${it.id}" tabindex="0"
        style="--c:${c.color};--c-soft:${rgba(c.color, .1)}">
      <div class="card-top">
        <span class="badge">${c.label}</span>
        <span class="when">${esc(it.published_at || '')}</span>
      </div>
      <h3>${esc(it.title)}</h3>
      ${exLine(it) ? `<p class="ex">${esc(exLine(it))}</p>` : ''}
      <div class="foot">
        <span class="course">${esc(it.course)}</span>
        ${it.teacher ? `<span>· ${esc(it.teacher)}</span>` : ''}
        ${chips.join('')}
      </div>
    </article>`;
  }).join('');

  grid.querySelectorAll('.card').forEach(el => {
    const open = () => openItem(+el.dataset.id);
    el.onclick = open;
    el.onkeydown = e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
    };
  });

  renderPager(pages, start, slice.length, total, '条');
}

function renderWx() {
  const files = state.wx;
  const { slice, pages, start, total } = paginate(files);
  $('#hero').hidden = state.page !== 1;

  $('#resultInfo').textContent = `${total} 个文件` +
    (state.course ? ` · ${state.course}` : '') +
    (state.cat ? ` · ${state.cat}` : '') +
    (state.wxUnknown ? ' · 仅未归类' : '');
  const tag = $('#pageTag');
  tag.hidden = state.page === 1;
  tag.textContent = `第 ${state.page} / ${pages} 页`;
  $('#empty').hidden = total > 0;

  const grid = $('#list');
  grid.className = 'list view-' + state.view;

  grid.innerHTML = slice.map((f, i) => {
    const e = EXTS[f.ext] || { t: (f.ext || '?').toUpperCase().slice(0, 4), c: '#6b7280' };
    const lead = (state.page === 1 && state.view === 'grid' && i === 0 && slice.length > 1) ? ' lead' : '';
    const chips = [`<span class="chip">${mb(f.size)}</span>`];
    if (f.ver_n > 1) chips.push(`<span class="chip">同组 ${f.ver_n} 版</span>`);
    if (f.is_dup) chips.push(`<span class="chip dup">重复副本</span>`);
    if (f.sensitive) chips.push(`<span class="chip warn">含个人信息</span>`);
    const guessed = f.course !== '未分类' && f.course !== f.course_auto ? false
      : (f.course !== '未分类' && !f.course_locked);
    return `<article class="card wxc${lead}" data-id="${f.id}" tabindex="0" style="--c:${e.c};--c-soft:${rgba(e.c, .1)}">
      <div class="card-top">
        <span class="badge ext" style="--c:${e.c};--c-soft:${rgba(e.c, .12)}">${e.t}</span>
        <span class="when">${esc(f.mtime)}</span>
      </div>
      <h3>${esc(f.name)}</h3>
      ${f.preview ? `<p class="ex">${esc(f.preview)}</p>` : ''}
      <div class="foot">
        <span class="course">${esc(f.course)}</span>
        ${guessed ? `<span class="guess">推测</span>` : ''}
        ${chips.join('')}
      </div>
    </article>`;
  }).join('');

  grid.querySelectorAll('.card').forEach(el => {
    const open = () => openWx(+el.dataset.id);
    el.onclick = open;
    el.onkeydown = e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
    };
  });

  renderPager(pages, start, slice.length, total, '个');
}

/* ---------------- Hero 快筛与分类同步 ---------------- */
function renderHeroChips(cats, mode) {
  const n = {};
  cats.forEach(c => n[c.category] = c.n);
  const all = cats.reduce((s, c) => s + c.n, 0);
  let h = `<button class="hchip${state.cat ? '' : ' on'}" data-cat="">` +
          `<span class="hc-dot" style="background:#c9c8c2"></span>全部<b>${all}</b></button>`;

  if (mode === 'wx') {
    for (const k of WXCATS) {
      if (!n[k]) continue;
      h += `<button class="hchip${state.cat === k ? ' on' : ''}" data-cat="${esc(k)}">` +
           `<span class="hc-dot" style="background:${WXCAT_COLOR[k]}"></span>${k}<b>${n[k]}</b></button>`;
    }
  } else {
    for (const [k, v] of Object.entries(CATS)) {
      h += `<button class="hchip${state.cat === k ? ' on' : ''}" data-cat="${k}">` +
           `<span class="hc-dot" style="background:${v.color}"></span>${v.label}<b>${n[k] || 0}</b></button>`;
    }
  }

  const box = $('#heroChips');
  box.innerHTML = h;
  box.querySelectorAll('.hchip').forEach(b => b.onclick = () => setCat(b.dataset.cat));
}

function setCat(cat) {
  state.cat = cat || '';
  state.page = 1;
  $$('#catList li').forEach(x =>
    x.classList.toggle('on', (x.dataset.cat || '') === state.cat));
  $$('#heroChips .hchip').forEach(x =>
    x.classList.toggle('on', (x.dataset.cat || '') === state.cat));
  load();
}

/* ============================================================
   条目详情
   ============================================================ */
async function openItem(id) {
  const it = await api('/api/item/' + id);
  current = it;
  if (it.docs && it.docs.length) return openViewer(it);
  openDrawer(it);
}

// 正文图片走服务端代理（雨课堂有防盗链）；静态站上正文图片已被移除
function proxyImages(html) {
  return html.replace(/<img([^>]*?)src=["'](https?:\/\/[^"']+)["']/gi,
    (m, attrs, src) => `<img${attrs}src="/img?u=${encodeURIComponent(src)}" ` +
      `onerror="this.style.display='none'"`);
}

function openDrawer(it) {
  const c = CATS[it.category] || CATS.lesson;
  const badge = $('#drawerBadge');
  badge.textContent = c.label;
  badge.style.setProperty('--c', c.color);
  badge.style.setProperty('--c-soft', rgba(c.color, .12));
  $('#drawerTitle').textContent = it.title;
  const bits = [it.course, it.teacher, it.published_at].filter(Boolean);
  if (it.deadline) bits.push('截止 ' + it.deadline);
  if (it.score != null) bits.push(`得分 ${it.score}/${it.total_score}`);
  $('#drawerMeta').textContent = bits.join(' · ');

  const body = proxyImages((it.body || '').trim());
  $('#drawerBody').innerHTML = body
    ? `<div class="rich">${body}</div>`
    : `<p style="color:#8b8b85">这条没有正文内容，可在雨课堂里查看。</p>`;

  $('#drawerActions').classList.remove('stacked');
  const acts = [];
  if (it.docs && it.docs.length) acts.push(`<button class="btn primary" id="actOpen">查看课件（${it.pdf_pages} 页）</button>`);
  const dl = (it.docs || []).filter(d => d.pdf_url);
  if (dl.length === 1) {
    acts.push(`<a class="btn" href="${dl[0].pdf_url}" download>下载 PDF · ${dl[0].pdf_mb} MB</a>`);
  } else if (dl.length > 1) {
    dl.forEach((d, i) => acts.push(
      `<a class="btn" href="${d.pdf_url}" download title="${esc(d.title || '')}">下载 PDF ${i + 1}${d.title ? ' · ' + esc(d.title).slice(0, 14) : ''}</a>`));
  }
  if (it.url) acts.push(`<a class="btn" href="${esc(it.url)}" target="_blank" rel="noopener">在雨课堂打开</a>`);
  $('#drawerActions').innerHTML = acts.join('');
  const b = $('#actOpen');
  if (b) b.onclick = () => { closeDrawer(); openViewer(it); };
  $('#drawer').hidden = false;
  $('#backdrop').hidden = false;
}

/* ============================================================
   微信文件详情
   ============================================================ */
async function openWx(id) {
  const f = await api('/api/wx/file/' + id);
  const e = EXTS[f.ext] || { t: (f.ext || '?').toUpperCase(), c: '#6b7280' };
  const badge = $('#drawerBadge');
  badge.textContent = e.t;
  badge.style.setProperty('--c', e.c);
  badge.style.setProperty('--c-soft', rgba(e.c, .12));

  $('#drawerTitle').textContent = f.name;
  const bits = [mb(f.size), f.mtime + ' 接收', f.category];
  if (f.ver_n > 1) bits.push(`同名 ${f.ver_n} 版`);
  $('#drawerMeta').textContent = bits.join(' · ');

  // 预览区
  let pv = '';
  if (f.kind === 'pdf' && f.url) {
    pv = `<iframe class="pv-frame" src="${f.url}#view=FitH"></iframe>`;
  } else if (f.kind === 'image' && f.url) {
    pv = `<img class="pv-img" src="${f.url}" alt="">`;
  } else if (f.preview) {
    pv = `<div class="pv-cap">${f.kind === 'office' ? '正文摘要（未排版）' : '内容预览'}</div>
          <pre class="pv-text">${esc(f.preview)}</pre>`;
  } else if (f.kind === 'media') {
    pv = `<p class="pv-hint">音视频不提供在线预览。</p>`;
  } else {
    pv = `<p class="pv-hint">这类格式（.${esc(f.ext)}）无法在线预览。</p>`;
  }

  // 同名版本 / 重复副本
  let extra = '';
  const sibs = (f.siblings || []).filter(s2 => s2.id !== f.id);
  const dups = (f.dups || []).filter(x => x.id !== f.id && !sibs.some(s2 => s2.id === x.id));
  if (sibs.length) {
    extra += `<div class="pv-cap">同名文件（${sibs.length}）</div><ul class="mini-list">` +
      sibs.map(s2 => `<li data-id="${s2.id}"><span>${esc(s2.name)}</span>
        <em>${mb(s2.size)} · ${esc(s2.mtime)}</em></li>`).join('') + `</ul>`;
  }
  if (dups.length) {
    extra += `<div class="pv-cap">内容完全相同的副本（${dups.length}）</div><ul class="mini-list">` +
      dups.map(s2 => `<li data-id="${s2.id}"><span>${esc(s2.name)}</span>
        <em>${esc(s2.month)}</em></li>`).join('') + `</ul>`;
  }

  $('#drawerBody').innerHTML = pv + extra;
  $('#drawerBody').querySelectorAll('.mini-list li').forEach(li =>
    li.onclick = () => openWx(+li.dataset.id));

  if (IS_STATIC) {
    // 静态站：原件不上传，归类也无处可写，只做说明
    $('#drawerActions').classList.remove('stacked');
    $('#drawerActions').innerHTML =
      `<p class="act-hint">原件保存在本机微信目录（${mb(f.size)}），站点只提供索引与摘要。</p>`;
  } else {
    wxPicked = f.course;
    const opts = ['未分类', ...wxCourses, '团学通知', '学科竞赛', '其他']
      .filter((v, i, a) => a.indexOf(v) === i);
    $('#drawerActions').classList.add('stacked');
    $('#drawerActions').innerHTML = `
      <div class="assign">
        <label>归到课程</label>
        <select id="wxSel">${opts.map(o =>
          `<option value="${esc(o)}" ${o === f.course ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>
        <button class="btn primary" id="wxSave">保存</button>
      </div>
      <div class="act-row">
        <a class="btn primary" href="${f.download}">下载原文件</a>
        <span class="act-hint">${f.sensitive ? '⚠ 含个人信息，确认后再分享' : '整份文件（不是预览）'}</span>
      </div>`;
    $('#wxSel').onchange = e2 => { wxPicked = e2.target.value; };
    $('#wxSave').onclick = async () => {
      const r = await fetch(`/api/wx/file/${f.id}/course`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ course: wxPicked }),
      });
      if (r.ok) {
        $('#wxSave').textContent = '已保存';
        setTimeout(async () => { closeDrawer(); await loadBootstrap(); load(); }, 500);
      }
    };
  }

  $('#drawer').hidden = false;
  $('#backdrop').hidden = false;
}

const closeDrawer = () => {
  $('#drawer').hidden = true;
  $('#backdrop').hidden = true;
};

/* ============================================================
   课件查看器
   ============================================================ */
let v = { slides: [], i: 0, doc: 0, item: null };
let current = null;

function openViewer(it, docIndex) {
  v.item = it;
  v.doc = Math.max(0, docIndex || 0);
  v.i = 0;
  $('#viewer').hidden = false;
  document.body.style.overflow = 'hidden';
  paintViewer();
}

function paintViewer() {
  const it = v.item;
  const doc = it.docs[v.doc];
  $('#vTitle').textContent = it.title;
  $('#vMeta').textContent = [it.course, doc.title, doc.page_count + ' 页'].filter(Boolean).join(' · ');
  $('#vDownload').onclick = () => {
    if (!doc.pdf_url) return;
    const a = document.createElement('a');
    a.href = doc.pdf_url;
    a.download = `${it.course} · ${doc.title || it.title}.pdf`;
    document.body.appendChild(a); a.click(); a.remove();
  };
  $('#vDownload').style.display = doc.pdf_url ? '' : 'none';
  $('#vDownload').textContent = doc.pdf_mb ? `下载 PDF · ${doc.pdf_mb} MB` : '下载 PDF';
  $('#vRaw').onclick = () => it.url && window.open(it.url, '_blank');
  $('#vRaw').style.display = it.url ? '' : 'none';

  // 多份课件时给切换按钮
  const picker = $('#vDeckPicker');
  if (it.docs.length > 1) {
    picker.innerHTML = it.docs.map((d, k) =>
      `<button data-k="${k}" class="${k === v.doc ? 'on' : ''}">${esc(d.title || ('课件 ' + (k + 1)))}</button>`).join('');
    picker.querySelectorAll('button').forEach(b => b.onclick = () => {
      v.doc = +b.dataset.k; v.i = 0; paintViewer();
    });
  } else {
    picker.innerHTML = '';
  }

  v.slides = doc.slides || [];
  $('#vTotal').textContent = doc.page_count || v.slides.length;
  $('#vThumbs').innerHTML = v.slides.map((u, k) =>
    `<img src="${u}" data-k="${k}" loading="lazy" alt="第${k + 1}页">`).join('');
  $('#vThumbs').querySelectorAll('img').forEach(img => img.onclick = () => go(+img.dataset.k));

  if (!v.slides.length) {
    // 没有逐页图片：退化成 PDF 内嵌
    let fr = document.getElementById('vFrame');
    if (!fr) {
      fr = document.createElement('iframe');
      fr.id = 'vFrame';
      fr.style.cssText = 'width:100%;height:100%;border:0;border-radius:8px;background:#fff';
      $('#stage').appendChild(fr);
    }
    fr.src = doc.pdf_url || '';
    fr.style.display = '';
    $('#vImg').style.display = 'none';
    $('#vPrev').style.display = 'none';
    $('#vNext').style.display = 'none';
    $('#vLoading').style.display = 'none';
    return;
  }
  const fr = document.getElementById('vFrame');
  if (fr) fr.style.display = 'none';
  $('#vImg').style.display = '';
  $('#vPrev').style.display = '';
  $('#vNext').style.display = '';
  go(0);
}

function go(k) {
  const n = v.slides.length;
  if (!n) return;
  v.i = Math.max(0, Math.min(n - 1, k));
  const img = $('#vImg');
  $('#vLoading').style.display = '';
  img.onload = () => { $('#vLoading').style.display = 'none'; };
  img.onerror = () => { $('#vLoading').textContent = '这一页加载失败'; };
  img.src = v.slides[v.i];
  $('#vCur').textContent = v.i + 1;
  $('#vPrev').disabled = v.i === 0;
  $('#vNext').disabled = v.i === n - 1;
  const thumbs = $('#vThumbs').querySelectorAll('img');
  thumbs.forEach((t, k2) => t.classList.toggle('on', k2 === v.i));
  const act = thumbs[v.i];
  if (act) act.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  [v.i + 1, v.i - 1].forEach(j => { if (v.slides[j]) new Image().src = v.slides[j]; });
}

const closeViewer = () => {
  $('#viewer').hidden = true;
  document.body.style.overflow = '';
};

/* ============================================================
   来源切换（雨课堂 / 微信群）
   ============================================================ */
const SORT_OPTS = {
  ykt: [['recent', '按发布时间'], ['course', '按课程'], ['pages', '按课件页数']],
  wx:  [['recent', '按接收时间'], ['name', '按文件名'], ['size', '按体积'], ['course', '按课程']],
};

function syncSrc(src) {
  state.src = src;
  state.q = ''; state.course = ''; state.cat = ''; state.page = 1;
  $('#yktOpts').hidden = src !== 'ykt';
  $('#wxOpts').hidden = src !== 'wx';
  $('#sortSel').innerHTML = SORT_OPTS[src]
    .map(([k, t]) => `<option value="${k}">${t}</option>`).join('');
  state.sort = SORT_OPTS[src][0][0];
  $('#sortSel').value = state.sort;
  closeDrawer();
}

/* ============================================================
   事件
   ============================================================ */
function resetAndLoad() { state.page = 1; load(); }

let timer;
$('#q').addEventListener('input', e => {
  clearTimeout(timer);
  timer = setTimeout(() => {
    const val = e.target.value.trim();
    if (state.route === 'home') {
      // 首页搜索没有列表可筛，带到雨课堂页
      if (!val) return;
      state.pendingQ = val;
      location.hash = '#/yuketang';
      return;
    }
    if (state.route === 'library') {
      state.libQ = val; state.libPage = 1; paintLib();
      return;
    }
    state.q = val; resetAndLoad();
  }, 220);
});

$('#onlyDeck').addEventListener('change', e => { state.deck = e.target.checked; resetAndLoad(); });
['wxUnknown', 'wxDup', 'wxSens'].forEach(id => {
  const el = document.getElementById(id);
  el.addEventListener('change', e => { state[id] = e.target.checked; resetAndLoad(); });
});
$('#sortSel').addEventListener('change', e => { state.sort = e.target.value; resetAndLoad(); });

/* 列表页排版切换：只换容器 class，不重新请求数据 */
function paintViewSwitch() {
  $$('#viewSwitch button').forEach(b =>
    b.classList.toggle('on', b.dataset.view === state.view));
}
$$('#viewSwitch button').forEach(b => {
  b.onclick = () => {
    if (state.view === b.dataset.view) return;
    state.view = b.dataset.view;
    paintViewSwitch();
    savePref();
    state.src === 'wx' ? renderWx() : render();
  };
});

$('#perSel').value = String(state.per);
$('#perSel').addEventListener('change', e => {
  state.per = +e.target.value;
  state.page = 1;
  savePref();
  state.src === 'wx' ? renderWx() : render();
});

/* 资料库的筛选与排版 */
$('#libCourse').addEventListener('change', e => {
  state.libCourse = e.target.value; state.libPage = 1; paintLib();
});
$('#libSort').addEventListener('change', e => {
  state.libSort = e.target.value; state.libPage = 1; paintLib();
});
$$('#libViewSwitch button').forEach(b => {
  b.onclick = () => {
    if (state.libView === b.dataset.view) return;
    state.libView = b.dataset.view;
    $$('#libViewSwitch button').forEach(x => x.classList.toggle('on', x === b));
    savePref();
    paintLib();
  };
});
$('#libList').addEventListener('click', e => {
  // 下载链接自己走，其余点击都当作“查看”
  if (e.target.closest('a')) return;
  const card = e.target.closest('.lib-card');
  if (!card) return;
  const x = LIB_SLICE[+card.dataset.i];
  if (x) openCoursewareById(x.item_id, x.id);
});

/* 键盘：/ 聚焦搜索、Esc 关闭、方向键翻页 */
document.addEventListener('keydown', e => {
  if (e.key === '/' && document.activeElement !== $('#q')) {
    e.preventDefault();
    $('#q').focus();
    $('#q').select();
    return;
  }
  if (e.key === 'Escape') { closeViewer(); closeDrawer(); }
  if ($('#viewer').hidden) return;
  if (e.key === 'ArrowLeft') { e.preventDefault(); go(v.i - 1); }
  if (e.key === 'ArrowRight') { e.preventDefault(); go(v.i + 1); }
});

$('#drawerClose').onclick = closeDrawer;
$('#backdrop').onclick = closeDrawer;
$('#vClose').onclick = closeViewer;
$('#vPrev').onclick = () => go(v.i - 1);
$('#vNext').onclick = () => go(v.i + 1);

/* 启动 */
paintViewSwitch();
$$('#libViewSwitch button').forEach(b =>
  b.classList.toggle('on', b.dataset.view === state.libView));
loadCounts();
window.addEventListener('hashchange', applyRoute);
applyRoute();
