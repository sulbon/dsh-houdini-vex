#!/usr/bin/env python3
"""Split remaining VEX functions into translation/example batches for subagents.

Input : data/functions.en.json
Output: data/batches/batch_NNN.json

A function is skipped when it already appears in an input batch or in a
translated batch. Re-running the script after a partial run therefore only
creates batches for the functions that still need work.
"""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
EN = DATA / "functions.en.json"
BATCH_DIR = DATA / "batches"
TRANSLATED_DIR = DATA / "translated"

MAX_FUNCS = 18
MAX_CHARS = 38000


def load_json(path: Path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return default


def existing_ids() -> set[str]:
    ids: set[str] = set()
    for folder in (BATCH_DIR, TRANSLATED_DIR):
        for path in sorted(folder.glob("batch_*.json")):
            doc = load_json(path, {})
            for fn in doc.get("functions", []):
                if isinstance(fn, dict) and fn.get("id"):
                    ids.add(fn["id"])
    return ids


def next_batch_number() -> int:
    numbers = []
    for path in BATCH_DIR.glob("batch_*.json"):
        m = re.search(r"batch_(\d+)", path.stem)
        if m:
            numbers.append(int(m.group(1)))
    return max(numbers, default=0) + 1


def compact(fn: dict, desc_limit: int = 2200, code_limit: int = 6000) -> dict:
    official = []
    for ex in fn.get("examples", []):
        if ex.get("source") != "official":
            continue
        official.append(
            {
                "title": ex.get("title", ""),
                "code": (ex.get("code") or "")[:code_limit],
                "note_en": ex.get("note_en", ""),
            }
        )
    return {
        "id": fn["id"],
        "name": fn["name"],
        "category": fn.get("category", ""),
        "summary_en": fn.get("summary_en", ""),
        "signatures": fn.get("signatures", []),
        "description_en": (fn.get("description_en") or [])[:8],
        "arguments": [
            {"name": a.get("name", ""), "description_en": a.get("description_en", "")}
            for a in fn.get("arguments", [])
        ],
        "returns_en": fn.get("returns_en", ""),
        "related": fn.get("related", []),
        "official_examples": official,
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--size", type=int, default=MAX_FUNCS)
    ap.add_argument("--chars", type=int, default=MAX_CHARS)
    ap.add_argument("--limit", type=int, default=0, help="only create N new batches")
    args = ap.parse_args()

    doc = load_json(EN, {"functions": []})
    done = existing_ids()
    functions = [f for f in doc.get("functions", []) if f.get("id") not in done]
    order = {name: i for i, name in enumerate(doc.get("meta", {}).get("categories", []))}
    functions.sort(key=lambda f: (order.get(f.get("category"), 999), f.get("name", "")))

    BATCH_DIR.mkdir(parents=True, exist_ok=True)
    number = next_batch_number()
    made = 0
    while functions and (not args.limit or made < args.limit):
        batch: list[dict] = []
        size = 0
        while functions:
            item = compact(functions[0])
            blob = json.dumps(item, ensure_ascii=False)
            if batch and (len(batch) >= args.size or size + len(blob) > args.chars):
                break
            batch.append(item)
            size += len(blob)
            functions.pop(0)
        path = BATCH_DIR / f"batch_{number:03d}.json"
        payload = {
            "batch_id": path.stem,
            "count": len(batch),
            "functions": batch,
        }
        path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"{path.name}: {len(batch)} functions ({size:,} chars)")
        number += 1
        made += 1

    remaining = len(functions)
    total = len(doc.get("functions", []))
    print(f"created {made} batches; {remaining} functions still pending; {total} parsed total")


if __name__ == "__main__":
    main()
