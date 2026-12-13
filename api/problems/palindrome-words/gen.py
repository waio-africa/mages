import random
import string

R = random.Random(2027_03)


def word(n, pal):
    half = "".join(R.choice("abcdefghij") for _ in range(n // 2))
    mid = R.choice(string.ascii_lowercase) if n % 2 else ""
    w = half + mid + half[::-1]
    if not pal and n > 1:
        i = R.randrange(n // 2)
        w = w[:i] + ("z" if w[i] != "z" else "y") + w[i + 1:]
    return w


def case(t, max_len, total=None):
    words = []
    left = total or t * max_len
    for k in range(t):
        n = max(1, min(max_len, left - (t - k - 1)))
        n = R.randint(1, n) if total is None else n if k == t - 1 else R.randint(1, max(1, min(max_len, left // (t - k))))
        words.append(word(n, R.random() < 0.5))
        left -= n
    return f"{len(words)}\n" + "\n".join(words) + "\n"


GROUPS = {
    "sample": ["4\nkayak\nradar\nmage\nx\n", "2\nab\naa\n"],
    "small": [case(20, 10) for _ in range(5)] + ["3\nabcba\nabccba\nabca\n"],
    "full": [case(1000, 1000, 200000) for _ in range(2)]
    + [f"2\n{word(100000, True)}\n{word(99999, False)}\n", f"1\n{'a' * 200000}\n", f"1\n{'a' * 99999 + 'b' + 'a' * 100000}\n"],
}
