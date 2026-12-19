# Véhicules et bords de piste

Les cinq karts utilisent les dessins de David une fois chargés.
En vue de dessus, un kart mesure 42 px à l’échelle de référence,
soit 8,4 unités de longueur. La carrosserie la plus large occupe
6,6 unités. À 390 × 844, la surface de jeu de 700 px de haut porte
la longueur à 45,94 px CSS. Les couronnes gardent leur diamètre
de 15,675 à 16,5 unités pour laisser la chaussée dégagée.
Voir les [sources graphiques et crédits](derapage-dessins.md).

## Vérification sur téléphone

Regarder les deux vues, à 360 px de large, en ligne droite puis en virage :

- Bolide Bambou : longerons verts à nœuds dorés, masque blanc du panda,
  oreilles et taches noires distinctes du cockpit.
- Chariot Feuille : carrosserie rouge et orange, grandes feuilles d'érable
  lobées dépassant sur les deux flancs.
- Drakart : museau rouge, cornes ivoire, yeux et narines ; membranes rouges
  repliées et bordées d'or, visibles au-delà des roues. À l'arrière, queue
  à crête et doubles échappements à la place du museau.
- Carrosse Tutu : corolle rose autour du cockpit, pétales alternés,
  cœur au capot et motif arrière.
- Étoilade : corps blanc et bleu, plumes latérales claires,
  grande étoile dorée dans un médaillon bleu.

Les ornements doivent rester lisibles sans masquer le bord de route, les bonus
ou les autres véhicules. En 3D, vérifier le recouvrement entre décor et kart
quand un objet passe de l'arrière-plan au premier plan.

| Thème | Décor à regarder hors piste |
| --- | --- |
| Urbaine | Pavés en arcs, trottoirs, arbres, toits parisiens, lampadaires et colonnes Morris |
| Rapide | Herbe, feuillus, pommiers, bottes, clôtures, fanions et fleurs |
| Technique | Sable, palmiers, dunes, grès, pyramides et arches |
| Ovales | Plaine violette, cratères, cristaux et dômes |
| Nature | Sous-bois, sapins, feuillus, rochers, fougères et champignons |
| Quais | Pelouse, planches, lac, bancs, lampadaires et kiosques |
| Falaises | Lande, sable, pins, granite, maisons à volets bleus, phare et voiliers |
| Slalom et BMX | Neige, sapins givrés, chalets et glace |
| Bambou | Mousse, gravier, bambous, cerisiers, lanternes et ponts rouges |
| Feuilles | Sol violet, érables, bois mort et ruines |
| Volcan | Basalte, veines de lave, cristaux orange et fumerolles |

Contrôler le raccord des motifs pendant le déplacement et la rotation
de la caméra. Les ombres sont orientées au sud-est dans le monde.

## Géométrie et coût

Le décor des circuits ordinaires est calculé à partir des normales des 96 points
de route. Les objets sont espacés, contrôlés contre la route la plus proche et
les raccourcis, avec une marge de quatre unités au-delà de leur emprise. Ils ne
sont jamais transmis au moteur. Le choix des objets ne dépend ni du temps ni de
la graine de course.

La vue de dessus incorpore grain du sol et objets dans la texture de route,
remplacée au changement de circuit. La 3D réutilise les textures de la scène dans
le pool de sprites existant : projection, visibilité et profondeur sont communes
aux autres objets. Aucun tracé Graphics du décor ordinaire n'est soumis dans une
image courante.

Maximum d'appels Graphics sur les 96 positions centrales, dessus / 3D :

| Circuit | Avant | Après |
| --- | --- | --- |
| 1 | 400 / 542 | 222 / 143 |
| 2 | 350 / 427 | 240 / 131 |
| 10 | 390 / 528 | 222 / 130 |
| K03 | 376 / 445 | 284 / 226 |

Les plafonds absolus restent 520 / 800 ; les trente circuits restent sous ces
plafonds. Le rapport JSON conserve les maxima et leurs positions témoins.

## Tests et mutations

`arcade-art-checks` enregistre les polygones réellement soumis à Graphics :
masque blanc et bambous, feuille lobée orange, membrane et museau rouges avec
cornes, pétales et cœur courbe, plumes blanches et étoile sur bleu. Chaque
véhicule a un test dans les deux vues ; un autre compare leurs signatures.
Les tests de décor couvrent les 27 circuits, les huit palettes, la marge hors
piste, le cache et l'indépendance de la graine.

Les contrôles de cadence ajoutent le circuit 2 au balayage complet des budgets.
Ils vérifient aussi la taille du kart, l'absence de nouvelle rasterisation quand
la caméra bouge, la sélection des seuls sprites visibles, leur taille projetée,
leur profondeur et la capacité du pool. Les contrôles des trente circuits et
les compteurs volontairement gonflés restent actifs.

Trois mutations à essayer :

1. Supprimer les membranes `#b8222a` du dragon : son test de signature doit échouer.
2. Ramener l'écart des objets de bord de route à la demi-largeur de piste :
   le test de marge hors piste doit échouer.
3. Détruire la texture de route à chaque image avant son dessin :
   le contrôle du nombre de générations doit échouer.
