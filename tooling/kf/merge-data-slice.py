#!/usr/bin/env python3
"""Merge runs/current/slices/data.json into runs/current/app-spec.json — data keys only.

Touches ONLY: forms[].fields (matched by form name) and top-level lists[] (PG lists, by name).
Never touches workflow, caseflow, statuses, permissions, pages, roles or architecture.
mtime-guarded read-modify-write: if app-spec.json changes between read and write, re-read and retry.
"""
import json, os, sys, time

spec = sys.argv[1] if len(sys.argv) > 1 else "runs/current/app-spec.json"
slc = sys.argv[2] if len(sys.argv) > 2 else "runs/current/slices/data.json"
data = json.load(open(slc))
by_form = {f["name"]: f["fields"] for f in data["forms"]}
my_lists = {l["name"]: l for l in data["lists"]}

for attempt in range(10):
    m0 = os.stat(spec).st_mtime_ns
    ir = json.load(open(spec))
    names = {f["name"] for f in ir.get("forms", [])}
    missing = set(by_form) - names
    if missing:
        sys.exit(f"forms in slice but not in spec: {sorted(missing)}")
    for f in ir["forms"]:
        if f["name"] in by_form:
            f["fields"] = by_form[f["name"]]
    lists = [l for l in ir.get("lists", []) if l.get("name") not in my_lists]
    ir["lists"] = lists + list(my_lists.values())
    tmp = spec + ".data-merge.tmp"
    with open(tmp, "w") as fh:
        json.dump(ir, fh, indent=2, ensure_ascii=False)
        fh.write("\n")
    if os.stat(spec).st_mtime_ns != m0:
        os.remove(tmp)
        print(f"spec changed under us (attempt {attempt + 1}); retrying")
        time.sleep(1)
        continue
    os.replace(tmp, spec)
    print(f"merged {len(by_form)} forms, {len(my_lists)} lists into {spec}")
    break
else:
    sys.exit("gave up: spec kept changing")
