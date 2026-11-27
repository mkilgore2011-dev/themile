// Vercel serverless function: live Miracle Mile river flow and North Platte
// reservoir levels from the Bureau of Reclamation's Hydromet system.
//
//   KOWY  North Platte River below Kortes Reservoir (the Miracle Mile)
//   KORR  Kortes Reservoir     SEMR  Seminoe Reservoir     PATR  Pathfinder Reservoir
//
// Real-time "dayfile" values come every 15 minutes; if those are unavailable
// it falls back to the daily archive. No key is needed.

const HOSTS = ['https://www.usbr.gov/gp-bin', 'https://www.usbr.gov/gpbin'];
const DAY_PARAMS = ['KOWY Q', 'KOWY GH', 'KORR FB', 'KORR AF', 'KORR AF_I', 'SEMR FB', 'SEMR AF', 'SEMR AF_I', 'PATR FB', 'PATR AF', 'PATR AF_I'];
const ARC_PARAMS = ['KOWY QD', 'KOWY GD', 'KORR FB', 'KORR AF', 'SEMR FB', 'SEMR AF', 'PATR FB', 'PATR AF'];
const MISSING = v => v == null || !isFinite(v) || Math.abs(v - 998877) < 1;
const key = s => String(s).toUpperCase().replace(/[^A-Z0-9]/g, '');

function denverDate(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86400000);
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Denver', year: 'numeric', month: 'numeric', day: 'numeric' })
    .formatToParts(d).map(x => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day };
}

function parseTable(text) {
  const lines = text.replace(/<[^>]*>/g, '\n').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const hi = lines.findIndex(l => /DATE/i.test(l) && /,/.test(l));
  if (hi < 0) return null;
  const head = lines[hi].split(',').map(key);
  const rows = [];
  for (const l of lines.slice(hi + 1)) {
    const c = l.split(',').map(s => s.trim());
    const t = Date.parse(c[0]);
    if (!isFinite(t)) continue;
    const r = { t };
    head.forEach((h, i) => { if (i > 0) { const v = parseFloat(c[i]); r[h] = MISSING(v) ? null : v; } });
    rows.push(r);
  }
  return rows.length ? rows : null;
}

async function getTable(script, params, from, to) {
  const q = `parameter=${params.map(encodeURIComponent).join(',')}&syer=${from.y}&smnth=${from.m}&sdy=${from.d}&eyer=${to.y}&emnth=${to.m}&edy=${to.d}&format=2`;
  for (const h of HOSTS) {
    try {
      const r = await fetch(`${h}/${script}?${q}`, { signal: AbortSignal.timeout(9000), headers: { accept: 'text/csv,text/plain,*/*' } });
      if (!r.ok) continue;
      const rows = parseTable(await r.text());
      if (rows) return rows;
    } catch (e) { /* try the next host */ }
  }
  return null;
}

// latest non-missing value of a column, and the value about 24 hours before it
function latest(rows, col, dayAgoMs = 86400000) {
  const k = key(col);
  for (let i = rows.length - 1; i >= 0; i--) {
    if (rows[i][k] != null) {
      const t = rows[i].t, target = t - dayAgoMs;
      let prev = null;
      for (const r of rows) if (r[k] != null && r.t <= target) prev = r[k];
      return { v: rows[i][k], t, prev };
    }
  }
  return null;
}
const first = (...xs) => xs.find(x => x && x.v != null) || null;

module.exports = async (req, res) => {
  let rows = await getTable('webdaycsv.pl', DAY_PARAMS, denverDate(-1), denverDate(0));
  let kind = 'realtime';
  let q, gh, pool, res3;
  if (rows) {
    q = latest(rows, 'KOWY Q'); gh = latest(rows, 'KOWY GH'); pool = latest(rows, 'KORR FB');
    res3 = ['SEMR', 'KORR', 'PATR'].map(s => ({ af: first(latest(rows, `${s} AF`), latest(rows, `${s} AF_I`)), el: latest(rows, `${s} FB`) }));
  }
  if (!q) {
    const arc = await getTable('webarccsv.pl', ARC_PARAMS, denverDate(-6), denverDate(0));
    if (arc) {
      kind = 'daily';
      q = latest(arc, 'KOWY QD'); gh = gh || latest(arc, 'KOWY GD'); pool = pool || latest(arc, 'KORR FB');
      const r3 = ['SEMR', 'KORR', 'PATR'].map(s => ({ af: latest(arc, `${s} AF`), el: latest(arc, `${s} FB`) }));
      res3 = res3 ? res3.map((r, i) => ({ af: r.af || r3[i].af, el: r.el || r3[i].el })) : r3;
    }
  }
  if (!q && !(res3 && res3.some(r => r.af))) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(502).json({ error: 'Hydromet unavailable' });
  }
  const v = x => (x ? x.v : null);
  const out = {
    source: 'USBR Hydromet', kind,
    river: q ? { cfs: q.v, chg24: q.prev != null ? q.v - q.prev : null, gh: v(gh), pool: v(pool), time: new Date(q.t).toISOString() } : null,
    reservoirs: res3 ? ['Seminoe', 'Kortes', 'Pathfinder'].map((name, i) => ({ name, af: v(res3[i].af), el: v(res3[i].el) })) : null,
  };
  // Hydromet updates every 15 minutes; share one lookup across visitors for 10.
  res.setHeader('Cache-Control', 'public, max-age=120, s-maxage=600, stale-while-revalidate=1800');
  return res.status(200).json(out);
};
