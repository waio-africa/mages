#include <bits/stdc++.h>
using namespace std;
int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n, q;
    cin >> n >> q;
    vector<long long> h(n);
    for (auto& x : h) cin >> x;
    sort(h.begin(), h.end());
    while (q--) {
        int k;
        cin >> k;
        cout << h[k - 1] << "\n";
    }
}
