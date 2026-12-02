#!/usr/bin/env python3
"""Validate translated batches against their input batches.

Checks:
  - every input id appears exactly once in the output
  - description_zh / arguments_zh / example_notes_zh lengths
  - generated examples exist only when the function has no official example
  - generated code looks like VEX (non-empty, contains the function name)

Exit code 0 when every existing translated batch is valid, 1 otherwise.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
BATCH_DIR = DATA / "batches"
TRANS_DIR = DATA / "translated"


def load(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def main() -> int:
    problems = []
    checked = 0
    for inp in sorted(BATCH_DIR.glob("batch_*.json")):
        out = TRANS_DIR / inp.name
        if not out.exists():
            continue
        checked += 1
        src = load(inp)
        dst = load(out)
        src_fns = src.get("functions", [])
        dst_fns = dst.get("functions", [])
        src_ids = [f["id"] for f in src_fns]
        dst_ids = [f.get("id") for f in dst_fns]
        if len(dst_ids) != len(set(dst_ids)):
            problems.append(f"{inp.name}: duplicate ids in output")
        missing = [i for i in src_ids if i not in dst_ids]
        extra = [i for i in dst_ids if i not in src_ids]
        if missing:
            problems.append(f"{inp.name}: missing ids {missing}")
        if extra:
            problems.append(f"{inp.name}: extra ids {extra}")
        by_id = {f.get("id"): f for f in dst_fns}
        for fn in src_fns:
            got = by_id.get(fn["id"])
            if not got:
                continue
            if len(got.get("description_zh") or []) != len(fn.get("description_en") or []):
                problems.append(
                    f"{inp.name}/{fn['id']}: description_zh "
                    f"{len(got.get('description_zh') or [])} != {len(fn.get('description_en') or [])}"
                )
            if len(got.get("arguments_zh") or []) != len(fn.get("arguments") or []):
                problems.append(
                    f"{inp.name}/{fn['id']}: arguments_zh "
                    f"{len(got.get('arguments_zh') or [])} != {len(fn.get('arguments') or [])}"
                )
            official = fn.get("official_examples") or []
            if len(got.get("example_notes_zh") or []) != len(official):
                problems.append(
                    f"{inp.name}/{fn['id']}: example_notes_zh "
                    f"{len(got.get('example_notes_zh') or [])} != {len(official)}"
                )
            generated = got.get("generated_examples") or []
            if official and generated:
                problems.append(f"{inp.name}/{fn['id']}: generated examples despite official examples")
            if not official:
                if len(generated) != 1:
                    problems.append(f"{inp.name}/{fn['id']}: expected 1 generated example, got {len(generated)}")
                else:
                    code = generated[0].get("code") or ""
                    if fn["name"] not in code:
                        problems.append(f"{inp.name}/{fn['id']}: generated code does not call {fn['name']}")
                    if len(code.strip().splitlines()) < 3:
                        problems.append(f"{inp.name}/{fn['id']}: generated code too short")
    print(f"checked {checked} translated batches; {len(problems)} problems")
    for item in problems[:120]:
        print(" -", item)
    if len(problems) > 120:
        print(f" ... {len(problems) - 120} more")
    return 0 if not problems else 1


if __name__ == "__main__":
    sys.exit(main())
