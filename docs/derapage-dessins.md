# Dérapage • Dessins de piste

Davy45270 a fourni les dessins suivants, adaptés sous
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) :
les trois motifs de piste, les quatre accessoires et les six vues de dessus
d’arbres des tableaux ci-dessous. Attribution : Davy45270.
Les fichiers de jeu se trouvent dans `src/games/derapage/terrain/`.
Les trois motifs proviennent de `decors/textures-piste/`. Réduction
proportionnelle à 384 px au plus grand côté puis WebP, cwebp qualité 82.

| Fichier | Original |
| --- | --- |
| bitume.webp | Piste_bitume_standard_detail.png |
| herbe.webp | Piste_herbe_texture.png |
| vibreur.webp | Piste_vibreur_bande_192x966.png |

Le sol et le bitume se répètent dans le repère du circuit. La bande de
vibreur suit la distance cumulée de chaque côté de la ligne médiane.
Les rails des villes remplacent la bande. La scène prépare le fond une
fois après décodage des images du thème et le réutilise en mouvement.

Les quatre accessoires de Davy45270 proviennent de
`references-non-validees/derapage-extraits-05-11/`. Bord transparent
rogné puis réduction à 160 px et encodage WebP qualité 86.

| Fichier | Original |
| --- | --- |
| botte_foin.webp | derapage_botte_foin.png |
| cloture_bois.webp | derapage_cloture_bois.png |
| fanions.webp | derapage_fanions.png |
| rocher.webp | derapage_rocher.png |

Les six vues de dessus existantes de Davy45270 sont recalculées depuis
`decors/arbres/sources/`, cadrées dans un carré transparent de 192 px
et encodées en WebP qualité 70. Les vues de côté restent identiques.

| Fichier dans trees | Original |
| --- | --- |
| cerisier_top.webp | Pistouille_arbre_cerisier_dessus_1024.png |
| erable_top.webp | Pistouille_arbre_erable_dessus_1024.png |
| feuillu_top.webp | Pistouille_arbre_feuillu_vert_dessus_1024.png |
| palmier_top.webp | Pistouille_arbre_palmier_dessus_1024.png |
| pommier_top.webp | Pistouille_arbre_pommier_dessus_1024.png |
| sapin_top.webp | Pistouille_arbre_sapin_dessus_1024.png, variante enneigée colorée en jeu |

Les autres motifs sont des dessins originaux en code dans `ground.ts`
et `motifs.ts`. Le catalogue de `landscape.ts` les associe aux onze
horizons. La présentation réutilise les positions physiques du moteur
et exclut les ajouts des voies principales et des raccourcis.

Les immeubles, les colonnes Morris et les lampadaires réutilisent
respectivement les vues de dessus `immeuble_dessus.webp`,
`colonne_dessus.webp` et `lampadaire_dessus.webp` de Davy45270 dans
`paris/`. Les façades, balcons, mansardes en zinc et ardoise, cours et
rotondes sont des dessins originaux en code inspirés de D-paris et de
l’horizon urbain. Le bras des réverbères et les affiches des colonnes
complètent les deux vues de dessus dans `motifs.ts`.
Dans `pine.ts`, les branches étagées découpent la texture de
`sapin_top.webp`. Le dessin ajoute des aiguilles claires en forêt
et sur la côte, et des couches de neige en montagne.

Sur les ovales, les éventails d’améthyste, les géodes étoilées et les
prismes bleutés sont des dessins originaux en code dans `motifs.ts`.
La soucoupe posée et les facettes des grands cristaux reprennent la palette
de l’horizon « galaxie étoilée ». Les arbres nus de Feuilles Folles reprennent
les silhouettes tortueuses du « manoir hanté ». Ces dessins originaux en code
sont tracés dans `motifs.ts`, avec une silhouette de cristal dans `scenery.ts`
pour la vue de côté et le chargement.

## Dessins peints

Les dessins peints du dossier `public/derapage/` (pilotes et karts, décors,
panoramas, façades, arbres, obstacles, effets et interface) ont été faits avec
un outil d'images par IA à la demande de Davy45270. Ils sont sous
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/),
attribution Davy45270. Exception : les sept arbres de
`public/derapage/lot1/arbres.webp` gardent la licence MIT du dépôt.
