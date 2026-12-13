#include <bits/stdc++.h>
using namespace std;
int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int t;
    cin >> t;
    while (t--) {
        string w;
        cin >> w;
        bool ok = true;
        for (size_t i = 0, j = w.size() - 1; i < j; i++, j--)
            if (w[i] != w[j]) { ok = false; break; }
        cout << (ok ? "YES" : "NO") << "\n";
    }
}
