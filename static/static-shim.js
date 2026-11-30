'use strict';
/* 静态站适配层：把 /api/* 请求换成 data/*.json，并在本地完成筛选。
   放在 app.js 之前加载。 */
(function () {
  window.__STATIC_SITE__ = true;   /* 告诉 app.js：没有后端，归类等写操作要隐藏 */
  const realFetch = window.fetch.bind(window);
  const getJSON = async (p) => (await realFetch(p, { cache: 'no-cache' })).json();

  let bootstrap = null, items = null, detail = null, courseware = null, wxFile = null;
  const boot = () => bootstrap || (bootstrap = getJSON('data/bootstrap.json'));
  const list = () => items || (items = getJSON('data/items.json'));
  const det = () => detail || (detail = getJSON('data/detail.json'));
  const cw = () => courseware || (courseware = getJSON('data/courseware.json'));
  const wxd = () => wxFile || (wxFile = getJSON('data/wx.json'));

  const LABEL2CAT = { '公告': 'notice', '作业': 'homework', '考试': 'exam',
                      '资料': 'material', '课件': 'lesson', '课堂': 'lesson' };

  async function pickItems(u) {
    const all = await list();
    const qs = (u.searchParams.get('q') || '').trim();
    let cat = (u.searchParams.get('cat') || '').trim();
    const course = (u.searchParams.get('course') || '').trim();
    let q = qs;
    if (!cat && LABEL2CAT[qs]) { cat = LABEL2CAT[qs]; q = ''; }
    const deck = u.searchParams.get('deck') === '1';
    const limit = Math.min(+(u.searchParams.get('limit') || 500), 800);
    const low = q.toLowerCase();
    let out = all.filter(it => {
      if (course && it.course !== course) return false;
      if (cat && it.category !== cat) return false;
      if (deck && !it.has_deck) return false;
      if (low) {
        const hay = [it.title, it.excerpt, it.course, it.subtype]
          .map(x => String(x || '').toLowerCase()).join(' ');
        if (!hay.includes(low)) return false;
      }
      return true;
    });
    out = out.slice(0, limit);
    return { count: out.length, items: out };
  }

  const KIND = (ext) => {
    if (ext === 'pdf') return 'pdf';
    if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp'].includes(ext)) return 'image';
    if (['mp4', 'mov', 'm4a', 'mp3', 'wav', 'avi', 'mkv'].includes(ext)) return 'media';
    if (['doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'csv', 'txt', 'md'].includes(ext))
      return 'office';
    return 'other';
  };

  async function pickWx(u) {
    const d = await wxd();
    const q = (u.searchParams.get('q') || '').trim().toLowerCase();
    const cat = (u.searchParams.get('cat') || '').trim();
    const course = (u.searchParams.get('course') || '').trim();
    const unknown = u.searchParams.get('unknown') === '1';
    const dup = u.searchParams.get('dup') === '1';
    const sens = u.searchParams.get('sens') === '1';
    const sort = u.searchParams.get('sort') || 'recent';
    let out = d.files.filter(f => {
      if (cat && f.category !== cat) return false;
      if (course && f.course !== course) return false;
      if (unknown && f.course !== '未分类') return false;
      if (dup && !f.is_dup) return false;
      if (sens && !f.sensitive) return false;
      if (q) {
        const hay = [f.name, f.preview, f.course, f.category]
          .map(x => String(x || '').toLowerCase()).join(' ');
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    if (sort === 'name') out = out.slice().sort((a, b) => a.name.localeCompare(b.name, 'zh'));
    else if (sort === 'size') out = out.slice().sort((a, b) => (b.size || 0) - (a.size || 0));
    else if (sort === 'course') out = out.slice().sort((a, b) =>
      String(a.course).localeCompare(String(b.course), 'zh'));
    return { count: out.length, files: out };
  }

  async function wxOne(id) {
    const d = await wxd();
    const f = d.files.find(x => String(x.id) === String(id));
    if (!f) return null;
    const sibs = d.files.filter(x => x.id !== f.id && x.norm === f.norm);
    const dups = d.files.filter(x => x.id !== f.id && x.is_dup &&
      (x.dup_of === f.id || x.norm === f.norm));
    return Object.assign({}, f, {
      kind: KIND(f.ext), url: null, download: null,
      preview: f.preview || '', siblings: sibs, dups: dups,
    });
  }

  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    let u = null;
    try { u = new URL(url, location.href); } catch (e) { /* 相对路径交给真实 fetch */ }
    if (!u || u.origin !== location.origin) return realFetch(input, init);
    const p = u.pathname;

    if (p === '/api/bootstrap') return json(await boot());
    if (p === '/api/items') return json(await pickItems(u));
    if (p === '/api/courseware') return json({ courseware: await cw() });
    if (p.startsWith('/api/item/')) {
      const d = (await det())[p.slice('/api/item/'.length)];
      return d ? json(d) : new Response('{}', { status: 404 });
    }
    if (p === '/api/wx/bootstrap') {
      const d = await wxd();
      return json({ total: d.total, courses: d.courses,
                    categories: d.categories, catalog: [] });
    }
    if (p === '/api/wx/files') return json(await pickWx(u));
    if (p.startsWith('/api/wx/file/')) {
      const f = await wxOne(p.slice('/api/wx/file/'.length));
      return f ? json(f) : new Response('{}', { status: 404 });
    }
    // 归类提交在静态站上无处可写，直接当作成功，避免界面卡住
    if (/^\/api\/wx\/file\/\d+\/course$/.test(p)) return json({ ok: false, readonly: true });
    return realFetch(input, init);
  };

  function json(obj, status) {
    return Promise.resolve(new Response(JSON.stringify(obj), {
      status: status || 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    }));
  }
})();
