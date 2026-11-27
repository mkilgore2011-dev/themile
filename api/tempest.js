// Vercel serverless function: fetches the latest observation from the Tempest
// station and passes it to the page, keeping the access token private.
//
// Set these in Vercel → Project → Settings → Environment Variables:
//   TEMPEST_TOKEN       your Tempest personal access token (required)
//   TEMPEST_STATION_ID  station to read (optional, defaults to 164430)

const BASE = 'https://swd.weatherflow.com/swd/rest/observations';

module.exports = async (req, res) => {
  const token = process.env.TEMPEST_TOKEN;
  const station = String(process.env.TEMPEST_STATION_ID || '164430');

  if (!token) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(500).json({ error: 'TEMPEST_TOKEN is not set' });
  }

  // Only ever serve the configured station, whatever the page asks for.
  const urls = [
    `${BASE}/station/${encodeURIComponent(station)}?token=${encodeURIComponent(token)}`,
    `${BASE}/stn/${encodeURIComponent(station)}?token=${encodeURIComponent(token)}`,
  ];

  try {
    let r;
    for (const url of urls) {
      r = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
      if (r.status !== 404) break;
    }
    if (!r.ok) {
      res.setHeader('Cache-Control', 'no-store');
      return res.status(502).json({ error: `Tempest responded ${r.status}` });
    }
    const j = await r.json();
    const out = {
      station_id: j.station_id,
      station_name: j.station_name,
      public_name: j.public_name,
      latitude: j.latitude,
      longitude: j.longitude,
      elevation: j.elevation,
      timezone: j.timezone,
      station_units: j.station_units,
      obs: Array.isArray(j.obs) ? j.obs.slice(0, 1) : [],
    };
    // Let Vercel's edge cache share one Tempest call across all visitors for ~a minute.
    res.setHeader('Cache-Control', 'public, max-age=30, s-maxage=55, stale-while-revalidate=120');
    return res.status(200).json(out);
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(504).json({ error: 'Tempest unreachable' });
  }
};
