import sys

data = sys.stdin.buffer.read().split()
n, q = int(data[0]), int(data[1])
h = sorted(map(int, data[2:2 + n]))
print("\n".join(str(h[int(k) - 1]) for k in data[2 + n:2 + n + q]))
