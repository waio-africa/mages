Au marché de Makola à Accra, **N** commerçants vendent le même panier de tomates ; le commerçant *i* demande **pᵢ** cedis. Des clients arrivent l'un après l'autre avec un budget de **x** cedis et veulent savoir : *chez combien de commerçants puis-je acheter ?* — c'est-à-dire combien de prix sont **au plus x**.

Réponds à **Q** clients.

### Entrée
- La première ligne contient **N** et **Q**.
- La deuxième ligne contient **N** entiers p₁ … p<sub>N</sub> (non triés).
- Chacune des **Q** lignes suivantes contient un budget **x**.

### Sortie
Pour chaque client, affiche le nombre de prix pᵢ ≤ x sur sa propre ligne.

### Contraintes
- 1 ≤ N, Q ≤ 50 000
- 0 ≤ pᵢ, x ≤ 10⁹

> [!olympiad] Indice
> Vérifier chaque prix pour chaque client coûte N × Q opérations — trop lent pour la sous-tâche 2. Trie les prix une seule fois, puis *cherche* (leçon *L'Art de la Recherche*).
