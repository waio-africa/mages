# Practice problems

Each folder is one problem. Hidden tests stay on the server; students only see the statement, the examples and the subtasks.

```
<id>/
  problem.json          metadata, limits, subtasks
  statement.en.md       statement (Markdown; fr / pt optional, same format as lessons: callouts, $math$)
  statement.fr.md
  gen.py                GROUPS = {"sample": [...], "small": [...], ...}  (seeded, deterministic)
  solutions/ref.py      reference solution: writes the expected outputs
  solutions/ref.cpp     second solution: must agree on every test
  tests/<group>/NN.in|.out   generated, do not edit by hand
```

`problem.json`:
```json
{
  "id": "harvest-total",
  "title": { "en": "Harvest Total", "fr": "Récolte Totale" },
  "difficulty": 1,
  "tags": ["data types"],
  "lesson": "p0-w0-d3-1",
  "time_limit_ms": 1000,
  "memory_mb": 256,
  "subtasks": [
    { "points": 0,  "tests": "sample", "samples": true, "description": { "en": "Examples", "fr": "Exemples" } },
    { "points": 30, "tests": "small", "description": { "en": "|a|, |b| ≤ 1 000" } },
    { "points": 70, "tests": "large", "description": { "en": "|a|, |b| ≤ 10¹⁸" } }
  ]
}
```

- Points must add up to 100. A subtask scores only if **all** its tests pass (IOI style).
- `samples: true` groups are shown to students, including their own output when wrong.
- `lesson` links the problem to the curriculum lesson that teaches the idea.

## Build and check

```bash
python3 api/problems/_tools/build.py            # all problems (needs g++)
python3 api/problems/_tools/build.py my-problem
pytest api/tests/test_judge.py                  # both reference solutions must score 100
```

The build fails if `ref.py` and `ref.cpp` disagree on any test. Keep inputs reasonable (≤ 50 000 numbers per
file): every submission sends each test to Judge0.
