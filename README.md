# monitor-webapp
Monitoring and tracking web base and applications

## CBS Monitor

An installable web app (PWA) for the BeadyPop car boot sale stall: revenue, performance and forecasts from the
**CBS Command Centre** Google Sheet, built from the "CBS Business Dashboard" artifact and laid out for a phone.

## What's in it

| Tab | What it shows |
| --- | --- |
| **Home** | Headline for the selected weekend, six key figures with change on the weekend before and a sparkline, revenue by weekend (stacked by channel, forecast range, weekly target), forecast against actual by night, next weekend's forecast |
| **Insights** | Hour-by-hour heat map, rain effect, product mix, payment mix, sale sizes, best-selling items, repeat customers |
| **Forecast** | Monte Carlo weekend forecaster (nights, hours, rain chance, payday), trend in takings per hour with a 95% band, rain t-test, Friday/Saturday/Sunday comparison, forecast calibration |
| **Sales** | Log a sale (works offline), sales waiting for the sheet with a one-tap copy in Sales Log column order, night-by-night scorecard, searchable sales log |
| **Settings** | Data source, live sheet reading, install steps, definitions |

Filters (month, weekend, channel, product family, payment) sit behind the filter button in the top bar.

The app opens in night mode; the sun/moon button in the top bar switches to light mode and the choice is remembered on the phone.

## Data

* **Built-in copy** — `data/snapshot.json`, taken from the sheet on 8 Dec 2026 (W1–W8 sales, nights to W9, forecasts).
  Customer names are left out because the site is served on a public URL.
* **Live (default)** — the app reads each tab through Google's public CSV
  endpoint on every open (and again after 10 minutes away), so the sheet must stay shared as **Anyone with the link: Viewer**. The last read is kept on the phone for offline use; if the sheet can't be read, the app falls back to that copy, then to the built-in one. Live reading can be turned off in Settings.
* **Sales logged on the phone** are stored in the browser (localStorage) and counted in every figure until the same
  line (date, item, amount) appears in the sheet. Use *Copy rows for the sheet* and paste into the Sales Log tab.

To refresh the built-in copy, update the rows in `scripts/build_snapshot.py` and run
`python3 -I scripts/build_snapshot.py`, then bump `VERSION` in `sw.js` so installed apps pick it up.

## Run locally

```bash
python3 -m http.server 8000   # then open http://localhost:8000
```

No build step: plain HTML, CSS and JavaScript, with d3 v7 vendored in `vendor/` so the app works offline.

## Hosting

`.github/workflows/pages.yml` publishes the app to GitHub Pages on every push to `main`, at
https://shafikradzi-glitch.github.io/monitor-webapp/. One-time setup: in the repository's
**Settings → Pages**, set **Source** to **GitHub Actions**. `netlify.toml` is there too if you would rather drag the
folder onto Netlify Drop.

## Install on a phone

The app must be served over HTTPS (GitHub Pages, Netlify or any static host).

* **Android (Chrome):** open the link, tap the *Install* banner or ⋮ → *Install app*.
* **iPhone (Safari):** open the link, tap Share → *Add to Home Screen*.

## Files

```
index.html             app shell and all five tabs
styles.css             mobile-first styles, light and dark
app.js                 data loading, calculations, charts
sw.js                  service worker (offline cache)
manifest.webmanifest   install metadata, icons, shortcuts
icons/                 app icons (any + maskable + Apple touch)
data/snapshot.json     built-in copy of the sheet
scripts/build_snapshot.py  builds the snapshot
vendor/d3.min.js       d3 v7.9.2
netlify.toml           headers for Netlify hosting
.github/workflows/pages.yml  GitHub Pages deploy
```
