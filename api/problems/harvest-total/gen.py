import random

R = random.Random(2027_01)
E18 = 10**18


def case(lim):
    return f"{R.randint(-lim, lim)} {R.randint(-lim, lim)}\n"


GROUPS = {
    "sample": ["3 5\n", "-7 12\n"],
    "small": [case(1000) for _ in range(5)] + ["1000 1000\n", "-1000 -1000\n", "0 0\n"],
    "large": [case(E18) for _ in range(5)] + [f"{E18} {E18}\n", f"{-E18} {-E18}\n", f"{E18} {-E18}\n", "2000000000 2000000000\n"],
}
