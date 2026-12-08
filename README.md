# monitor-webapp
Monitoring and tracking web base and applications

## Apps

| App | Link | Folder |
| --- | --- | --- |
| SA Deliverables Tracker (PML) | https://shafikradzi-glitch.github.io/monitor-webapp/ | repository root |
| CBS Monitor (BeadyPop CBS revenue, performance and forecasts) | https://shafikradzi-glitch.github.io/monitor-webapp/cbs/ | [`cbs/`](cbs/README.md) |

## SA Deliverables Tracker (PML)

An installable, offline-capable web app (PWA) that tracks the Systems Assurance deliverables for the PML packages (CMC1 and STC). It is seeded with the 266 deliverables from *PML SA Deliverables Register v1 (CMC1 + STC)*.

**Open it:** https://shafikradzi-glitch.github.io/monitor-webapp/

### What it does
- Lists every deliverable with its package, source document, clause, type and the 7 design stages it is due at (filled stop = first submission, ring = update).
- Search, and filter by package, status, source document, stage, type, responsible party, overdue, or items you have updated.
- Tap a deliverable to set status, planned / actual / accepted dates, revision, document ref, action owner and notes. Undo is offered after each save.
- Summary tab: progress by source document, design stage, type and responsible party.
- Menu: export to Excel or CSV, back up your updates to a file, restore from a backup.
- Works offline after the first visit.

Updates are stored in the browser on each device (localStorage). They are not shared between people or devices; use **Back up** / **Restore** or the Excel export to share.

### Install on a phone
- **Android (Chrome):** open the link, tap **Install** (top right) or ⋮ → **Add to Home screen**.
- **iPhone (Safari):** open the link, tap **Share** → **Add to Home Screen**.

### Download / run it yourself
Download the repo (**Code → Download ZIP**) and serve the folder from any static host (GitHub Pages, Netlify drag-and-drop, IIS, `python -m http.server`). It must be served over HTTPS (or localhost) for install and offline mode to work. Opening `index.html` straight from disk will not load the data.

### Updating the register
1. Run `python tools/build_data.py "PML SA Deliverables Register v1 (CMC1 + STC).xlsx"` (needs `openpyxl`). This rewrites `data.json`.
2. Bump the cache name in `sw.js` (e.g. `sa-tracker-v2` → `sa-tracker-v3`) so installed apps fetch the new files.
3. Commit and push. Existing updates on each device are kept, matched by deliverable ID.

### Files
| File | Purpose |
|---|---|
| `index.html`, `app.js` | The app |
| `data.json` | Register rows (generated) |
| `manifest.webmanifest`, `sw.js`, `icons/` | Install and offline support |
| `tools/build_data.py` | Regenerates `data.json` from the register workbook |
| `_headers`, `netlify.toml` | Optional, for hosting on Netlify |
