import sys

lines = sys.stdin.read().split()
t = int(lines[0])
print("\n".join("YES" if w == w[::-1] else "NO" for w in lines[1:1 + t]))
