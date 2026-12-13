import random

R = random.Random(2027_04)


def case(n, q, hi=10**9):
    h = [R.randint(0, hi) for _ in range(n)]
    ks = [R.randint(1, n) for _ in range(q)]
    return f"{n} {q}\n{' '.join(map(str, h))}\n" + "\n".join(map(str, ks)) + "\n"


GROUPS = {
    "sample": ["5 3\n40 10 30 50 20\n1\n3\n5\n", "4 2\n7 7 3 7\n1\n2\n"],
    "small": [case(R.randint(1, 100), R.randint(1, 100)) for _ in range(5)] + [case(100, 100, 5)],
    "full": [case(50000, 50000) for _ in range(3)] + [case(50000, 50000, 10), case(1, 50000)],
}
