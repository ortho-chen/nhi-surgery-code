// GET /api/codes?scope=surgery|all&d=YYYYMMDD
// 向健保署開放資料抓「醫療服務給付項目及支付標準」CSV，轉成 App 用 JSON。
// d 只用來讓 Vercel CDN 每天換一次快取（每天第一次查詢時自動向健保署更新）。
'use strict';
const { NHI_CSV_URL, taiwanToday, build, decode } = require('../lib/nhi.js');
const meta = require('../data/catmap.json');

let memo = null; // 同一個執行個體內重複使用：{ day, at, text }
const MIN_ITEMS = { surgery: 1000, all: 3000 };

async function fetchCSV(day) {
  if (memo && memo.day === day && Date.now() - memo.at < 6 * 3600e3) return memo;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const r = await fetch(NHI_CSV_URL, {
      signal: ctrl.signal,
      headers: { 'user-agent': 'Mozilla/5.0 (surgery-code-lookup; +vercel)', accept: 'text/csv,*/*' }
    });
    if (!r.ok) throw new Error('健保署回應 HTTP ' + r.status);
    const text = decode(await r.arrayBuffer());
    memo = { day, at: Date.now(), text };
    return memo;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = async (req, res) => {
  const q = new URL(req.url, 'http://localhost').searchParams;
  const scope = q.get('scope') === 'all' ? 'all' : 'surgery';
  const today = taiwanToday();
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const { text, at } = await fetchCSV(today);
    const out = build(text, meta, scope, today);
    if (out.items.length < MIN_ITEMS[scope]) throw new Error('資料筆數異常（' + out.items.length + '）');
    out.src = 'nhi';
    out.fetched = new Date(at).toISOString();
    // CDN 快取一天；過期後先回舊資料、背景再向健保署更新
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=86400, stale-while-revalidate=86400');
    res.status(200).send(JSON.stringify(out));
  } catch (err) {
    const raw = String((err && err.message) || err);
    const msg = err && err.name === 'AbortError' ? '健保署回應逾時'
      : /fetch failed|ECONN|ENOTFOUND|EAI_AGAIN/i.test(raw) ? '無法連線健保署（' + raw + '）' : raw;
    console.error('[codes]', scope, msg, err && err.cause ? String(err.cause) : '');
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=600');
    if (scope === 'surgery') {
      const snap = require('../data/snapshot.json');
      res.status(200).send(JSON.stringify(Object.assign({}, snap, { src: 'snapshot', err: msg })));
    } else {
      res.status(502).send(JSON.stringify({ error: msg }));
    }
  }
};
