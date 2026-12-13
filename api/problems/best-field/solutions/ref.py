import sys

data = sys.stdin.read().split()
n = int(data[0])
v = list(map(int, data[1:1 + n]))
best = max(v)
print(best, v.index(best) + 1)
