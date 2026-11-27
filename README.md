# themile.fish — Wyometer

Miracle Mile fishing conditions: a retro 1950s dashboard for the North Platte River below Kortes Dam, Wyoming.

The site is a single self-contained page, `index.html`, plus icons, a social share image, a web app manifest, `robots.txt`, `sitemap.xml` and `vercel.json` (security and cache headers).

## Live Tempest data

`api/tempest.js` is a Vercel serverless function. The page calls `/api/tempest` every minute; the function asks the Tempest API for the latest observation from station 164430 and returns it. The access token never reaches the browser, and Vercel's edge cache shares one Tempest call per minute across all visitors.

Set these under **Vercel → Project → Settings → Environment Variables**, then redeploy:

| Name | Value |
| --- | --- |
| `TEMPEST_TOKEN` | Your personal access token from tempestwx.com → Settings → Data Authorizations / Tokens |
| `TEMPEST_STATION_ID` | Optional; defaults to `164430` |

The page uses live data only on themile.fish, *.vercel.app and localhost; anywhere else (such as a preview copy) it runs on demo data.

## Live river flow and reservoirs

`api/river.js` reads the Bureau of Reclamation's Hydromet system (no key needed): flow and gage height for the North Platte below Kortes (station `KOWY`), Kortes pool elevation (`KORR`), and storage/elevation for Seminoe (`SEMR`), Kortes and Pathfinder (`PATR`). It uses the 15-minute real-time values, falling back to daily values, and Vercel caches the result for 10 minutes. The page asks for it every 10 minutes on themile.fish, *.vercel.app and localhost.

## Deploying on Vercel

- Framework preset: Other
- Build command: none
- Output directory: `.` (the repo root)

Add the custom domain `themile.fish` in the project's Domains settings.
