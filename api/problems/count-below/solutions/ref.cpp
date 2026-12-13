#include <bits/stdc++.h>
using namespace std;
int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n, q;
    cin >> n >> q;
    vector<long long> p(n);
    for (auto& x : p) cin >> x;
    sort(p.begin(), p.end());
    while (q--) {
        long long x;
        cin >> x;
        cout << (upper_bound(p.begin(), p.end(), x) - p.begin()) << "\n";
    }
}
