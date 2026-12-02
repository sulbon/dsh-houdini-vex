#!/usr/bin/env python3
"""Compile-check generated VEX examples with the locally installed vcc.

Raw `vcc` does not understand Houdini's `@attribute` bind syntax, so this
script rewrites bindings to local variables of the right type before
compiling. That validates syntax and function calls, not attribute semantics.

Usage:
  python scripts/check_vex.py                 # check data/functions.json
  python scripts/check_vex.py --limit 50      # first 50 examples
  python scripts/check_vex.py --write-report data/vex-check.json
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
FUNCTIONS = DATA / "functions.json"
VCC = Path(r"C:\Program Files\Side Effects Software\Houdini 19.0.455\bin\vcc.exe")

LONG = re.compile(r"\b(vector4|vector|matrix3|matrix2|matrix|float|int|string)\s*(\[\])?\s*@(\w+)")
SHORT = re.compile(r"(?<![\w@])([vifsp234])(\[\])?@(\w+)")
BARE = re.compile(r"@(\w+)")

SHORT_TYPE = {
    "v": "vector",
    "i": "int",
    "f": "float",
    "s": "string",
    "p": "vector4",
    "2": "matrix2",
    "3": "matrix3",
    "4": "matrix",
}
INFER = {
    "P": "vector",
    "N": "vector",
    "Cd": "vector",
    "v": "vector",
    "up": "vector",
    "scale": "vector",
    "rest": "vector",
    "ptnum": "int",
    "primnum": "int",
    "vtxnum": "int",
    "numpt": "int",
    "numprim": "int",
    "numvtx": "int",
    "Time": "float",
    "Frame": "float",
    "name": "string",
    "primpath": "string",
}


def rewrite(code: str):
    decls: dict[str, str] = {}

    def add(name: str, typ: str, arr: bool = False):
        full = typ + ("[]" if arr else "")
        old = decls.get(name)
        if old is None or (old != full and "[]" in full):
            decls[name] = full

    def long_sub(m):
        typ, arr, name = m.group(1), bool(m.group(2)), m.group(3)
        add(name, typ, arr)
        return name

    def short_sub(m):
        prefix, arr, name = m.group(1), bool(m.group(2)), m.group(3)
        add(name, SHORT_TYPE[prefix], arr)
        return name

    def bare_sub(m):
        name = m.group(1)
        add(name, INFER.get(name, "float"))
        return name

    out = LONG.sub(long_sub, code)
    out = SHORT.sub(short_sub, out)
    out = BARE.sub(bare_sub, out)
    return out, decls


def prepare(code: str):
    body, decls = rewrite(code)
    include = []
    lines = []
    for line in body.splitlines():
        if line.lstrip().startswith("#include"):
            include.append(line)
        else:
            lines.append(line)
    body = "\n".join(lines).strip("\n")

    decl_lines = []
    for name, typ in decls.items():
        # Skip variables the snippet declares itself (e.g. `vector P;`).
        if re.search(rf"\b{re.escape(typ.split('[')[0])}\s+{re.escape(name)}\b", body):
            continue
        if typ.endswith("[]"):
            decl_lines.append(f"{typ[:-2]} {name}[];")
        else:
            decl_lines.append(f"{typ} {name};")
    decl_block = "\n".join(decl_lines)

    has_main = re.search(r"\b(sop|cvex)\s+main\s*\(", body)
    if has_main:
        body = re.sub(r"\bcvex\s+main\s*\(", "sop main(", body, count=1)
        first = body.find("{")
        if first >= 0:
            body = body[: first + 1] + "\n" + decl_block + "\n" + body[first + 1 :]
    else:
        body = f"sop main() {{\n{decl_block}\n{body}\n}}"
    return "\n".join(include + [body])


def compile_one(source: str, workdir: Path):
    vfl = workdir / "sample.vfl"
    vex = workdir / "sample.vex"
    vfl.write_text(source, encoding="utf-8")
    try:
        proc = subprocess.run(
            [str(VCC), str(vfl), "-o", str(vex)],
            cwd=str(workdir),
            capture_output=True,
            text=True,
            timeout=25,
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        return False, str(exc)
    text = (proc.stdout or "") + (proc.stderr or "")
    text = text.replace(str(vfl), "sample.vfl")
    return proc.returncode == 0, text.strip()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--write-report", type=Path)
    ap.add_argument("--only", default="", help="comma separated function ids")
    args = ap.parse_args()

    payload = json.loads(FUNCTIONS.read_text(encoding="utf-8"))
    only = {x.strip() for x in args.only.split(",") if x.strip()}
    rows = []
    checked = failed = 0
    for fn in payload.get("functions", []):
        if only and fn["id"] not in only:
            continue
        for idx, example in enumerate(fn.get("examples", [])):
            if example.get("source") != "generated":
                continue
            if args.limit and checked >= args.limit:
                break
            checked += 1
            code = example.get("code") or ""
            source = prepare(code)
            with tempfile.TemporaryDirectory(prefix="vex-check-") as tmp:
                ok, log = compile_one(source, Path(tmp))
            if not ok:
                failed += 1
            rows.append(
                {
                    "id": fn["id"],
                    "index": idx,
                    "ok": ok,
                    "log": "" if ok else log[:1500],
                    "code": code,
                }
            )
        if args.limit and checked >= args.limit:
            break

    print(f"checked {checked} generated examples; {failed} failed; {checked - failed} passed")
    for row in rows:
        if not row["ok"]:
            first = row["log"].splitlines()[0] if row["log"] else "unknown error"
            print(f" - {row['id']}: {first}")
    if args.write_report:
        args.write_report.write_text(
            json.dumps({"checked": checked, "failed": failed, "rows": rows}, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        print(f"report -> {args.write_report}")


if __name__ == "__main__":
    main()
