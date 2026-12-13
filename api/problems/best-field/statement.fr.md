Une agricultrice de Sikasso a mesuré la variation de rendement de chacun de ses **N** champs, numérotés de 1 à N, par rapport à l'an dernier. Le champ *i* a varié de **vᵢ** kilogrammes (négatif s'il a moins produit).

Elle veut connaître la **plus grande** variation, et le numéro du **premier** champ qui l'atteint.

### Entrée
- La première ligne contient **N**.
- La deuxième ligne contient **N** entiers v₁ … v<sub>N</sub>.

### Sortie
Deux entiers sur une ligne : la plus grande valeur, puis le plus petit indice *i* où elle apparaît.

### Contraintes
- 1 ≤ N ≤ 50 000
- −10⁹ ≤ vᵢ ≤ 10⁹

> [!olympiad] Piège classique
> Si tu initialises ton maximum à `0`, que se passe-t-il quand toutes les valeurs sont négatives ?
