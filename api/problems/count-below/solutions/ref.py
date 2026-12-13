import sys
from bisect import bisect_right

data = sys.stdin.buffer.read().split()
n, q = int(data[0]), int(data[1])
p = sorted(map(int, data[2:2 + n]))
print("\n".join(str(bisect_right(p, int(x))) for x in data[2 + n:2 + n + q]))
