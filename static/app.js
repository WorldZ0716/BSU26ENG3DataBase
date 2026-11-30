'use strict';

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

/* 视图偏好（localStorage）。旧键名带版本，避免结构变更时读到脏值 */
const PREF_KEY = 'classlib.ui.v1';
const VIEWS = ['grid', 'list', 'feature'];
const PERS = [12, 24, 48];

function readPref() {
  try {
    const o = JSON.parse(localStorage.getItem(PREF_KEY) || '{}');
    return {
      view: VIEWS.includes(o.view) ? o.view : 'grid',
      per: PERS.includes(o.per) ? o.per : 12,
    };
  } catch (e) { return { view: 'grid', per: 12 }; }
}
function savePref() {
  try { localStorage.setItem(PREF_KEY, JSON.stringify({ view: state.view, per: state.per })); }
  catch (e) { /* 隐私模式下写不了，忽略 */ }
}

const _pref = readPref();
const state = { src: 'ykt', q: '', course: '', cat: '', deck: false, sort: 'recent',
                items: [], wx: [], wxUnknown: false, wxDup: false, wxSens: false,
                view: _pref.view, per: _pref.per, page: 1 };

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');
const rgba = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`;
};
const mb = (b) => b >= 1048576 ? (b / 1048576).toFixed(b >= 10485760 ? 0 : 1) + ' MB'
                                : Math.max(1, Math.round(b / 1024)) + ' KB';

let wxCourses = [];
let wxPicked = '';           // 抽屉里待提交的课程

/* ---------------- 侧栏与统计 ---------------- */
async function loadBootstrap() {
  if (state.src === 'wx') return loadBootstrapWx();

  const d = await (await fetch('/api/bootstrap')).json();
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

  document.querySelectorAll('#catList li').forEach(li => li.onclick = () => setCat(li.dataset.cat));
  document.querySelectorAll('#courseList li').forEach(li => li.onclick = () => {
    const on = li.classList.contains('on');
    document.querySelectorAll('#courseList li').forEach(x => x.classList.remove('on'));
    state.course = on ? '' : li.dataset.course;
    if (!on) li.classList.add('on');
    state.page = 1;
    load();
  });
  $('#heroKicker').textContent = `北京体育大学 · 2026 秋 · ${d.courses.length} 门课`;
  renderHeroChips(d.categories);
}

const WXCATS = ['课件', '文档', '表格', '音视频', '压缩包', '图片', '其他'];
const WXCAT_COLOR = { '课件': '#c2410c', '文档': '#1d4ed8', '表格': '#15803d',
                      '音视频': '#0e7490', '压缩包': '#7c3aed', '图片': '#a16207',
                      '其他': '#6b7280' };

async function loadBootstrapWx() {
  const d = await (await fetch('/api/wx/bootstrap')).json();
  const t = d.total || {};
  const uniq = (t.n || 0) - (t.dups || 0);
  $('#brandSub').textContent = `微信群文件 · 来自本机微信缓存`;
  $('#stats').innerHTML = `
    <div><b>${uniq}</b><span>个文件</span></div>
    <div><b>${((t.sz || 0) / 1048576).toFixed(0)}</b><span>MB</span></div>
    <div><b>${t.unknown || 0}</b><span>待归类</span></div>`;

  // 下拉候选 = 雨课堂课程表 + 微信群已出现的归属（含非课程类）
  wxCourses = [...new Set([...(d.catalog || []),
                           ...d.courses.map(c => c.course)])]
                  .filter(c => c && c !== '未分类');

  const catCount = {};
  d.categories.forEach(c => catCount[c.category] = c.n);
  const all = d.categories.reduce((s, c) => s + c.n, 0);
  let html = `<li data-cat="" class="${state.cat ? '' : 'on'}"><span class="dot" style="background:#c9c8c2"></span>全部<span class="n">${all}</span></li>`;
  for (const k of WXCATS) {
    if (!catCount[k]) continue;
    html += `<li data-cat="${k}" class="${state.cat === k ? 'on' : ''}"><span class="dot" style="background:${WXCAT_COLOR[k]}"></span>${k}<span class="n">${catCount[k]}</span></li>`;
  }
  $('#catList').innerHTML = html;

  $('#courseList').innerHTML = d.courses.map(c =>
    `<li data-course="${esc(c.course)}" class="${state.course === c.course ? 'on' : ''}" title="${esc(c.course)} · ${c.n} 个文件"><span class="nm">${esc(c.course)}</span><span class="n">${c.n}</span></li>`
  ).join('');

  document.querySelectorAll('#catList li').forEach(li => li.onclick = () => setCat(li.dataset.cat));
  document.querySelectorAll('#courseList li').forEach(li => li.onclick = () => {
    const on = li.classList.contains('on');
    document.querySelectorAll('#courseList li').forEach(x => x.classList.remove('on'));
    state.course = on ? '' : li.dataset.course;
    if (!on) li.classList.add('on');
    state.page = 1;
    load();
  });
  $('#heroKicker').textContent = '微信群文件 · 来自本机微信缓存';
  renderHeroChips(d.categories, 'wx');
}

/* ---------------- 列表 ---------------- */
const sameTitle = (a, b) => String(a || '').replace(/\s+/g, '') === String(b || '').replace(/\s+/g, '');

function exLine(it) {
  if (it.excerpt) return it.excerpt;
  if (!it.doc_title) return '';
  // 课件名与课堂标题相同时不重复显示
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
/* 每页条数固定，超出后分页；第 1 页额外展示 Hero 与精选大卡，后续页为纯内容排版 */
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

function renderPager(pages, start, shown, total, unit) {
  const el = $('#pager');
  if (pages <= 1) { el.hidden = true; el.innerHTML = ''; return; }
  el.hidden = false;

  let h = `<button class="pg nav" data-p="${state.page - 1}" title="上一页"` +
          `${state.page === 1 ? ' disabled' : ''}>‹</button>`;
  for (const p of pageSeq(state.page, pages)) {
    h += p === '…' ? '<span class="gap">…</span>'
      : `<button class="pg${p === state.page ? ' on' : ''}" data-p="${p}">${p}</button>`;
  }
  h += `<button class="pg nav" data-p="${state.page + 1}" title="下一页"` +
       `${state.page === pages ? ' disabled' : ''}>›</button>`;
  h += `<span class="pg-info">第 ${start + 1}–${start + shown} ${unit}，共 ${total} ${unit}` +
       ` · 第 ${state.page} / ${pages} 页</span>`;

  el.innerHTML = h;
  el.querySelectorAll('.pg[data-p]').forEach(b => b.onclick = () => {
    const p = +b.dataset.p;
    if (p < 1 || p > pages || p === state.page) return;
    state.page = p;
    render();
    scrollToHead();
  });
}

function scrollToHead() {
  const el = $('.toolbar');
  if (!el) return;
  const y = el.getBoundingClientRect().top + window.scrollY - 74;
  window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
}

function render() {
  let items = [...state.items];
  if (state.sort === 'course') items.sort((a, b) => a.course.localeCompare(b.course, 'zh') || (b.published_at || '').localeCompare(a.published_at || ''));
  if (state.sort === 'pages') items.sort((a, b) => (b.pdf_pages || 0) - (a.pdf_pages || 0));

  const { slice, pages, start, total } = paginate(items);

  // 首页有 Hero，翻到后面收起，纵向空间全留给内容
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
      ${f.preview_head ? `<p class="ex">${esc(f.preview_head)}</p>` : ''}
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
  document.querySelectorAll('#catList li').forEach(x =>
    x.classList.toggle('on', (x.dataset.cat || '') === state.cat));
  document.querySelectorAll('#heroChips .hchip').forEach(x =>
    x.classList.toggle('on', (x.dataset.cat || '') === state.cat));
  load();
}

/* ---------------- 条目详情 ---------------- */
let current = null;

async function openItem(id) {
  const it = await (await fetch('/api/item/' + id)).json();
  current = it;
  if (it.docs && it.docs.length && it.docs[0].slides.length) return openViewer(it);
  if (it.docs && it.docs.length) return openViewer(it); // 只有 PDF 也能看
  openDrawer(it);
}

// 正文图片走服务端代理（雨课堂有防盗链）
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

/* ---------------- 微信文件详情 ---------------- */
async function openWx(id) {
  const f = await (await fetch('/api/wx/file/' + id)).json();
  const e = EXTS[f.ext] || { t: f.ext.toUpperCase(), c: '#6b7280' };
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
  if (f.kind === 'pdf') {
    pv = `<iframe class="pv-frame" src="${f.url}#view=FitH"></iframe>`;
  } else if (f.kind === 'image') {
    pv = `<img class="pv-img" src="${f.url}" alt="">`;
  } else if (f.preview) {
    pv = `<div class="pv-cap">${f.kind === 'office' ? '正文摘要（未排版）' : '内容预览'}</div>
          <pre class="pv-text">${esc(f.preview)}</pre>`;
  } else if (f.kind === 'media') {
    pv = `<p class="pv-hint">音视频不提供在线预览，下载后播放。</p>`;
  } else {
    pv = `<p class="pv-hint">这类格式（.${esc(f.ext)}）无法在线预览，下载后用对应软件打开。</p>`;
  }

  // 同名版本 / 重复副本（同一个文件只出现一次，先同名再副本）
  let extra = '';
  const seen = new Set([f.id]);
  const sibs = (f.siblings || []).filter(s2 => s2.id !== f.id);
  const dups = (f.dups || []).filter(x => x.id !== f.id && !sibs.some(s2 => s2.id === x.id));
  if (sibs.length) {
    extra += `<div class="pv-cap">同名文件（${sibs.length}）</div><ul class="mini-list">` +
      sibs.map(s2 => `<li data-id="${s2.id}"><span>${esc(s2.name)}</span>
        <em>${mb(s2.size)} · ${esc(s2.mtime)}</em></li>`).join('') + `</ul>`;
    sibs.forEach(s2 => seen.add(s2.id));
  }
  if (dups.length) {
    extra += `<div class="pv-cap">内容完全相同的副本（${dups.length}）</div><ul class="mini-list">` +
      dups.map(s2 => `<li data-id="${s2.id}"><span>${esc(s2.name)}</span>
        <em>${esc(s2.month)}</em></li>`).join('') + `</ul>`;
  }

  $('#drawerBody').innerHTML = pv + extra;
  $('#drawerBody').querySelectorAll('.mini-list li').forEach(li =>
    li.onclick = () => openWx(+li.dataset.id));

  // 归类控件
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

  $('#drawer').hidden = false;
  $('#backdrop').hidden = false;
}

const closeDrawer = () => {
  $('#drawer').hidden = true;
  $('#backdrop').hidden = true;
};

/* ---------------- 课件查看器 ---------------- */
let v = { slides: [], i: 0, doc: 0, item: null };

function openViewer(it) {
  v.item = it;
  v.doc = 0;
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
  // 预载前后各一页
  [v.i + 1, v.i - 1].forEach(j => { if (v.slides[j]) new Image().src = v.slides[j]; });
}

const closeViewer = () => {
  $('#viewer').hidden = true;
  document.body.style.overflow = '';
};

/* ---------------- 来源切换 ---------------- */
const SORT_OPTS = {
  ykt: [['recent', '按发布时间'], ['course', '按课程'], ['pages', '按课件页数']],
  wx:  [['recent', '按接收时间'], ['name', '按文件名'], ['size', '按体积'], ['course', '按课程']],
};
const PLACEHOLDER = {
  ykt: '搜索标题、正文、课程…（公告、作业、考试、课件都能搜）',
  wx:  '搜索文件名或文件内容…（Word / PPT / Excel / PDF 正文都能搜）',
};

function switchSrc(src) {
  if (state.src === src) return;
  state.src = src;
  state.q = ''; state.course = ''; state.cat = ''; state.page = 1;
  $('#q').value = '';
  document.querySelectorAll('#srcSwitch button').forEach(b =>
    b.classList.toggle('on', b.dataset.src === src));
  $('#yktOpts').hidden = src !== 'ykt';
  $('#wxOpts').hidden = src !== 'wx';
  $('#sortSel').innerHTML = SORT_OPTS[src].map(([k, t]) => `<option value="${k}">${t}</option>`).join('');
  state.sort = SORT_OPTS[src][0][0];
  $('#q').placeholder = PLACEHOLDER[src];
  closeDrawer();
  document.querySelector('.layout').classList.toggle('wxmode', src === 'wx');
  loadBootstrap().then(load);
}

/* ---------------- 事件 ---------------- */
/* 任何筛选条件变化都回到第 1 页，避免停在不存在的页码上 */
function resetAndLoad() { state.page = 1; load(); }

let timer;
$('#q').addEventListener('input', e => {
  clearTimeout(timer);
  timer = setTimeout(() => { state.q = e.target.value.trim(); resetAndLoad(); }, 220);
});
$('#onlyDeck').addEventListener('change', e => { state.deck = e.target.checked; resetAndLoad(); });
['wxUnknown', 'wxDup', 'wxSens'].forEach(id => {
  const el = document.getElementById(id);
  el.addEventListener('change', e => { state[id] = e.target.checked; resetAndLoad(); });
});
$('#sortSel').addEventListener('change', e => { state.sort = e.target.value; resetAndLoad(); });

/* 排版切换：仅换容器 class 不重新请数据；首条精选卡随视图变化，重绘一次 */
function paintViewSwitch() {
  document.querySelectorAll('#viewSwitch button').forEach(b =>
    b.classList.toggle('on', b.dataset.view === state.view));
}
document.querySelectorAll('#viewSwitch button').forEach(b => {
  b.onclick = () => {
    if (state.view === b.dataset.view) return;
    state.view = b.dataset.view;
    paintViewSwitch();
    savePref();
    state.src === 'wx' ? renderWx() : render();
  };
});
paintViewSwitch();

$('#perSel').value = String(state.per);
$('#perSel').addEventListener('change', e => {
  state.per = +e.target.value;
  state.page = 1;
  savePref();
  state.src === 'wx' ? renderWx() : render();
});

/* “/” 聚焦搜索（顶栏有提示键） */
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

document.querySelectorAll('#srcSwitch button').forEach(b =>
  b.onclick = () => switchSrc(b.dataset.src));
$('#drawerClose').onclick = closeDrawer;
$('#backdrop').onclick = closeDrawer;
$('#vClose').onclick = closeViewer;
$('#vPrev').onclick = () => go(v.i - 1);
$('#vNext').onclick = () => go(v.i + 1);

loadBootstrap().then(load);
