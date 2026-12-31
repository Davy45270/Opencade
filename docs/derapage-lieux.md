# Ajouter des lieux à un circuit de Dérapage

1. Dans `src/games/derapage/places.ts`, associer l’indice de course (à partir de zéro) à une fabrique de `Tour` dans `factories`. Construire les tableaux dans la fonction. Le premier accès à `tours[indice]` mémorise le résultat.
2. Trier les `Place` par `start`, de 0 à 95. Renseigner la page, le sol, les deux séquences de bordure, la foule et les pétales. Un emplacement latéral donne le point, le dessin, l’écart et la largeur en demi-largeurs de piste. Un portique donne le point, le dessin, la hauteur et la demi-portée. Les points intermédiaires acceptent des décimales.
3. En ville, le rail suit automatiquement la limite physique et la largeur du kart. Pour un quai, renseigner les côtés en eau, les bateaux, les appuis et `coast.feet` (intervalle occupé par les pieds en fraction de demi-portée). Choisir `obstacle` sur la page du lieu qui contient l’objet.
4. Livrer dans `public/derapage/<dossier>` les paires WebP et JSON de la piste, du décor et de chaque lieu. Inclure les ombres, les profils des trois bordures, les rectangles de découpe et les deux poses de chaque groupe animé. Actualiser les empreintes dans `painting-hashes.ts`.

## Contrôles automatiques

Ajouter l’indice aux cas concernés de `derapage-tour`, `derapage-meadow` et `derapage-density` dans `tests`. Vérifier les raccords du tour, les contacts au rail, les pieds et les coques, les pages et images exactes, la visibilité dans les deux orientations, le demi-tour, le repli, la reprise et le plafond de 60 Mo. Lancer ces fichiers avec Vitest, puis les contrôles de types, de lint, de budget des images et les validateurs Dérapage de `scripts/node-checks.js`.
