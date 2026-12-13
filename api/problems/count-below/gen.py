import random

R = random.Random(2027_05)


def case(n, q, hi=10**9):
    p = [R.randint(0, hi) for _ in range(n)]
    xs = [R.randint(0, hi) for _ in range(q)] + [min(p), max(p), min(p) - 1 if min(p) > 0 else 0]
    xs = xs[:q]
    return f"{n} {q}\n{' '.join(map(str, p))}\n" + "\n".join(map(str, xs)) + "\n"


GROUPS = {
    "sample": ["5 4\n300 150 500 150 800\n100\n150\n499\n1000\n"],
    "small": [case(R.randint(1, 1000), R.randint(1, 1000)) for _ in range(5)] + [case(1000, 1000, 20)],
    "full": [case(50000, 50000) for _ in range(3)] + [case(50000, 50000, 100), case(50000, 1, 10**9)],
}
