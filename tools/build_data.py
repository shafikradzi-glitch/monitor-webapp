"""Regenerate data.json from the SA deliverables register workbook.

Usage: python tools/build_data.py "PML SA Deliverables Register v1 (CMC1 + STC).xlsx"
Reads the "Deliverables Register" sheet and writes data.json at the repo root.
After running, bump the cache name in sw.js so installed apps pick up the change.
"""
import json, sys, pathlib
import openpyxl

src = sys.argv[1]
wb = openpyxl.load_workbook(src, read_only=True)
rows = list(wb["Deliverables Register"].iter_rows(values_only=True))
h = rows[0]
out = []
for r in rows[1:]:
    if not r[0]:
        continue
    d = dict(zip(h, r))
    s = lambda k: str(d[k]).strip() if d.get(k) is not None else ""
    out.append({
        "id": s("ID"), "pkg": s("Package"), "doc": s("Source document"), "clause": s("Clause ref"),
        "name": s("Deliverable"), "type": s("Type"), "st": [s(k) for k in h[6:13]],
        "due": s("Due / trigger"), "freq": s("Frequency / updates"), "resp": s("Responsible (prepares)"),
        "rev": s("Reviewer / acceptance"), "notes": s("Notes and gaps"), "ref": s("Linked submission ref"),
    })
dest = pathlib.Path(__file__).resolve().parent.parent / "data.json"
dest.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(f"Wrote {len(out)} deliverables to {dest}")
