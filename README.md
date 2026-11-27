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

## Deploying on Vercel

- Framework preset: Other
- Build command: none
- Output directory: `.` (the repo root)

Add the custom domain `themile.fish` in the project's Domains settings.
