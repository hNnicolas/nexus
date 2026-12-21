# Inventaire des assets

Fichier généré par `pnpm assets:manifest`, ne pas éditer à la main.

Statuts : DISCOVERED → LICENSE_VERIFIED → DOWNLOADED → OPTIMIZED → INTEGRATED (référencé par le code d'un jeu) → TESTED (chargement vérifié par un test E2E).

Toutes les sources actuelles sont sous licence CC0 1.0 (domaine public, usage commercial autorisé, attribution non requise mais faite dans le pied de page).

| Nom | Jeu | Catégorie | Source | URL | Licence | Auteurs | Format | Taille | Statut | Optimisation | Usage |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Kloofendal 43d Clear (Pure Sky) | mini-golf-world | environment | Poly Haven | https://polyhaven.com/a/kloofendal_43d_clear_puresky | CC0 1.0 | Greg Zaal | hdr | 1157 Ko | TESTED | aucune (HDR 1k d'origine) | Ciel et éclairage d'environnement de Tropical Island |
| Coast Sand 01 | mini-golf-world | textures | Poly Haven | https://polyhaven.com/a/coast_sand_01 | CC0 1.0 | Rob Tuytel | webp | 753 Ko | TESTED | WebP 1024 px | Sable de l'île |
| Oak Wood Planks | mini-golf-world | textures | Poly Haven | https://polyhaven.com/a/oak_wood_planks | CC0 1.0 | Dimitrios Savva | webp | 528 Ko | TESTED | WebP 1024 px | Bordures en bois des pistes |
| Leafy Grass | mini-golf-world | textures | Poly Haven | https://polyhaven.com/a/leafy_grass | CC0 1.0 | Charlotte Baglioni | webp | 1064 Ko | TESTED | WebP 1024 px | Relief (normal map) du gazon |
| Rock 07 | mini-golf-world | props | Poly Haven | https://polyhaven.com/a/rock_07 | CC0 1.0 | Jenelle van Heerden | glb | 148 Ko | TESTED | GLB meshopt, textures WebP 512 px | Rochers décoratifs |
| Rock 09 | mini-golf-world | props | Poly Haven | https://polyhaven.com/a/rock_09 | CC0 1.0 | Jenelle van Heerden | glb | 137 Ko | TESTED | GLB meshopt, textures WebP 512 px | Rochers décoratifs |
| Fern 02 | mini-golf-world | vegetation | Poly Haven | https://polyhaven.com/a/fern_02 | CC0 1.0 | Rob Tuytel, Rico Cilliers | glb | 177 Ko | TESTED | GLB meshopt, textures WebP 512 px | Fougères en bordure |
| Flower Gazania | mini-golf-world | vegetation | Poly Haven | https://polyhaven.com/a/flower_gazania | CC0 1.0 | James Ray Cock, Jenelle van Heerden | glb | 412 Ko | TESTED | GLB meshopt, textures WebP 512 px | Massifs de fleurs |
| Painted Wooden Bench | mini-golf-world | props | Poly Haven | https://polyhaven.com/a/painted_wooden_bench | CC0 1.0 | Kirill Sannikov | glb | 66 Ko | TESTED | GLB meshopt, textures WebP 512 px | Banc près du départ |

## Éléments générés par le code (pas des substituts)

| Élément | Raison |
|---|---|
| Pistes, bordures, rampes, poteaux, moulin | Géométrie dérivée des données de parcours : elle doit coïncider exactement avec les colliders physiques. |
| Gazon (bandes de tonte) | Shader GLSL injecté dans un matériau PBR, relief par la normal map `leafy_grass`. |
| Océan | Shader GLSL (vagues de Gerstner, Fresnel, écume côtière). |
| Drapeaux, trous, tapis de départ | Géométrie simple + texture canvas numérotée. |
| Sons | Synthèse WebAudio, aucun fichier. |
