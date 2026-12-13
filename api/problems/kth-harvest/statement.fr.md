Le ministère de l'agriculture du Burkina Faso a relevé la récolte de **N** villages, en tonnes. Les analystes posent sans cesse des questions de la forme : *« quelle est la k-ième plus petite récolte ? »* (k = 1 est la plus petite, k = N la plus grande).

Réponds à **Q** questions de ce type.

### Entrée
- La première ligne contient **N** et **Q**.
- La deuxième ligne contient **N** entiers h₁ … h<sub>N</sub>.
- Chacune des **Q** lignes suivantes contient un entier **k**.

### Sortie
Pour chaque question, affiche la k-ième plus petite récolte sur sa propre ligne.

### Contraintes
- 1 ≤ N, Q ≤ 50 000
- 0 ≤ hᵢ ≤ 10⁹
- 1 ≤ k ≤ N

> [!olympiad] Pense au coût
> Trier à nouveau pour chaque question suffit pour la sous-tâche 1. Pour la sous-tâche 2, combien de fois as-tu vraiment besoin de trier ?
