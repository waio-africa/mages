A farmer in Sikasso measured the change in yield of each of her **N** fields, numbered from 1 to N, compared with last year. Field *i* changed by **vᵢ** kilograms (negative if it produced less).

She wants to know the **largest** change, and the number of the **first** field that reached it.

### Input
- The first line contains **N**.
- The second line contains **N** integers v₁ … v<sub>N</sub>.

### Output
Two integers on one line: the largest value, then the smallest index *i* where it appears.

### Constraints
- 1 ≤ N ≤ 50 000
- −10⁹ ≤ vᵢ ≤ 10⁹

> [!olympiad] Classic trap
> If you start your maximum at `0`, what happens when every value is negative?
