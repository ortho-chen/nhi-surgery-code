// 每日排程（vercel.json crons）：台灣時間早上主動向健保署更新，並預先建立當天快取。
'use strict';
const { taiwanToday } = require('../lib/nhi.js');

module.exports = async (req, res) => {
  if (process.env.CRON_SECRET && req.headers.authorization !== 'Bearer ' + process.env.CRON_SECRET) {
    return res.status(401).json({ error: 'unauthorized' });
  }
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const day = taiwanToday();
  const results = {};
  for (const scope of ['surgery', 'all']) {
    const t0 = Date.now();
    try {
      const r = await fetch(`https://${host}/api/codes?scope=${scope}&d=${day}`);
      const j = await r.json();
      results[scope] = { status: r.status, src: j.src, items: j.items ? j.items.length : 0, err: j.err || j.error, ms: Date.now() - t0 };
    } catch (e) {
      results[scope] = { error: String(e), ms: Date.now() - t0 };
    }
  }
  console.log('[warm]', day, JSON.stringify(results));
  res.status(200).json({ day, results });
};
