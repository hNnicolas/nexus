# Performances

## Mesures — Mini Golf World (21/12/2026)

Mesurées avec l'overlay du jeu (`renderer.info`, FPS sur fenêtre d'une seconde), sur le build de production, en Chromium headless (ANGLE/Metal), sur un MacBook Apple M3.

| Profil | Prêt à jouer | Transfert | FPS | Draw calls | Triangles |
|---|---|---|---|---|---|
| Desktop 1600×900 | 2,1 s | 5,74 Mo | 60 (plafond vsync) | 181 | 689 k |
| Pixel 7 émulé | 2,6 s | 5,74 Mo | 60 | 127 | 688 k |

Le profil mobile est **émulé sur le GPU du M3** : il valide la mise en page et le chemin basse consommation, mais pas les performances d'un vrai téléphone. Aucune mesure n'a encore été faite sur appareil réel. Le temps GPU n'est pas mesuré.

## Validation serveur (rejeu)

Mesures Node 24 sur M3 : environ 10 µs par pas de simulation (120 pas par seconde de jeu).

| Partie | Ticks | Rejeu |
|---|---|---|
| Parcours complet (~90 s) | 10 800 à 12 700 | 100 à 175 ms |
| Même parcours + 10 min d'inactivité | ~83 000 | ~650 ms |

Le budget de ticks est lié au temps réel écoulé côté serveur et plafonné à 30 min : le pire cas tourne autour de 1,3 s de CPU, dans un worker. Validation complète par HTTP (worker compris) : environ 270 ms. Le worker embarque Rapier (4,3 Mo, côté serveur uniquement).

## Déjà en place

- Décor en `InstancedMesh`, modèles en GLB meshopt, textures WebP (512 px pour les modèles, 1024 px pour les matériaux).
- Rapier (WASM, ~1,5 Mo) et le jeu chargés uniquement sur la page de jeu.
- Pixel ratio plafonné (1,5 sur mobile, 2 sinon), ombres en 1024 sur mobile, résolution adaptative : −0,25 après deux secondes sous 45 FPS.
- Boucle suspendue quand l'onglet est masqué (pause automatique).
- Cache HTTP immuable sur `/assets`.

## Pistes suivantes (à mesurer avant/après)

- **Draw calls** : fougères et fleurs comportent 4 à 8 sous-maillages ; les fusionner par matériau ramènerait le décor à environ 2 draw calls par espèce.
- **Transfert** : la HDRI (1,1 Mo) pourrait passer en KTX2 ou être remplacée par un ciel analytique plus une petite carte d'environnement ; textures en KTX2/Basis.
- Les feuillages ne sont pas simplifiés (la simplification casse les cartes alpha) : prévoir un LOD par distance.
