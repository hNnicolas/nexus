# Modèles candidats

Sources vérifiées mais pas encore intégrées. Même règle que `sources.json` : CC0 ou CC BY, aucun modèle repris d'un jeu, d'un film ou d'une marque.

## Packs CC0 sur GitHub (téléchargeables sans compte)

Tous publiés par Kay Lousberg sur `github.com/KayKit-Game-Assets`, licence CC0 vérifiée dans `LICENSE.txt`, modèles en glTF.

| Pack | Contenu | Usage prévu |
|---|---|---|
| City Builder Bits 1.0 | 8 immeubles, routes, voitures, feux, mobilier urbain | Neon City (voitures et mobilier intégrés), NeoCity |
| Prototype Bits 1.0 | 72 modules : murs, rampes, escaliers, cibles, pièces | Party Rush |
| Dungeon Remastered 1.0 | Donjon modulaire (dépôt sans glTF à la racine, à vérifier) | Dungeon Zero |
| Character Pack Adventures 1.0 | Personnages animés | Dungeon Zero, NeoCity |
| Character Pack Skeletons 1.0 | Ennemis animés | Dungeon Zero |
| Furniture Bits, Restaurant Bits | Intérieurs | NeoCity |
| Halloween Bits | Décor saisonnier | Parcours de mini-golf saisonnier |
| Medieval Hexagon Pack | Tuiles hexagonales | — |

Les ports Godot des packs Quaternius (Modular Sci-Fi, Ultimate Spaceships) sont CC0 mais livrés en `.tscn` : inutilisables sans repasser par les fichiers d'origine.

## Sketchfab

Plante tropicale, barque, coffre, cristal, tour, barrière laser et terminal sont intégrés (voir `ASSET_MANIFEST.md`). Les prochains se cherchent avec l'API publique (`/v3/search?downloadable=true&license=cc0` ou `by`) puis se vérifient comme dans `scripts/assets/fetch-sketchfab.mjs`.

Écartés : modèles tirés de licences existantes (Halo, Le Cinquième Élément, DeLorean, Half-Life), enseigne cyberpunk animée (782 Ko, 18 matériaux).
