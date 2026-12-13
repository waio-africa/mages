At Makola market in Accra, **N** traders sell the same basket of tomatoes; trader *i* asks **pᵢ** cedis. Customers arrive one after another with a budget of **x** cedis and want to know: *how many traders can I afford?* — that is, how many prices are **at most x**.

Answer **Q** customers.

### Input
- The first line contains **N** and **Q**.
- The second line contains **N** integers p₁ … p<sub>N</sub> (not sorted).
- Each of the next **Q** lines contains one budget **x**.

### Output
For each customer, print the number of prices pᵢ ≤ x on its own line.

### Constraints
- 1 ≤ N, Q ≤ 50 000
- 0 ≤ pᵢ, x ≤ 10⁹

> [!olympiad] Hint
> Checking every price for every customer is N × Q operations — too slow for subtask 2. Sort the prices once, then *search* (lesson *The Art of Searching*).
