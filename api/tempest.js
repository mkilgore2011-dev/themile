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
    let obs = Array.isArray(j.obs) ? j.obs.slice(0, 1) : [];
    let stale = false;
    // The station summary comes back with no observations when the station
    // hasn't reported recently. Fall back to the Tempest device's latest reading.
    if (!obs.length) {
      try {
        const sr = await fetch(`https://swd.weatherflow.com/swd/rest/stations/${encodeURIComponent(station)}?token=${encodeURIComponent(token)}`, { signal: AbortSignal.timeout(8000) });
        const sj = sr.ok ? await sr.json() : null;
        const devs = ((sj && sj.stations && sj.stations[0] && sj.stations[0].devices) || []).filter(d => d.device_type === 'ST');
        for (const d of devs) {
          const dr = await fetch(`https://swd.weatherflow.com/swd/rest/observations/device/${d.device_id}?token=${encodeURIComponent(token)}`, { signal: AbortSignal.timeout(8000) });
          const dj = dr.ok ? await dr.json() : null;
          const a = dj && Array.isArray(dj.obs) && dj.obs.length ? dj.obs[dj.obs.length - 1] : null;
          if (!a) continue;
          // obs_st field order, metric units
          obs = [{
            timestamp: a[0], wind_lull: a[1], wind_avg: a[2], wind_gust: a[3], wind_direction: a[4],
            station_pressure: a[6], air_temperature: a[7], relative_humidity: a[8],
            lightning_strike_last_distance: a[14] || null, lightning_strike_count: a[15],
            precip_accum_local_day: a[18] != null ? a[18] : null,
          }];
          stale = true;
          break;
        }
      } catch (e) { /* leave obs empty */ }
    }
    // Current conditions text ("Clear", "Partly Cloudy", "Rain Likely"...) from Tempest's forecast service
    let conditions = null, icon = null;
    try {
      const fr = await fetch(`https://swd.weatherflow.com/swd/rest/better_forecast?station_id=${encodeURIComponent(station)}&token=${encodeURIComponent(token)}&units_temp=f&units_wind=mph&units_pressure=inhg&units_precip=in&units_distance=mi`, { signal: AbortSignal.timeout(8000) });
      if (fr.ok) { const fj = await fr.json(); const cc = fj && fj.current_conditions; if (cc) { conditions = cc.conditions || null; icon = cc.icon || null; } }
    } catch (e) { /* conditions are optional */ }
    const out = {
      station_id: j.station_id,
      station_name: j.station_name,
      public_name: j.public_name,
      latitude: j.latitude,
      longitude: j.longitude,
      elevation: j.elevation,
      timezone: j.timezone,
      station_units: j.station_units,
      obs,
      stale,
      conditions,
      icon,
    };
    // Let Vercel's edge cache share one Tempest call across all visitors for ~a minute.
    res.setHeader('Cache-Control', 'public, max-age=30, s-maxage=55, stale-while-revalidate=120');
    return res.status(200).json(out);
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(504).json({ error: 'Tempest unreachable' });
  }
};
