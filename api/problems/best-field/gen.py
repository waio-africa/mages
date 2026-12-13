import random

R = random.Random(2027_02)


def case(n, lo, hi):
    v = [R.randint(lo, hi) for _ in range(n)]
    return f"{n}\n{' '.join(map(str, v))}\n"


GROUPS = {
    "sample": ["5\n3 9 -2 9 4\n", "3\n-5 -1 -8\n"],
    "small": [case(R.randint(1, 100), 0, 1000) for _ in range(6)] + ["1\n7\n", "4\n5 5 5 5\n"],
    "full": [case(50000, -10**9, 10**9) for _ in range(3)]
    + [case(50000, -10**9, -1), case(R.randint(1, 1000), -10**9, -1), "2\n-1000000000 -1000000000\n", case(50000, 0, 1)],
}
