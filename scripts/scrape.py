#!/usr/bin/env python3
"""Scrape the Houdini VEX function reference into plain JSON.

Usage:
  python scripts/scrape.py            # fetch missing pages, then parse everything
  python scripts/scrape.py --parse    # parse cached HTML only (offline)

Raw HTML is cached gzip-compressed under data/raw/functions/ so the whole
pipeline can be re-run without touching the network.
"""
from __future__ import annotations

import argparse
import gzip
import json
import random
import re
import threading
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path

from lxml import html

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
RAW_FUNCS = RAW / "functions"
DATA = ROOT / "data"
BASE_URL = "https://www.sidefx.com/docs/houdini/vex/functions/"
DOC_INDEX = "https://www.sidefx.com/docs/houdini/vex/functions/index.html"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) HoudiniVexDoc/1.0 (+local study reference)"

EXCLUDED_CATEGORIES = {
    "BSDFs",
    "CHOP",
    "Channel Primitives",
    "Crowds",
    "Fuzzy Logic",
    "Image Processing",
    "light",
    "Open Color IO",
    "particles",
    "Shading and Rendering",
    "Tetrahedrons",
}

WORKERS = 2
DELAY_MIN = 0.6
DELAY_MAX = 1.1
_print_lock = threading.Lock()


def log(*args):
    with _print_lock:
        print(*args, flush=True)


def clean_space(text: str) -> str:
    return re.sub(r"\s+", " ", text or "").strip()


def clean_block(text: str) -> str:
    lines = [ln.rstrip() for ln in (text or "").replace("\r\n", "\n").splitlines()]
    while lines and not lines[0].strip():
        lines.pop(0)
    while lines and not lines[-1].strip():
        lines.pop()
    return "\n".join(lines)


def clean_prose(text: str) -> str:
    """Collapse HTML source whitespace into normal prose spacing."""
    text = (text or "").replace("\u00a0", " ")
    return re.sub(r"\s+", " ", text).strip()


def element_text(el) -> str:
    """Extract readable text from a block element, keeping list structure."""
    if el is None:
        return ""
    tag = el.tag if isinstance(el.tag, str) else ""
    if tag in ("ul", "ol"):
        items = [clean_prose(li.text_content()) for li in el if li.tag == "li"]
        return "\n".join("• " + item for item in items if item)
    if tag == "pre":
        return clean_block(el.text_content())
    if tag == "dl":
        rows = []
        for child in el:
            if child.tag == "dt":
                rows.append(clean_prose(child.text_content()))
            elif child.tag == "dd":
                rows.append("  " + clean_prose(child.text_content()))
        return "\n".join(rows)
    if tag in ("div", "section", "td", "blockquote"):
        block_tags = ("p", "ul", "ol", "dl", "pre", "blockquote", "div", "table", "h3", "h4")
        blocks = [
            child
            for child in el
            if child.tag in block_tags
            and not (child.tag == "div" and "clear" in (child.get("class") or "").split())
        ]
        if blocks:
            parts = [element_text(child) for child in blocks]
            return "\n\n".join(part for part in parts if part)
    return clean_prose(el.text_content())


def text_of(el) -> str:
    return clean_block(element_text(el)) if el is not None else ""


def strip_paras(texts):
    out = []
    for text in texts:
        text = clean_block(text)
        if text and text not in out:
            out.append(text)
    return out


def read_index():
    path = RAW / "index.html"
    if not path.exists():
        raise SystemExit(f"missing {path}; download it first")
    root = html.parse(str(path)).getroot()
    current = None
    order = 0
    entries = []
    seen = set()
    for el in root.iter():
        if el.tag == "h2":
            current = clean_space(el.text_content()).rstrip("¶").strip()
        if el.tag != "li" or "subtopics_item" not in (el.get("class") or "").split():
            continue
        link = None
        summary = ""
        for child in el.iter():
            if link is None and child.tag == "a" and "label-text" in (child.get("class") or "").split():
                link = child
            if child.tag == "p" and "summary" in (child.get("class") or "").split():
                summary = clean_space(child.text_content())
        if link is None or not link.get("href"):
            continue
        href = link.get("href")
        if href in seen:
            continue
        seen.add(href)
        entries.append(
            {
                "name": clean_space(link.text_content()),
                "href": href,
                "url": BASE_URL + href,
                "category": current or "Uncategorized",
                "summary_en": summary,
                "tags": (el.get("data-tags") or "").split(),
                "excluded": (current or "") in EXCLUDED_CATEGORIES,
                "order": order,
            }
        )
        order += 1
    return entries


def fetch(url: str, dest: Path) -> tuple[str, str]:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": UA,
            "Accept": "text/html,application/xhtml+xml",
            "Accept-Encoding": "gzip",
            "Accept-Language": "en-US,en;q=0.9",
        },
    )
    last = None
    for attempt in range(4):
        try:
            time.sleep(random.uniform(DELAY_MIN, DELAY_MAX))
            with urllib.request.urlopen(req, timeout=90) as resp:
                raw = resp.read()
                if "gzip" in (resp.headers.get("Content-Encoding") or "").lower():
                    raw = gzip.decompress(raw)
                dest.parent.mkdir(parents=True, exist_ok=True)
                with gzip.open(dest, "wb", compresslevel=6) as fh:
                    fh.write(raw)
                return "ok", f"{len(raw)} bytes"
        except urllib.error.HTTPError as exc:
            last = exc
            if exc.code in (403, 429):
                wait = 30 * (attempt + 1) + random.random() * 10
                log(f"  ! {exc.code} for {url}; cooling down {wait:.0f}s")
                time.sleep(wait)
                continue
            if 400 <= exc.code < 500:
                return "fail", f"HTTP {exc.code}"
            time.sleep(5 * (attempt + 1))
        except Exception as exc:  # noqa: BLE001 - network errors are varied
            last = exc
            time.sleep(5 * (attempt + 1))
    return "fail", f"{type(last).__name__}: {last}"


def load_html(cache: Path):
    with gzip.open(cache, "rb") as fh:
        return fh.read()


def parse_arguments(content):
    """Return (arguments, return-value paragraphs)."""
    args = []
    returns = []
    for el in content.iter():
        if "arglist" not in (el.get("class") or "").split():
            continue
        for arg in el:
            classes = (arg.get("class") or "").split()
            if "arg" not in classes:
                continue
            label_el = None
            body_el = None
            for child in arg:
                if child.tag == "p" and "label" in (child.get("class") or "").split():
                    label_el = child
                if "content" in (child.get("class") or "").split():
                    body_el = child
            name = clean_space(label_el.text_content()) if label_el is not None else ""
            body = text_of(body_el)
            if "returns" in classes:
                if body:
                    returns.append(body)
                continue
            if name or body:
                args.append({"name": name, "description_en": body})
    return args, returns


def parse_examples(section):
    examples = []
    for group in section.iter():
        if "box_group" not in (group.get("class") or "").split():
            continue
        title = ""
        for child in group:
            if child.tag == "p" and "box-label" in (child.get("class") or "").split():
                title = clean_space(child.text_content())
        for box in group.iter():
            if "box" not in (box.get("class") or "").split():
                continue
            codes = []
            notes = []
            for child in box:
                if "content" not in (child.get("class") or "").split():
                    continue
                for pre in child.iter("pre"):
                    code = clean_block(pre.text_content())
                    if code and code not in codes:
                        codes.append(code)
                for p in child.iter("p"):
                    note = clean_prose(p.text_content())
                    if note and note not in notes:
                        notes.append(note)
            for i, code in enumerate(codes):
                examples.append(
                    {
                        "title": title or ("Example" if len(codes) == 1 else f"Example {i + 1}"),
                        "code": code,
                        "note_en": "\n\n".join(notes),
                        "source": "official",
                    }
                )
    return examples


def parse_function(entry, raw_bytes):
    doc = html.document_fromstring(raw_bytes)
    title = doc.get_element_by_id("title")
    name = entry["name"]
    summary = ""
    if title is not None:
        h1 = title.find(".//h1")
        if h1 is not None:
            name = clean_space(h1.text_content()).split(" VEX function")[0].strip()
        p = title.find(".//p[@class='summary']")
        if p is not None:
            summary = clean_space(p.text_content())

    content = doc.get_element_by_id("content")
    signatures = []
    desc = []
    args = []
    returns = []
    examples = []
    if content is not None:
        for child in content:
            classes = (child.get("class") or "").split()
            if child.tag == "table" and "metatable" in classes:
                continue
            if child.tag == "div" and "clear" in classes:
                continue
            if "usage" in classes:
                codes = child.xpath(".//code[contains(@class, 'vexsignature')]")
                for code in codes:
                    sig = clean_space(code.text_content())
                    if sig and sig not in signatures:
                        signatures.append(sig)
                if not signatures:
                    pre = child.find(".//pre")
                    if pre is not None:
                        sig = clean_space(pre.text_content())
                        if sig:
                            signatures.append(sig)
                continue
            if child.tag == "label" and "fold-text" in classes:
                continue
            if "arglist" in classes:
                found_args, found_returns = parse_arguments(child)
                args.extend(found_args)
                returns.extend(found_returns)
                continue
            if child.tag == "section":
                h2 = child.find("h2")
                is_examples = h2 is not None and (h2.get("id") or "") == "examples"
                if is_examples:
                    examples.extend(parse_examples(child))
                    continue
                heading = clean_space(h2.text_content()).rstrip("¶").strip() if h2 is not None else ""
                parts = []
                for sub in child:
                    if sub is h2:
                        continue
                    if sub.tag in ("p", "ul", "ol", "dl", "blockquote", "div", "table", "pre"):
                        parts.append(text_of(sub))
                if heading:
                    desc.append(heading)
                body = "\n\n".join(part for part in parts if part)
                if body:
                    desc.append(body)
                continue
            if child.tag in ("p", "ul", "ol", "dl", "blockquote", "div", "table"):
                txt = text_of(child)
                if txt:
                    desc.append(txt)
        if not args:
            extra_args, extra_returns = parse_arguments(content)
            args.extend(extra_args)
            returns.extend(extra_returns)

    related = []
    post = doc.get_element_by_id("postmeta")
    if post is not None:
        for a in post.iter("a"):
            rel = clean_space(a.text_content())
            if rel and rel != name and rel not in related:
                related.append(rel)

    # De-duplicate arguments while keeping docs order.
    deduped_args = []
    seen_args = set()
    for arg in args:
        key = (arg["name"], arg["description_en"])
        if key not in seen_args:
            seen_args.add(key)
            deduped_args.append(arg)

    return {
        # Some doc pages have an alias title (fnv1a_hash -> random_shash,
        # pxnoise -> xnoise) or an Image3D suffix in the <h1>, so both identity
        # and the display name come from the URL slug.
        "id": Path(entry["href"]).stem,
        "name": Path(entry["href"]).stem,
        "category": entry["category"],
        "summary_en": summary or entry["summary_en"],
        "signatures": signatures,
        "description_en": strip_paras(desc),
        "arguments": deduped_args,
        "returns_en": "\n\n".join(dict.fromkeys(returns)),
        "examples": examples,
        "related": related,
        "url": entry["url"],
        "tags": entry.get("tags", []),
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--parse", action="store_true", help="parse cached pages only")
    parser.add_argument("--force", action="store_true", help="re-fetch pages that already exist")
    args = parser.parse_args()

    RAW_FUNCS.mkdir(parents=True, exist_ok=True)
    entries = read_index()
    included = [e for e in entries if not e["excluded"]]
    excluded = [e for e in entries if e["excluded"]]
    meta = {
        "source_index": DOC_INDEX,
        "scraped_at": datetime.now(timezone.utc).isoformat(),
        "total_index_entries": len(entries),
        "included": len(included),
        "excluded": len(excluded),
        "excluded_categories": sorted(EXCLUDED_CATEGORIES),
        "categories": sorted({e["category"] for e in included}),
    }
    DATA.mkdir(parents=True, exist_ok=True)
    (DATA / "index.json").write_text(
        json.dumps({"meta": meta, "items": entries}, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    log(f"index: {len(entries)} entries, {len(included)} included, {len(excluded)} excluded")

    if not args.parse:
        todo = []
        for entry in included:
            slug = Path(entry["href"]).stem
            cache = RAW_FUNCS / f"{slug}.html.gz"
            if args.force or not cache.exists():
                todo.append((entry, slug, cache))
        log(f"fetch: {len(todo)} pages to download ({WORKERS} workers)")
        failures = []
        start = time.time()
        if todo:
            with ThreadPoolExecutor(max_workers=WORKERS) as pool:
                futures = {
                    pool.submit(fetch, entry["url"], cache): (entry, slug)
                    for entry, slug, cache in todo
                }
                done = 0
                for future in as_completed(futures):
                    entry, slug = futures[future]
                    status, detail = future.result()
                    done += 1
                    if status != "ok":
                        failures.append({"name": slug, "url": entry["url"], "error": detail})
                        log(f"[{done}/{len(todo)}] FAIL {slug}: {detail}")
                    elif done % 25 == 0 or done == len(todo):
                        rate = done / max(time.time() - start, 0.001)
                        log(f"[{done}/{len(todo)}] {slug} {detail} ({rate:.2f}/s)")
        if failures:
            (DATA / "fetch-failures.json").write_text(
                json.dumps(failures, ensure_ascii=False, indent=2), encoding="utf-8"
            )
            log(f"{len(failures)} failures written to data/fetch-failures.json")

    records = []
    failures = []
    for entry in included:
        slug = Path(entry["href"]).stem
        cache = RAW_FUNCS / f"{slug}.html.gz"
        if not cache.exists():
            failures.append({"name": slug, "error": "missing cache"})
            continue
        try:
            record = parse_function(entry, load_html(cache))
            if not record["signatures"]:
                record["warnings"] = ["no signature found"]
            records.append(record)
        except Exception as exc:  # noqa: BLE001 - report per page
            failures.append({"name": slug, "error": f"{type(exc).__name__}: {exc}"})
    records.sort(key=lambda r: (r["category"].lower(), r["name"].lower()))
    out = {
        "meta": {
            **meta,
            "parsed_at": datetime.now(timezone.utc).isoformat(),
            "count": len(records),
            "official_example_functions": sum(1 for r in records if r["examples"]),
        },
        "functions": records,
    }
    (DATA / "functions.en.json").write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
    if failures:
        (DATA / "parse-failures.json").write_text(json.dumps(failures, ensure_ascii=False, indent=2), encoding="utf-8")
    log(f"parsed {len(records)} functions -> data/functions.en.json")
    log(f"official examples on {out['meta']['official_example_functions']} functions")


if __name__ == "__main__":
    main()
