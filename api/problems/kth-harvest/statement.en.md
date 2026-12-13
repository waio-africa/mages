The ministry of agriculture of Burkina Faso recorded the harvest of **N** villages, in tonnes. Analysts keep asking questions of the form: *"what is the k-th smallest harvest?"* (k = 1 is the smallest, k = N the largest).

Answer **Q** such questions.

### Input
- The first line contains **N** and **Q**.
- The second line contains **N** integers h₁ … h<sub>N</sub>.
- Each of the next **Q** lines contains one integer **k**.

### Output
For each question, print the k-th smallest harvest on its own line.

### Constraints
- 1 ≤ N, Q ≤ 50 000
- 0 ≤ hᵢ ≤ 10⁹
- 1 ≤ k ≤ N

> [!olympiad] Think about the cost
> Sorting again for every question is fine for subtask 1. For subtask 2, how many times do you really need to sort?
