#!/usr/bin/env python3
"""Merge English scrape output with translated batches into data/functions.json.

Translation batches live in data/translated/batch_*.json and have this shape:

{
  "functions": [
    {
      "id": "abs",
      "category_zh": "数学",
      "summary_zh": "返回参数的绝对值。",
      "description_zh": ["...", "..."],
      "arguments_zh": ["...", "..."],
      "returns_zh": "...",
      "example_notes_zh": ["...", "..."],
      "generated_examples": [
        {"title_zh": "示例", "code": "...", "note_zh": "..."}
      ]
    }
  ]
}

Only data/functions.json is consumed by the plugin. Missing Chinese fields fall
back to English so the UI is usable at any stage of enrichment.
"""
from __future__ import annotations

import argparse
import json
import re
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
EN_FILE = DATA / "functions.en.json"
OUT_FILE = DATA / "functions.json"
TRANS_DIR = DATA / "translated"

CATEGORY_ZH = {
    "Arrays": "数组",
    "Attributes and Intrinsics": "属性与内建属性",
    "color": "颜色",
    "Conversion": "类型转换",
    "dict": "字典",
    "displace": "置换",
    "File I/O": "文件读写",
    "filter": "滤波",
    "Geometry": "几何",
    "groups": "组",
    "Half-edges": "半边",
    "hex": "十六进制",
    "Interpolation": "插值",
    "Math": "数学",
    "measure": "测量",
    "metaball": "融球",
    "Nodes": "节点",
    "Noise and Randomness": "噪声与随机",
    "normals": "法线",
    "Point Clouds": "点云",
    "Point Clouds and 3D Images": "点云与 3D 图像",
    "Sampling": "采样",
    "Strings": "字符串",
    "Subdivision Surfaces": "细分曲面",
    "Texturing": "纹理",
    "Transforms and Space": "变换与空间",
    "usd": "USD",
    "Utility": "工具",
    "volume": "体积",
    "weightarray": "权重数组",
}


def load_json(path: Path, default=None):
    if not path.exists():
        return default
    return json.loads(path.read_text(encoding="utf-8"))


def load_translations():
    merged = {}
    sources = sorted(TRANS_DIR.glob("batch_*.json")) if TRANS_DIR.exists() else []
    for path in sources:
        payload = load_json(path, {})
        for item in payload.get("functions", []):
            if isinstance(item, dict) and item.get("id"):
                merged[item["id"]] = item
    return merged, sources


def as_list(value):
    if isinstance(value, list):
        return value
    if isinstance(value, str) and value.strip():
        return [value]
    return []


def pick_zh(zh, en):
    return zh.strip() if isinstance(zh, str) and zh.strip() else en


def build_examples(en_examples, trans):
    """Keep official examples and attach translations / generated samples."""
    notes_zh = as_list(trans.get("example_notes_zh"))
    out = []
    for idx, example in enumerate(en_examples):
        note_en = example.get("note_en", "")
        note_zh = notes_zh[idx] if idx < len(notes_zh) else ""
        out.append(
            {
                "title": {
                    "zh": "官方示例" if example.get("title") in (None, "", "Example") else example["title"],
                    "en": example.get("title", "Example"),
                },
                "code": example.get("code", ""),
                "note": {"zh": pick_zh(note_zh, note_en), "en": note_en},
                "source": "official",
            }
        )

    for generated in trans.get("generated_examples", []) or []:
        code = (generated.get("code") or "").strip("\n")
        if not code:
            continue
        title_zh = generated.get("title_zh") or "AI 生成示例"
        note_zh = generated.get("note_zh") or ""
        out.append(
            {
                "title": {"zh": title_zh, "en": generated.get("title_en") or "Generated example"},
                "code": code,
                "note": {"zh": note_zh, "en": generated.get("note_en") or ""},
                "source": "generated",
            }
        )
    return out


def build_function(fn, trans):
    desc_en = as_list(fn.get("description_en"))
    desc_zh = as_list(trans.get("description_zh"))
    description = []
    for idx, text in enumerate(desc_en):
        zh = desc_zh[idx] if idx < len(desc_zh) else ""
        description.append({"zh": pick_zh(zh, text), "en": text})

    args_en = fn.get("arguments") or []
    args_zh = as_list(trans.get("arguments_zh"))
    arguments = []
    for idx, arg in enumerate(args_en):
        en = arg.get("description_en", "")
        zh = args_zh[idx] if idx < len(args_zh) else ""
        arguments.append(
            {
                "name": arg.get("name", ""),
                "en": en,
                "zh": pick_zh(zh, en),
            }
        )

    en_examples = fn.get("examples") or []
    examples = build_examples(en_examples, trans)
    category = fn.get("category", "")
    summary_en = fn.get("summary_en", "")
    returns_en = fn.get("returns_en", "")

    return {
        "id": fn.get("id") or fn.get("name"),
        "name": fn.get("name") or fn.get("id"),
        "category": category,
        "category_zh": trans.get("category_zh") or CATEGORY_ZH.get(category, category),
        "summary": {
            "zh": pick_zh(trans.get("summary_zh"), summary_en),
            "en": summary_en,
        },
        "signatures": fn.get("signatures") or [],
        "description": description,
        "arguments": arguments,
        "returns": {
            "zh": pick_zh(trans.get("returns_zh"), returns_en),
            "en": returns_en,
        },
        "examples": examples,
        "related": fn.get("related") or [],
        "tags": fn.get("tags") or [],
        "url": fn.get("url", ""),
        "translated": bool(trans),
        "generated_examples": sum(1 for item in examples if item["source"] == "generated"),
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true", help="report coverage without writing")
    args = parser.parse_args()

    payload = load_json(EN_FILE)
    if not payload:
        raise SystemExit(f"missing {EN_FILE}; run scripts/scrape.py --parse first")

    translations, sources = load_translations()
    functions = [build_function(fn, translations.get(fn.get("id")) or {}) for fn in payload["functions"]]

    missing_translation = [fn["id"] for fn in functions if not fn["translated"]]
    missing_examples = [fn["id"] for fn in functions if not fn["examples"]]
    stats = {
        "functions": len(functions),
        "translated_functions": len(functions) - len(missing_translation),
        "functions_with_examples": len(functions) - len(missing_examples),
        "official_examples": sum(
            1 for fn in functions for ex in fn["examples"] if ex["source"] == "official"
        ),
        "generated_examples": sum(fn["generated_examples"] for fn in functions),
        "batch_files": len(sources),
    }

    if args.check:
        print(json.dumps(stats, ensure_ascii=False, indent=2))
        print("missing translations:", len(missing_translation))
        print("missing examples:", len(missing_examples))
        return

    categories = []
    seen = {}
    for fn in functions:
        key = fn["category"]
        if key not in seen:
            seen[key] = {
                "id": key,
                "name": key,
                "name_zh": fn["category_zh"],
                "en": key,
                "count": 0,
            }
            categories.append(seen[key])
        seen[key]["count"] += 1

    out = {
        "meta": {
            "source": "https://www.sidefx.com/docs/houdini/vex/functions/index.html",
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "count": len(functions),
            **stats,
            "missing_translation": missing_translation,
            "missing_examples": missing_examples,
        },
        "categories": categories,
        "functions": functions,
    }
    OUT_FILE.write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"wrote {OUT_FILE} ({OUT_FILE.stat().st_size:,} bytes)")
    print(json.dumps(stats, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
