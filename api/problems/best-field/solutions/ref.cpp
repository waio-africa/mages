#include <bits/stdc++.h>
using namespace std;
int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n;
    cin >> n;
    long long best = LLONG_MIN;
    int at = 0;
    for (int i = 1; i <= n; i++) {
        long long x;
        cin >> x;
        if (x > best) { best = x; at = i; }
    }
    cout << best << " " << at << "\n";
}
