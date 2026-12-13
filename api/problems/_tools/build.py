#!/usr/bin/env python3
"""Generate and verify test data for the practice problems.

For each api/problems/<id>/:
  gen.py            defines GROUPS = {"group": [input_string, ...]} (deterministic, seeded)
  solutions/ref.py  reference solution — produces the .out files
  solutions/ref.cpp second reference solution — must agree on every test

Usage:  python3 api/problems/_tools/build.py [problem-id ...]
Writes tests/<group>/NN.in|.out, then compiles ref.cpp and checks it matches.
"""
import importlib.util
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def run(cmd: list[str], stdin: str, timeout: float = 20) -> tuple[str, float]:
    t0 = time.perf_counter()
    r = subprocess.run(cmd, input=stdin, capture_output=True, text=True, timeout=timeout)
    if r.returncode != 0:
        raise RuntimeError(f"{cmd[0]} failed: {r.stderr[:500]}")
    return r.stdout, time.perf_counter() - t0


def build(pdir: Path) -> None:
    spec = importlib.util.spec_from_file_location("gen", pdir / "gen.py")
    gen = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(gen)
    tests_dir = pdir / "tests"
    if tests_dir.exists():
        shutil.rmtree(tests_dir)
    ref_py = [sys.executable, str(pdir / "solutions" / "ref.py")]
    with tempfile.TemporaryDirectory() as tmp:
        exe = str(Path(tmp) / "ref")
        subprocess.run(["g++", "-O2", "-std=c++17", "-o", exe, str(pdir / "solutions" / "ref.cpp")], check=True)
        worst_cpp = worst_py = 0.0
        count = 0
        for group, inputs in gen.GROUPS.items():
            gdir = tests_dir / group
            gdir.mkdir(parents=True)
            for i, data in enumerate(inputs, 1):
                out, t_py = run(ref_py, data)
                out_cpp, t_cpp = run([exe], data)
                if out.split() != out_cpp.split():
                    raise SystemExit(f"{pdir.name}/{group}/{i:02d}: ref.py and ref.cpp disagree")
                (gdir / f"{i:02d}.in").write_text(data)
                (gdir / f"{i:02d}.out").write_text(out)
                worst_cpp, worst_py, count = max(worst_cpp, t_cpp), max(worst_py, t_py), count + 1
    size = sum(f.stat().st_size for f in tests_dir.rglob("*")) / 1024
    print(f"{pdir.name:20} {count:3} tests  {size:7.0f} KB   slowest: C++ {worst_cpp*1000:5.0f} ms, Python {worst_py*1000:5.0f} ms")


def main() -> None:
    names = sys.argv[1:] or [d.name for d in sorted(ROOT.iterdir()) if (d / "gen.py").exists()]
    for n in names:
        build(ROOT / n)


if __name__ == "__main__":
    main()
