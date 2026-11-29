'use strict';
/* 静态站适配层：把 /api/* 请求换成 data/*.json，并在本地完成筛选。
   放在 app.js 之前加载，app.js 本身一行没改。 */
(function () {
  const realFetch = window.fetch.bind(window);
  const getJSON = async (p) => (await realFetch(p, { cache: 'no-cache' })).json();

  let bootstrap = null, items = null, detail = null;
  const boot = () => bootstrap || (bootstrap = getJSON('data/bootstrap.json'));
  const list = () => items || (items = getJSON('data/items.json'));
  const det = () => detail || (detail = getJSON('data/detail.json'));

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
    const limit = Math.min(+(u.searchParams.get('limit') || 200), 500);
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

  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    let u = null;
    try { u = new URL(url, location.href); } catch (e) { /* 相对路径交给真实 fetch */ }
    if (!u || u.origin !== location.origin) return realFetch(input, init);
    const p = u.pathname;

    if (p === '/api/bootstrap') return json(await boot());
    if (p === '/api/items') return json(await pickItems(u));
    if (p.startsWith('/api/item/')) {
      const d = (await det())[p.slice('/api/item/'.length)];
      return d ? json(d) : new Response('{}', { status: 404 });
    }
    // 静态站没有后端能力，这些接口一律返回空，避免界面报错
    if (p === '/api/wx/bootstrap') return json({ total: {}, courses: [], categories: [], catalog: [] });
    if (p === '/api/wx/files') return json({ count: 0, files: [] });
    return realFetch(input, init);
  };

  function json(obj, status) {
    return Promise.resolve(new Response(JSON.stringify(obj), {
      status: status || 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    }));
  }
})();
