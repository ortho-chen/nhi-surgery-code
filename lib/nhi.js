/* 健保署「醫療服務給付項目及支付標準」開放資料 → App 用 JSON
 * 資料來源：https://info.nhi.gov.tw/api/iode0000s01/Dataset?rId=A21030000I-D20021-001
 * 欄位：診療項目代碼,健保支付點數,生效起日,生效迄日,英文項目名稱,中文項目名稱,備註
 */
'use strict';

const NHI_CSV_URL = (typeof process !== 'undefined' && process.env && process.env.NHI_CSV_URL) ||
  'https://info.nhi.gov.tw/api/iode0000s01/Dataset?rId=A21030000I-D20021-001';

// 台灣日期 YYYYMMDD
function taiwanToday(now) {
  const d = new Date((now || Date.now()) + 8 * 3600e3);
  return d.toISOString().slice(0, 10).replace(/-/g, '');
}

function addDays(ymd, n) {
  const d = new Date(Date.UTC(+ymd.slice(0, 4), +ymd.slice(4, 6) - 1, +ymd.slice(6, 8)) + n * 864e5);
  return d.toISOString().slice(0, 10).replace(/-/g, '');
}

// RFC 4180 CSV（處理引號、逗號、換行）
function parseCSV(text) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const rows = [];
  let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else q = false;
      } else field += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += ch;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}

const clean = s => (s || '').replace(/\t/g, '').replace(/[ \u3000]{2,}/g, ' ').trim();

// 手術（第二部第二章第七節）代碼：5 碼數字 + 1 碼英文，62001–88999
function isSurgery(code) {
  const m = /^(\d{5})[A-Z]$/.exec(code);
  if (!m) return false;
  const n = +m[1];
  return n >= 62000 && n <= 88999;
}

// 未知代碼 → 依數字最接近的已知代碼歸類
function makeNearest(map) {
  const known = Object.keys(map).filter(c => /^\d{5}[A-Z]$/.test(c)).map(c => [+c.slice(0, 5), map[c]]).sort((a, b) => a[0] - b[0]);
  const alpha = Object.keys(map).filter(c => !/^\d/.test(c));
  return code => {
    if (code in map) return map[code];
    if (/^\d{5}[A-Z]$/.test(code) && known.length) {
      const n = +code.slice(0, 5);
      let lo = 0, hi = known.length - 1;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (known[mid][0] < n) lo = mid + 1; else hi = mid; }
      const a = known[Math.max(0, lo - 1)], b = known[lo];
      return Math.abs(a[0] - n) <= Math.abs(b[0] - n) ? a[1] : b[1];
    }
    const pre = (code.match(/^[A-Z]+/) || [''])[0];
    if (pre) {
      const same = c => c.startsWith(pre) && /^\d/.test(c.slice(pre.length));
      const hit = alpha.find(c => same(c) && c.length === code.length);
      if (hit) return map[hit];
    }
    return -1;
  };
}

// 適用層級 bitmask：基層1 地區2 區域4 醫中8；未知時依代碼末碼推定
function levelOf(code, lvMap) {
  if (lvMap && code in lvMap) return [lvMap[code], 0];
  const s = /^\d{5}[A-Z]$/.test(code) ? code.slice(-1) : '';
  return [{ C: 15, B: 14, A: 12, K: 8 }[s] || 0, 1];   // 1 = 依末碼推定
}

/**
 * @param {string} text   CSV 原文
 * @param {object} meta   catmap.json 內容 { cats, s, secs, a, l }
 * @param {string} scope  'surgery' | 'all'
 * @param {string} today  YYYYMMDD（台灣日期）
 */
function build(text, meta, scope, today) {
  const rows = parseCSV(text);
  const head = rows.shift().map(h => h.replace(/\s/g, ''));
  const col = k => head.findIndex(h => h.includes(k));
  const I = { c: col('代碼'), p: col('點數'), f: col('起日'), t: col('迄日'), en: col('英文'), zh: col('中文'), note: col('備註') };
  for (const [k, v] of Object.entries(I)) if (v < 0) throw new Error('CSV 欄位改變，找不到：' + k);

  const keepFrom = addDays(today, -400); // 保留一年多內結束的舊點數，供「原點數」顯示
  const by = new Map();
  for (const r of rows) {
    const c = (r[I.c] || '').trim().toUpperCase();
    if (!c) continue;
    if (scope === 'surgery' && !isSurgery(c)) continue;
    const f = (r[I.f] || '').trim(), t = (r[I.t] || '').trim() || '29991231';
    if (!/^\d{8}$/.test(f)) continue;
    if (!by.has(c)) by.set(c, []);
    by.get(c).push({ p: (r[I.p] || '').trim(), f, t, en: clean(r[I.en]), zh: clean(r[I.zh]), note: clean(r[I.note]) });
  }

  const catOf = makeNearest(scope === 'surgery' ? meta.s : meta.a);
  const items = [];
  for (const [c, list] of by) {
    list.sort((a, b) => a.f.localeCompare(b.f));
    if (!list.some(x => x.t >= today)) continue;          // 已停止給付
    const per = list.filter(x => x.t >= keepFrom);
    const latest = per[per.length - 1];
    let lastNote = null;
    const [l, li] = levelOf(c, meta.l);
    items.push({
      c,
      n: latest.zh || per.find(x => x.zh)?.zh || '',
      e: latest.en || per.find(x => x.en)?.en || '',
      k: catOf(c),
      l, li,
      per: per.map(x => { const nt = x.note === lastNote ? 0 : x.note; lastNote = x.note; return [x.p, x.f, x.t, nt]; })
    });
  }
  items.sort((a, b) => a.c.localeCompare(b.c));
  return { v: 1, scope, today, cats: scope === 'surgery' ? meta.cats : meta.secs, items };
}

// 健保署目前提供 UTF-8（含 BOM）；若日後改成 Big5 也能讀
function decode(buf) {
  const u8 = new Uint8Array(buf);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(u8); }
  catch (e) { return new TextDecoder('big5').decode(u8); }
}

if (typeof module !== 'undefined') module.exports = { NHI_CSV_URL, taiwanToday, parseCSV, build, isSurgery, decode };
