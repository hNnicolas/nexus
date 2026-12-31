# Architecture

## Couches

| Couche | Emplacement | Responsabilité |
|---|---|---|
| Site | `apps/web` | Pages, catalogue, lanceur, HUD accessible, comptes. Aucun calcul de jeu. Relaie `/api/*` vers l'API. |
| API | `apps/api` | Comptes, sessions, ouverture et validation des parties classées, classements. |
| Temps réel | `apps/realtime` | Salles en ligne sur Cloudflare Workers + Durable Objects : sièges, ordre et diffusion des coups. |
| Jeu | `games/<slug>` | Simulation, rendu, entrées. Exporte `mount(container, options)` et ne dépend pas de React. |
| SDK | `packages/game-sdk` | Contrat entre un jeu et la plateforme. |
| Types | `packages/shared-types` | Manifestes de jeux, profils, scores. |
| Maths | `packages/dmath` | sin/cos polynomiaux et longueurs : seules fonctions autorisées dans une simulation rejouée. |

Un jeu communique avec la page uniquement par callbacks (`onState`, `onProgress`, `onError`, `onResult`). L'état n'est émis que lorsqu'il change, donc React ne re-rend pas à chaque frame.

## Mini Golf World

```
course.ts      Données des trous + transformations partagées (physique = rendu)
rules.ts       Règles pures (tests unitaires)
dmath.ts       sin/cos polynomiaux et quaternions sans trigonométrie (déterminisme inter-moteurs)
physics.ts     Monde Rapier déterministe, pas fixe 120 Hz, WASM chargé à la demande
simulation.ts  Machine d'états par ticks (intro → visée → roulement → trou → fin), journal des tirs, rejeu
headless.ts    Point d'entrée sans rendu, importé par l'API
scene/*        Environnement, pistes, décor instancié, matériaux
shaders/*.glsl Gazon (injecté dans un matériau PBR), océan
input.ts       Souris, tactile, clavier, manette
audio.ts       Effets synthétisés en WebAudio
game.ts        Rendu, caméra, entrées, audio, annonces : consomme les événements de la simulation
```

Les colliders et les maillages viennent des mêmes fonctions (`floorBox`, `rampBox`, `wallBox`) : ce que le joueur voit est exactement ce sur quoi la balle roule.

## Kart Universe

- **Physique arcade maison**, pas Rapier : le kart est un point avec une direction unitaire, une vitesse longitudinale et une glisse latérale amortie. Réglable (adhérence, drift, mini-turbo), sans WASM, et déterministe par construction : uniquement `+ − × ÷ sqrt` et le `sinCos` de `@nexus/dmath`.
- **Circuit** : spline Catmull-Rom fermée échantillonnée tous les mètres (tangente et courbure précalculées). La position d'un kart est projetée sur la ligne médiane en ne cherchant qu'autour de sa dernière position. Asphalte, bande d'herbe puis mur qui renvoie la composante normale de la vitesse.
- **Tours** : deux points de passage aux tiers du tour ; repasser la ligne à reculons annule le tour.
- **IA** : vise un point devant elle sur sa trajectoire et vise la vitesse √(adhérence / courbure max à venir). Profils différents par pilote, aucun hasard.
- **Preuve** : seuls les changements d'entrée sont enregistrés `{tick, throttle, steer, drift}` ; `replayTimeTrial` rejoue un contre-la-montre et donne le temps qui fait foi. Le test de déterminisme multi-moteurs couvre le golf et le kart.
- **Habillage du bord de piste** (`scene/trackside.ts`, commun aux trois circuits) : gradins remplis de public (une seule `InstancedMesh`, spectateurs qui sautillent dans le vertex shader), public debout aux sorties de virage, panneaux publicitaires fictifs, drapeaux, grillages et rails de sécurité (Sketchfab, CC BY), plots, montgolfières. Mesuré : 225 à 255 draw calls et 500 à 570 k triangles sur desktop, 113 à 126 draw calls et 240 à 260 k triangles sur mobile, 60 i/s.
- **Trois circuits** : la Vallée du Couchant (style `day`, `setting: "valley"`) reprend le tracé en T du modèle « Track » de Mauro3D (CC BY), relevé vu de dessus puis mis à l'échelle ; collines, soleil bas. Les circuits qui se croisent (pont) ne sont pas repris : la simulation est en 2D.
- **Circuits qui se croisent** : un kart n'est projeté que sur son propre tronçon (recherche locale autour de son index), donc deux tronçons peuvent se couper. Le Huit Émeraude se croise à plat (tracé repris de « Race Track / Low Poly » de Mauro3D) ; le Viaduc des Lagons passe sur un pont au-dessus de deux lignes droites (tracé repris du circuit d'elhayel77). Les points de contrôle prennent une hauteur facultative ; karts, boîtes, mines et drones portent la hauteur de la chaussée, et deux objets à plus de 2 m d'écart ne se touchent pas. Au rendu, murs, vibreurs et liserés s'ouvrent au croisement, le second passage d'asphalte est très légèrement surélevé, le viaduc a son tablier, ses flancs et ses piles (jamais posées sur une route), et les bandes larges sont bornées au rayon du virage pour ne jamais se replier. Le test de tracé n'autorise un rapprochement que pour un croisement franc (40° au moins) ou sur deux niveaux. Mesuré : 232 et 240 draw calls, 671 k et 527 k triangles sur desktop ; 120 et 108, 320 k et 235 k sur mobile ; 60 i/s.
- **Décor tout en modèles** : spectateurs Mini Characters (Kenney, CC0) dans de vraies tribunes du Racing Kit. Les sièges sont trouvés par lancer de rayons sur le modèle de tribune, puis chaque personnage est figé dans sa pose (assis ou debout) en appliquant sa peau une fois au chargement et instancié (`scene/crowd.ts`). La foule est plafonnée (420 sur desktop, 160 sur mobile), répartie au hasard sur toutes les places, et ne projette pas d'ombre. Barrières rouges et blanches, feux de départ, voitures de course garées, zone de chantier, lampadaires, équipes de caméra, rochers du Nature Kit repeints, bateaux et bouées du Watercraft Kit, piles du viaduc du City Kit Roads.
- **Décor statique regroupé** (`scene/batch.ts`) : toutes les copies des modèles qui partagent un matériau deviennent un seul maillage. 171 à 199 draw calls et 440 à 930 k triangles sur desktop, 85 à 99 et 180 à 405 k sur mobile, 60 i/s.
- **Caméra sous un pont** : quand un tablier d'un autre tronçon passe au-dessus du kart ou de la caméra, celle-ci descend sous le tablier et se rapproche, puis reprend sa place en douceur.
- **Pilote automatique** (`?pilote=auto`) : le kart du joueur est conduit par l'IA, pour les démonstrations et les captures ; aucun temps n'est retenu.
- **Deux mondes**, selon le style : la Boucle Aurora (style `neon`, colonie KayKit de nuit) et le Circuit des Falaises (style `day` : île au soleil, mer animée, falaises low-poly, tribunes, stands et banderoles du Racing Kit de Kenney, piles de pneus, panneaux fléchés et ballons dans les virages). Seul le décor du circuit choisi est téléchargé. Un test vérifie pour chaque circuit que deux portions de piste ne se touchent jamais et que les IA terminent la course.
- **Objets** (course contre l'IA uniquement, option `items` de `createRace`) :
  - 12 boîtes holographiques en trois rangées, réapparition après 4 s ;
  - tirage pondéré par la place, avec un générateur à graine : même graine et mêmes entrées, même course ;
  - quatre objets originaux : propulseur ionique (turbo), mine gravitique posée derrière soi, bouclier plasma (6 s, arrête une attaque), drone traqueur qui suit la piste jusqu'au kart devant ;
  - un impact provoque un tête-à-queue d'1,2 s (plus de gaz ni de direction, vitesse divisée par trois) ; la rotation du kart est purement visuelle.
  - Le contre-la-montre crée sa course sans objets et l'enregistreur ignore la touche objet : les preuves et `SIM_VERSION` ne changent pas.
  - Le rendu des boîtes, mines, drones et boucliers tient en quelques `InstancedMesh` (`scene/items-mesh.ts`), avec les modèles Sketchfab du drone et de la mine (géométrie du code en repli) ; l'IA utilise ses objets par règles simples (turbo en ligne droite, mine quand on la colle).
- **Rendu** : `mountKart` charge d'abord les assets (karts Kenney Car Kit, colonie KayKit Space Base Bits, textures Poly Haven, tous CC0, via `pnpm assets:fetch`), puis monte la scène Three.js. Piste, murs et néons sont extrudés le long de la spline : ils coïncident avec la simulation. Le décor est placé de façon déterministe hors des murs et instancié (une `InstancedMesh` par pièce de modèle). Chaque kart garde le modèle d'origine ; seule la carrosserie et le pilote sont teintés aux couleurs de l'écurie. Si un asset manque, le kart et le décor retombent sur la géométrie du code.
- **Budget GPU** : bloom (`UnrealBloomPass`, seuil 1, seuls les néons le dépassent) et ombres réservés aux écrans non tactiles ; si le framerate passe sous 45 i/s deux secondes de suite, le bloom est coupé, puis la résolution baisse. Mesuré en local : 186 draw calls et 277 k triangles par frame sur desktop (ombres et bloom compris), 70 à 91 draw calls et 112 k triangles sur mobile. Chaque pilote est un personnage glTF (Sketchfab, CC BY) : pose figée sur la première image de son animation (`pose` dans `sources.json` ne garde qu'elle), bassin calé sur le siège, triangles sous le plancher retirés, maillages non animés fusionnés par matériau. Tours, barrières laser et terminaux (Sketchfab) sont posés au sol à une hauteur imposée et recentrés sur leur emprise, leur origine d'export étant arbitraire. Le kart du joueur est l'Atomic Go-Kart (Sketchfab, CC BY), une seule pièce sans roues séparées, avec le pilote Kenney assis dessus.
- L'interface React (HUD, pause, résultats) ne reçoit qu’un état résumé, publié seulement quand il change.

## Sakura World (exploration)

Le paquet `games/kawaii-town` contient deux modes sur un socle commun (`scene/stage.ts` : rendu, ciel, lumières, chargement de la ville et des personnages, grille praticable). `/games/kawaii-town/play` lance l'exploration, `?mode=matsuri` le défi chronométré.

```
world/        logique pure, testée sans rendu
  controller  marche, course, saut et gravité sur la grille praticable
  pathfind    A* 8-connexe, lissage par lignes de vue
  walker      suivi de chemin des habitants et des animaux
  quests      huit missions : étapes, validation automatique, récompenses, déblocages
  fishing     pêche : lancer, attente, touche, combat dans une jauge (mode « pêche facile »)
  garden      potager : planter, arroser (12 h d'humidité), pousser en heures de jeu, récolter
  weather     saisons de cinq jours, météo par demi-journée tirée d'un hachage du jour (rien à sauvegarder)
  npcs        habitants : routine horaire (travail, place du soir, maison), répliques selon les missions
  items       objets : icône, catégorie, rareté, prix, effet
  progress    sac, économie, personnages, sauvegarde versionnée (v1) et relecture défensive
scene/        rendu : orbit (caméra 3e personne), petals, city, minimap, walkgrid
explore.ts    boucle de jeu : entrées, interactions (E), animaux, objets à ramasser, journée de 18 min
```

- **Collisions** : le contrôleur reste sur la grille praticable déjà calculée pour le matsuri (rendu de hauteurs vu de dessus). Murs, eau et toits sont hors d'atteinte, même en sautant ; une marche de plus de 50 cm demande un saut. Rapier n'est pas utilisé ici : des colliders en maillage pour des dioramas de plusieurs centaines de milliers de triangles coûteraient plus cher pour le même résultat.
- **Caméra** : orbite à la souris, au doigt, au stick droit ou au clavier (U, O, C pour recentrer), rapprochée quand un mur s'interpose.
- **Habitants** : Momo, Hana, Kaito, Yuki et Ren suivent un chemin A* selon l'heure et rentrent chez eux la nuit. Animaux Cube Pets de Kenney (CC0) animés : Mochi le chat suit le joueur pendant sa mission, le renard le guide jusqu'à sa tanière.
- **Sauvegarde** : `localStorage` (`nexus:sakura:save`), automatique toutes les 30 s, à chaque étape de mission et à la pause, ou manuelle. Le JSON reste sous quelques kilooctets, IndexedDB n'apporterait rien. Une version future ou un fichier corrompu sont ignorés, chaque champ invalide reprend sa valeur par défaut.
- **Diagnostic** (F3) : images/s, durée d'image, temps CPU de mise à jour, appels de dessin, triangles, géométries et textures relevés par le moteur. La mémoire GPU n'est pas affichée : WebGL ne l'expose pas.
- **Qualité** basse, moyenne ou haute : densité de pixels et ombres.
- **Pêche** : à l'étang du sanctuaire, avec la canne prêtée par Ren ou achetée chez Momo. Medaka, carpe koï et koï dorée (plus fréquente la nuit). Après la touche, maintenir E fait monter la zone, la relâcher la fait descendre : le poisson doit y rester jusqu'à remplir la prise. La jauge est mise à jour directement dans le DOM, sans re-rendu React ; la prise est un `progressbar`, l'état « dans la zone » est écrit en toutes lettres. Les carpes de l'étang sont procédurales.
- **Saisons et météo** : printemps (pétales de sakura), été, automne (feuilles d'érable), hiver (neige qui tient au sol jusqu'au printemps). Beau temps, nuages, pluie ou neige : ciel désaturé, soleil et ombres voilés, brouillard plus proche, pluie en traits et neige en flocons autour du joueur (un appel de dessin chacune, rien si l'utilisateur préfère moins d'animations). La pluie arrose le potager et attire les koï dorées ; son bruit est synthétisé (bruit filtré), sans fichier audio. Le HUD écrit saison et météo en toutes lettres.
- **Potager** : six parcelles au jardin de la vieille ville (Nature Kit de Kenney, CC0). Navet, carotte, potiron ; une plante ne pousse que dans une terre humide, assombrie après l'arrosage. Parcelles et carnet de pêche sont sauvegardés ; une ancienne sauvegarde reçoit un potager vide et les nouvelles missions débloquées.

## Lantern Duel (combat)

Le paquet `games/lantern-duel` sépare la simulation du rendu :

```
fighters.ts   dix-huit combattants originaux : statistiques, attaques (images de mise en route, frappe, récupération), portée, recul ;
              coup bas, balayage et projection communs, dérivés des coups rapide et fort de chacun ; la liste des coups précise
              les traits de chacun (projectile haut, à parer accroupi, saisie indégageable, armure, mise au sol)
sim.ts        match à 60 images/s, sans rendu ni hasard : garde en reculant ou touche de garde, debout ou accroupie (bas + arrière) ; coups bas
              et balayages à parer accroupi, attaques sautées plongeantes à parer debout, projectiles hauts qui passent au-dessus d'un
              adversaire baissé ; projection au contact (rapide + fort, en arrière de l'autre côté), imparable, dégagée dans ses dix
              premières images, impossible à la sortie d'une garde ; saisies de commande (technique ou furie) imparables et
              indégageables ; coups plongeants au sol (à parer debout) ; parades qui annulent un coup au corps
              à corps reçu pendant leurs images actives et ripostent (une saisie les prend) ; ruées qui traversent l'adversaire ;
              salves de projectiles (seul le dernier met au sol), projectiles de furie qui traversent les autres,
              pièges posés au sol, projectiles qui reviennent vers le lanceur ; coups qui usent davantage la garde ;
              esquive (garde + direction ou double appui), sauts,
              projectiles qui s'annulent, manipulations (quart de cercle, dragon, double quart de cercle) lues dans
              l'historique des directions, enchaînements annulés sur un coup qui a porté (trois rapides, fort, technique,
              furie), contres, jongles limités, dégâts dégressifs, armure, mise au sol, arrêt sur image, jauge de furie,
              jauge d'étourdissement (coups nets, davantage en contre ; pleine, le combattant titube, écourté en martelant les touches,
              réveillé au premier coup reçu), jauge de garde (entamée par chaque coup paré ; vide, garde brisée et combattant ouvert),
              manches de 99 s, deux manches gagnantes, issue de chaque manche (K.-O., parfait, furie, temps, égalité) et manche décisive ;
              données d'image de chaque coup porté (mise en route, avantage) ; entraînement sans chrono ni K.-O. (furie pleine, santé
              rendue après 45 images au calme), partenaire immobile, en garde haute, basse ou changeante, qui saute ou riposte
props.ts      accessoires tenus en main et objets lancés, rattachés aux os des mains
ai.ts         ordinateur en trois niveaux (temps de réaction, garde, enchaînements, anti-aérien), à graine ; partenaire d'entraînement
              immobile, en garde, qui saute ou qui riposte ; saisie de commande contre une garde tenue, parade sur un coup qui part de près,
              ruée traversante à mi-distance ; l'arcade (côté interface) enchaîne tous les autres combattants,
              faciles, puis normaux, puis difficiles
score.ts      barème de l'arcade : 10 000 par manche gagnée, santé et secondes restantes (gardées dans `RoundResult`), parfait et furie ;
              l'interface cumule les combats gagnés, compte les continus et garde le record par combattant sur l'appareil
game.ts       rendu Three.js vu de côté : positions interpolées entre deux images du sim, demi-tours adoucis, gestes fondus
              même quand un coup rejoue le même clip (seconde instance), chaînes alternant les gestes, étincelles, flammes des attaques de zone, anneau de parade, secousses,
              ralenti du K.-O. décisif, annonces de fin de manche ; en entraînement, historique des entrées du joueur 1 et
              enregistrement du partenaire (R : le joueur le pilote dix secondes au plus, T : il rejoue en boucle, vu de son côté) ;
              sons Kenney (CC0, OGG d'environ 10 Ko : coups, gardes, chutes, cloche, froissements, fanfares) chargés seulement
              son actif, plusieurs prises tirées au hasard, panoramique selon la position du coup, tonalité synthétique en repli
```

- **Personnages** : Universal Base Characters de Quaternius (CC0), deux corps humains (≈ 420 Ko chacun) et un lot de coiffures rattachées au squelette du corps par nom d'os. Les tenues (gi, débardeur, pantalon, ceinture, bandes de mains) n'ajoutent aucun fichier : `avatar.ts` les peint dans le shader d'après l'os dominant de chaque sommet et les gonfle le long de la normale.
- **Personnages Sketchfab** (CC BY 4.0, crédités) : Tetsu (Warrior Monk, bigrad1), Brann (Boxing Character, Tishkok), Telimia (Telimia | Original work, Partaevil), Kaede (Kunoichi, Otherspectre), Sora (Saboteur Ninja, klava88), Shin (Cyber Agent / Universal TYPE, APO), Runa (Valeria Stormblade, Limitpixel), Mika (SWIPE, SomeDude), Elle (Elle - Sci-Fi Anime Girl, Kai Sama), Akane (Female Samurai Animated, Deanvu), Shura (Female Oni Hirai Yumeko, Deanvu), Ayame (KUNOICHI AYAME, p3), Gorō (Ronin - Stylized Character, Kero.Los), Rin (Martial Artist, Isiac DaGraca), Vesna (The Winged Huntress, Marcus Rain Skoog), Diane (Diana, The Female Knight vol.2, outcast945), Taila (Taila | Original work, Partaevil) et Kayn (Kayn.song, APO), modèles complets sur squelette Mixamo (éventuellement suffixé « .L/.R »), HumanIK, Biped, VRoid, métarig Rigify ou Rigify ancien (os ORG-), à préfixes l_/r_ ou à noms maison suivis de caractères illisibles à l'export (220 à 900 Ko). Le pipeline convertit les matériaux spéculaire/brillance, que three.js ne lit plus, et retire les accessoires inutiles : maillages entiers (`dropMeshes`) ou triangles portés par un os d'arme (`dropJoints`, le sabre fondu dans le corps) ; un maillage rigide rangé hors du squelette est rattaché à un os (`attach`, la jupe d'Ayame au bassin), un os d'arme qui pend de la racine à la main qui le tient (`adoptJoints`, l'épée de Diane), les os DEF- d'un Rigify exporté sans contraintes à leur os ORG- (`rigifyDef`, aussi quand l'ORG le plus proche n'est pas le bon : la tête de Rin pendait du cou), et des os exportés tournés par rapport au maillage reprennent leur orientation de liaison relative au parent (`straighten`, cou et tête de Rin) ; un Rigify exporté à plat retrouve sa hiérarchie (`rigifyFlat` : visage et cheveux sous la tête, jambes et jupe sous le bassin, épaules sous le buste, bras sous les épaules) et des matériaux sans éclairage à couleur émissive passent en couleur de base éclairée (`emissiveBase`, Taila). Un squelette dont « Spine » est au même point que le bassin prend le premier os de la colonne au-dessus pour son repère. `rig.ts` leur transpose les clips UAL au chargement, en espace monde : l'orientation d'ensemble est d'abord alignée sur un repère du bassin (haut / gauche-droite), ce qui gère les modèles tournés vers l'arrière, puis os par os, en visant un même descendant apparié des deux côtés (les clavicules d'un Biped pendent du cou) ; chaque os cible reçoit ensuite la rotation de son homologue depuis le repos ; le bassin ne garde que son mouvement vertical, à l'échelle de la jambe. Seuls les gestes du combattant (ses coups, sa garde `idle`, sa marche `walkClip`, sa victoire `winClip`, et les états communs) sont transposés. Les gestes accroupis (`Crouch:<clip>`) sont composés au chargement : le haut du corps du coup sur les jambes figées de `Crouch_Idle_Loop`. Après l'animation, `applyGaze` redresse cou et tête vers l'adversaire (les gardes UAL baissent la tête). Les accessoires tenus en main (`props` : kunaï d'Ayame, shuriken de Sora, lanterne de Telimia ; Sketchfab, CC BY) sont des modèles séparés que `props.ts` rattache à l'os de la main, alignés sur l'axe avant-bras → main (squelettes sans doigts compris) ; une lanterne pend à la verticale et s'éclaire, redressée après chaque pose. Un projectile peut emporter son objet (`projectile.model`) : le shuriken tourne dans son plan, le kunaï file pointe en avant. L'écran de sélection montre un portrait par combattant (`apps/web/public/images/games/lantern-duel`, webp 240×320 sur fond transparent, environ 12 Ko), rendu dans sa pose de garde par `pnpm --filter @nexus/web portraits:duel`, avec une illustration par combattant (`<id>-art.webp`, 400×520 : pose signature `art` en contre-plongée, éclairée à sa couleur) montrée sur son emblème kanji (`emblem`) sous la grille et dans le face-à-face du chargement ; titre, présentation, statistiques et techniques restent en description des boutons radio pour les lecteurs d'écran.
- **Animations** : Universal Animation Library 1 et 2 (CC0, même squelette), réunies par le pipeline (`kind: "animations"`) en une bibliothèque sans maillage de 24 clips (≈ 520 Ko au lieu de 15,7 Mo) ; seules les rotations des os et la translation du bassin sont gardées, pour ne pas imposer les proportions du mannequin. En jeu, les clips sont remis sur place et le bassin est mis à la hauteur de chaque corps ; la durée de chaque clip est calée sur celle de l'attaque.
- **Techniques** : en plus des coups rapide, fort, spécial et de la furie, chaque combattant a deux techniques : avant + spéciale (`tech` : boule de feu, onde au sol, charge…) et bas + spéciale (`rise` : uppercut ou envol, élan vertical `launch`). Des touches directes (U / I, 4 / 5, LB / LT, deux boutons tactiles) les déclenchent sans combinaison. L'onde rase le sol (`projectile.y`) et passe sous un saut.
- **Effets** : les projectiles combinent un cœur de rubans 3D (`duel_knot`, teinté à la couleur du combattant ou `projectile.color`) et des sprites additifs d'un atlas Kenney (`duel_fx.webp`, type d'asset `sprites`) : halo, flamme, traînée, éclats d'impact. Une réserve fixe de sprites est réutilisée, sans allocation en combat. Les clips d'attaque suivent les images du sim : l'impact du clip (`IMPACT`) tombe sur la première image active. Le nom des techniques n'est annoncé qu'aux lecteurs d'écran.
- **Gestes propres** : coups de pied et de poing en mocap ACCAD (avant, latéral, arrière, hache, croissant, croissant retourné, roundhouse, roundhouse au corps, retourné, poussé, double ; jab, cross, crochet, uppercut et revers des deux mains, crochet au corps), et deux combinaisons composées de plusieurs prises (option `parts` : jab, cross, crochet, uppercut pour la furie de Brann ; même série au corps pour celle de Shin), les premières images de chaque prise partant de la dernière pose de la précédente. Tous ont au moins un coup de pied, souvent leur technique montante en coup sauté, sauf Brann, boxeur ; un coup bas tiré d'un coup de pied rapide reprend le jab accroupi. Les combattants à mains nues parent avant-bras levés devant le visage (`blockClip`, garde haute ACCAD, debout et accroupie) plutôt qu'à l'épée, et avancent ou reculent en pas chassés poings hauts (`walkClip`, avance en garde ACCAD jouée à l'envers pour reculer). L'esquive (double appui) est un pas glissé en avant ou en arrière selon sa direction (avance et recul rapides ACCAD), pour tous ; la roulade ne sert plus qu'aux coups qui l'emploient. Entrées et provocations : la première manche s'ouvre sur 2,5 s d'entrée par combattant (`introClip` : mise en garde, relevé depuis le genou, échauffement ou salut ACCAD) ; la provocation (`Btn.taunt`, Y, 7, Select, bouton tactile) laisse sans défense pendant 80 images et, si elle va au bout du geste, retire un quart de jauge de furie à l'adversaire (`tauntClip` : appel des mains ou bras ouverts). Annonces d'arcade : « Premier coup ! » sur le premier coup qui porte dans la manche (`opened` du match), « Riposte ! » quand un coup part dans les 3 images qui suivent la reprise de la main (fin de garde, de coup encaissé, d'étourdissement ou réveil, compteur `freed`) et porte d'emblée ; ni l'une ni l'autre en entraînement. Voix (`voices.ts`, CC0) : trois voix de femme (cicifyre : vive, médiane, posée) et cinq d'homme (quatre de HaelDB, une de qubodup), une par combattant à sa hauteur (`voice.pitch`, vitesse de lecture), jamais la même paire voix-hauteur pour deux combattants. Cri sur un coup rapide une fois sur deux, à chaque coup fort, technique ou furie, plainte sur un coup reçu, cri de K.-O. plus lent, souffle au relevé rapide et au dégagement ; une seule voix par combattant à la fois. Seules les voix des deux combattants du duel sont chargées. Annonceur Kenney en anglais (manche, « Fight », parfait, temps, égalité, victoire ou défaite contre l'ordinateur), muet en entraînement. Chaîne d'assets : les WAV et FLAC passent par `scripts/assets/audio.mjs` (silences coupés pour que le cri tombe sur le coup, pic normalisé, mono 22 kHz, `oggenc`). Commandes de combat : chaque combattant a, en plus de ses coups rapide, fort, spécial, technique (quart de cercle avant), d'envol (dragon) et de sa furie, une technique du revers (`rev` : quart de cercle arrière ou arrière + spéciale ; tourbillon, piège posé, tir qui revient, ruée blindée ou parade selon le combattant) et un coup de commande (`command` : avant + coup fort, le plus souvent plongeant, à parer debout, pour mélanger avec le balayage). Coup fort appuyé avec une technique : version renforcée (`exSpecial`, `exTech`, `exRise`, `exRev`, dérivées par `reinforce`) pour un quart de jauge, plus rapide, plus forte, un coup de plus, qui renverse, blindée au corps à corps ou au tir plus vif ; un tir renforcé traverse un tir ordinaire. L'IA s'en sert selon son niveau. Relevé rapide : au sol après une chute légère, une touche d'attaque ou de garde ramène le réveil à 18 images (au lieu de 50), avec arrière en roulant pour reprendre de la distance ; interdit après une chute lourde (furie, projection, saisie de commande, `hardDown`). L'IA s'en sert selon son niveau. Gardes et victoires par combattant : boxe sautillante (Brann, Elle, Taila), lanterne tenue (Telimia), marche d'oni (Shura), salut (Tetsu, Telimia, Akane, Ayame, Diane), bond poing levé, poings brandis ou provocation pour les autres ; la victoire se joue une fois et reste figée. Un coup bas enchaîné ne reprend pas un coup de pied accroupi.
- **Paumes jointes** : le clip `Palms_Thrust` est composé à l'optimisation (option `compose` de `duel_moves`) à partir de poses figées des clips Quaternius `Spell_Simple_Enter` et `Push_Loop` ; les clavicules sont recalculées pour que les bras gardent leur visée quand le buste se penche moins. Pendant la mise en route d'un tir d'énergie, la boule se forme entre les mains.
- **Duel en ligne** (`netplay.ts`, salle `DuelRoom` du Worker temps réel) : lockstep à délai d'entrée. Chaque entrée locale s'applique 4 images plus tard (`INPUT_DELAY`, ~67 ms) ; une image ne se joue qu'avec les entrées des deux sièges, sinon le combat attend (« En attente de l'adversaire… »). Le serveur ne simule rien : il vérifie la continuité des entrées, les relaie à l'autre joueur et les garde en mémoire pour un retour après reconnexion (le client rejoue alors le combat depuis l'image 0, sans attendre l'horloge). Une empreinte de l'état (`stateHash`) est échangée toutes les 2 s pour détecter une désynchronisation. Le sim n'utilise que des opérations arithmétiques de base, identiques d'un moteur JavaScript à l'autre. Pas de pause en ligne.
- **Arènes** (`stages.ts`) : dojo, sanctuaire, temple des nuages, grand cerisier ; chacune déclare son ciel, ses lumières, ses sols Poly Haven (couleur, relief, rugosité ; couleur seule sur mobile modeste) ses modèles de fond et ses accessoires (`props` : taiko, râtelier, paravents, torii, brûle-parfum, bambous, palissades, ombrelles, seaux ; Sketchfab CC BY et Poly Haven CC0), plus des murets de pierre texturés en couleur seule. Le dojo est une salle fermée (`hall.ts`) assemblée à partir du kit Machiya (xervolt, CC BY) : cloisons, fenêtres shōji, tokonoma et rouleau, plafond à caissons, suspensions, tatamis et plancher, un `InstancedMesh` par pièce du kit (une vingtaine d'appels de rendu), en matériaux de Lambert sans relief et ombres sur le sol seulement, pour rester fluide en rendu logiciel. En plein air, un ciel peint en shader (`sky.ts` : dégradé, lune et halo, bancs de nuages, deux lignes de montagnes) donne sa couleur à la brume, et le sol file jusque sous la caméra. La résolution s'adapte : sous 40 images/s le rendu perd des pixels (jusqu'à 0,4), puis les ombres de la lune ; il remonte quand la machine suit. Seule l'arène choisie est chargée.
- **Mobile** : commandes tactiles semi-transparentes dans les coins (cibles de 48 px au moins), barre du haut compacte tant que l'écran n'est pas à la fois large et haut (variante `roomy`), cadrage plus serré et plus haut avec les commandes tactiles.
- **Caméra** : distance calculée pour que les deux combattants et une marge tiennent dans le champ, quelle que soit l'orientation ; elle ne sort jamais des bords de l'arène, plus large dans le décor que l'arène elle-même.
- **Entrées** : clavier (deux joueurs sur le même clavier), manettes, boutons tactiles. Un appui plus bref qu'une image est conservé jusqu'à l'image de simulation suivante.
- **Accessibilité** : santé et furie en `meter` avec valeur écrite, temps restant lisible, annonces (« Combattez ! », « K.-O. ! », vainqueur) dans une région `status`, pause en fenêtre modale.

## Kawaii Town

- **Matsuri** : une journée de 10 h à 19 h (4 min). Trois des cinq stands de la ville (food truck, yatai, kakigōri, restaurant Kawazuya, soba Inakaya) passent commande à la fois ; la patience tient compte de la distance à parcourir. Le joueur ramasse les friandises demandées (six au plus) et sert à temps : combo jusqu'à ×3, pourboire, rush de midi ×1,5 ; commande perdue, le combo retombe. Distributeurs : 7 s de turbo. Objectifs : trois étoiles (2 500, 5 000, 8 000 ¥), feu d'artifice dès la première. Cinq tampons de lieux célèbres (300 ¥ chacun) remplissent un carnet gardé dans le navigateur, qui débloque des personnages.
- **Simulation** (`sim.ts`) à 60 Hz, sans rendu, à graine : même graine et mêmes entrées, même partie. Déplacement sur une grille praticable avec glissement le long des obstacles.
- **Grille praticable** (`scene/walkgrid.ts`) : le décor statique est rendu une fois vu de dessus en orthographique dans une cible flottante qui écrit la hauteur monde ; une case est praticable si elle est atteignable depuis le départ par marches de 45 cm au plus, sous un plafond de 3 m (le pont et les auvents restent praticables, les murs non). Pas de collision à modéliser à la main pour la ruelle du diorama.
- **Ville** (`scene/city.ts`), environ 190 × 210 m : gare et voie de métro, place de Hachikō, shōtengai, vieille ville et canal, carrefour des néons, colline du sanctuaire (torii, bassin et pont, pagode, pavillon de la cloche, allée de stands). Modèles Sketchfab CC BY et Kenney/KayKit CC0, listés dans `assets/sources.json`. Les dioramas sont posés au niveau de leur rue, la hauteur la plus fréquente des faces tournées vers le haut. Guirlandes de chōchin instanciées et bannières nobori peintes sur canvas ; les lanternes s'allument au crépuscule. Moins de pâtés de maisons et de stands en mode économie.
- **Lecture** : mini-carte dessinée depuis la grille praticable, vue carte de dessus (touche M), flèche au sol vers la cible la plus utile. Le HUD répète en texte chaque commande avec sa distance, sa direction et sa patience en `meter`. Joueur et habitants : Mini Characters de Kenney (CC0) ; les os homonymes, suffixés par le loader, sont renommés pour partager les mêmes clips.

## Parties classées : validation par rejeu

```
Jeu (navigateur)                    Site /api/* (relais)          API                       Worker
runs.start ───────────────────────────────────────────────────▶ Run OPEN, horodatée
… partie : chaque tir est enregistré { tick, vx, vz }
runs.finish(score, preuve) ───────────────────────────────────▶ OPEN → VALIDATING ──────▶ rejoue la partie
                                                                VERIFIED + XP  ◀──────── carte de score
                                                                ou REJECTED (raison conservée)
```

- Le serveur ne croit que son propre rejeu : le score déclaré doit être identique au score recalculé.
- **Déterminisme** : Rapier en build `deterministic-compat` (version épinglée), simulation pilotée par ticks entiers, aucune fonction transcendante de `Math` sur le chemin simulé (leur précision varie selon le moteur JS). Le client enregistre le vecteur vitesse exact de chaque tir, jamais un angle à recalculer.
- **Budget** : une preuve ne peut pas contenir plus de ticks que le temps réel écoulé depuis l'ouverture (+5 %, +2 s), ni plus de coups que la somme des limites par trou. Plafond absolu : 30 min.
- Le rejeu (jusqu'à ~1 s de CPU) tourne dans un pool Piscina de 2 threads avec file bornée et délai maximal, jamais sur la boucle d'événements.
- Toute évolution qui change une trajectoire incrémente `SIM_VERSION` : le serveur refuse alors les preuves de l'ancienne version.
- Limite connue : le rejeu prouve qu'une partie est **physiquement possible**, pas qu'un humain l'a jouée. Un bot qui calcule ses tirs passe la validation.

## API

```
src/app.ts               Fastify : cookie, rate limit, garde d'origine, erreurs JSON
src/auth/*               Inscription, connexion, sessions (jeton aléatoire, SHA-256 en base), Argon2id
src/account/*            Historique, export des données, suppression du compte (cascade)
src/runs/*               Parcours classés, ouverture/validation des parties, pool de rejeu, purge des parties abandonnées
src/leaderboards/*       Meilleure partie validée de chaque joueur
prisma/schema.prisma     users, sessions, runs
```

- Session : cookie `nexus_session` HTTP-only, SameSite=Lax, Secure en production, 30 jours. La base ne stocke que le haché du jeton.
- CSRF : SameSite=Lax, refus des requêtes modifiantes dont l'en-tête `Origin` n'est pas le site, et corps JSON obligatoire (un formulaire HTML intersite reçoit 415).
- Limites : 5 inscriptions et 10 connexions par minute et par IP, 30 parties par minute. Mot de passe inconnu ou faux : même message, même coût Argon2.
- **Deux modes d'exécution** : sur Vercel, l'API tourne dans le processus Next (`apps/web/src/app/api/[...path]/route.ts` → `getEmbeddedApi()` → `fastify.inject`), avec le rejeu dans le thread courant. Ailleurs, `apps/api/src/server.ts` la sert en autonome avec un pool de workers. Dans les deux cas, le cookie reste sur la même origine que le site.
- Rate limit partagé entre instances : compteurs en PostgreSQL (`rate_limits`), clés HMAC (`RATE_LIMIT_SECRET`), jamais d'IP en clair. Sur Vercel, l'IP vient de `X-Forwarded-For`, que la plateforme réécrit.
- Contrôle d'origine : l'en-tête `Origin` doit correspondre à l'hôte servi, ce qui couvre les URL de preview, ou à `WEB_ORIGIN`.

## Décisions

- **Next.js 16 + Turbopack**, shaders importés comme texte par `raw-loader`.
- **TypeScript 6.0**, la 7 n'étant pas encore supportée par typescript-eslint.
- **Three.js direct plutôt que React Three Fiber** pour les jeux : la boucle de simulation reste hors de React. Le hub suit le même choix : une seule scène impérative pilotée par une petite poignée (`focus`, `setPaused`, `dispose`), sans dépendance de plus.
- **Rapier** (`@dimforge/rapier3d-compat`), simulation déterministe à pas fixe.
- **Mode invité** : profil et records en `localStorage`, explicitement non validés côté serveur. Ils ne doivent jamais alimenter un classement public.
- Zustand, TanStack Query, React Hook Form et Motion ne sont pas installés côté site : aucun écran n'en a encore besoin. Zod valide les entrées de l'API.
- **Fastify plutôt que NestJS** (prévu initialement) : l'injection de dépendances de Nest repose sur `emitDecoratorMetadata`, que ni tsx ni esbuild ne produisent, alors que les paquets du monorepo sont livrés en TypeScript source. Fastify se bundle avec esbuild et reste suffisant pour une API de cette taille. À réévaluer si l'API grossit fortement.
- **Pas de Redis** : sessions et compteurs de rate limit sont dans PostgreSQL, avec une requête par appel limité. La présence et l'état des salles vivent dans les Durable Objects (un objet par salle).

## Jeu en ligne

- **Hébergement gratuit** : Cloudflare Workers Free inclut les Durable Objects à stockage SQLite. L'API d'hibernation des WebSocket évite toute facturation de durée quand une salle attend ; une alarme déclare forfait un joueur absent depuis 45 s et supprime les salles terminées ou vieilles de 3 h.
- **Le serveur ne simule rien** : il attribue les sièges, valide la forme des coups et fixe leur ordre dans un journal. Chaque client rejoue la même physique déterministe (vérifiée identique sur Node, Chromium, Firefox et WebKit).
- **Lockstep** (`games/mini-golf-world/src/lockstep.ts`) : la simulation d'un joueur distant se fige au début de sa visée ; à l'arrivée de son coup, elle rattrape les ticks écoulés jusqu'au tick exact du tir. L'intro des trous n'est jamais raccourcie en ligne pour que tous comptent les mêmes ticks. Une reconnexion rejoue le journal.
- **Mode salon** (`/games/mini-golf-world/salon` et `/manette`) : une salle créée avec `salon: true` réserve une place à part à l'écran partagé (siège `-1`), qui choisit le parcours, lance la partie et seul enregistre les coups. Les téléphones n'envoient que leur visée (`aim` : rotation, puissance, frappe), relayée à l'écran seul ; l'écran la lit comme une manette (`createRemoteInput`), tire pour le joueur actif (lockstep en mode `"all"`) et diffuse aux téléphones un état minimal (`status` : joueur actif, trou, coups). Le téléphone ne charge ni Three.js ni la physique. QR code généré en SVG (`uqr`, MIT).
- **Non classé** : le serveur ne peut pas prouver qui joue ; seules les parties solo passent par la validation par rejeu.
- **API embarquée dans Next sur Vercel** plutôt qu'un second projet : un seul déploiement, pas de saut réseau, et l'IP réelle du joueur (Vercel réécrit `X-Forwarded-For` entre deux projets). Contrepartie : un rejeu bloque son instance de 100 ms à ~1 s, ce qu'atténue Fluid compute (plusieurs instances). Si cela devient un goulot, il faudra extraire l'API vers un hébergeur à processus longs, comme `server.ts` le permet.
- **Prisma 7** (client TypeScript, adaptateur `pg`), pas la 8 encore en RC.
- **Classement chargé côté client** : les pages restent statiques, et un joueur voit son score juste après sa partie (l'ISR aurait servi une version périmée).

## Assets 3D

- Sources : Poly Haven, packs GitHub épinglés sur un commit (Kenney, KayKit), Sketchfab et archives publiées par leur auteur (`fetch-archive.mjs` : URL directe, empreinte MD5, fichiers extraits listés ; base de mocap ACCAD). Licences acceptées : CC0 et CC BY ; NC et ND sont refusées au téléchargement, le site étant commercial. Les modèles qui reprennent des personnages ou des jeux existants sont exclus, quelle que soit la licence affichée.
- `pnpm assets:manifest` régénère `assets/ASSET_MANIFEST.md` et `apps/web/src/content/asset-credits.json`, lu par la page `/credits` (attribution exigée par CC BY).
- Budget mini-golf : les plantes basses ne projettent pas d'ombre, le décor n'a que 60 % de ses instances sur mobile et les grands modèles (cocotiers, sapins) n'y projettent pas d'ombre. Les maillages d'un modèle qui partagent un matériau sont fusionnés avant instanciation (une voiture et ses roues : un draw call). Mesuré : Tropical Island 565 k triangles et 179 draw calls sur desktop, 356 k et 118 sur mobile ; Forêt Enchantée 675 k et 169 sur desktop, 406 k et 140 sur mobile ; Neon City 152 k et 209 sur desktop ; 60 i/s partout.
- Le décor est placé dans l'ordre de `theme.decor` une fois tous les fichiers reçus (placement identique d'une session à l'autre) ; un pack partagé par plusieurs entrées n'est téléchargé qu'une fois, et les objets solides gardent leurs distances.
- Décor complet des parcours : Pirate Kit de Kenney (CC0) sur les îles (épave échouée, îlots au large, tour de guet, drapeaux pirates, palmiers, barils, caisses, coffre) et Nature Kit (CC0) en forêt (champignons, troncs, souches, buissons, fleurs, rochers). `recolor` remplace la palette d'un kit par une couleur unie quand elle jure avec le parcours (rochers orangés) ; `shadow: false` coupe l'ombre des petits objets. Mesuré : Tropical Island 585 k triangles et 196 draw calls sur desktop, 364 k et 130 sur mobile ; Forêt Enchantée 688 k et 199, 414 k et 170 ; 60 i/s.
- Le script GitHub suit aussi les textures externes des `.glb` (kits Kenney récents, `Textures/colormap.png`).
- `assets/CANDIDATS.md` liste les sources vérifiées pas encore intégrées. Neon City a un bloom sur desktop, coupé si le framerate tombe ; ses lampadaires sont instanciés et leurs globes alimentent le bloom.
- Mocap (`bvh.mjs`) : les prises BVH d'ACCAD (Open Motion Project, CC BY 3.0) sont transposées à l'optimisation sur le squelette UAL et rejoignent `duel_moves` (option `mocap`). Chaque os UAL prend la direction de son segment, le bassin et le haut du buste s'alignent sur deux axes (haut, gauche-droite) : la méthode ignore les poses de repos, différentes d'un squelette à l'autre. Un coup est découpé autour de son impact, détecté (pied le plus haut, poing le plus loin du buste, côté donné par le nom de la prise) et placé à 40 % du clip comme les gestes UAL ; il part vers l'avant du squelette. Le bassin garde sa hauteur et perd sa dérive horizontale ; les clés sont prises à 15 images/s, les doigts figés en poing. Seuls les os animés ont une piste : le mixeur ramène les autres à leur pose d'origine. Le fichier pèse 1 Mo sur disque (budget relevé à 1,1 Mo ; `Idle_Loop`, `Punch_Jab` et `Yes`, devenus inutiles, en sont retirés, la pose du poing étant prise avant l'élagage), surtout du JSON de pistes, servi en brotli (environ 230 Ko transférés).
- `textureSize` dans `sources.json` réduit les textures d'un modèle qui dépasse son budget de poids (cocotier : 384 px).

## Cité des portails (hub)

- Scène Three.js chargée à la demande (`components/hub/hub-scene.ts`), même interface qu'avant : la liste accessible des portails reste la source de vérité, la vue 3D la reflète (survol, focus clavier, clic).
- Composition : plateforme centrale à étages et anneaux lumineux, globe holographique (shader fresnel et grille) contenant une île et ses cristaux, faisceau vers une île flottante au château (KayKit Medieval Hexagon, CC0, 254 Ko) qui reste toujours derrière la cité, cascade animée.
- Cinq plateformes aux couleurs des jeux, reliées au centre par des passerelles à flux lumineux ; chacune porte son portail et un écran holographique dessiné en canvas (quartier, titre, description, statut).
- Décor : ciel de nuit en shader (nébuleuse, étoiles), planète à anneau, cubes holographiques en orbite (instanciés), îlots flottants, vaisseaux, forêt et lanternes en contrebas, skyline éclairée.
- Bloom sur les appareils puissants uniquement ; sur mobile, forêt, cubes, îlots et skyline sont allégés et la lumière ambiante relevée. Mouvement réduit : rendu figé, comme avant.
- Habitants : sept personnages KayKit (Adventures et Skeletons, CC0) animés sur les plateformes et près du globe, deux par portail selon l'univers du jeu (un seul sur mobile, aucun au centre). Le pipeline ne garde que les animations jouées (`keepAnimations` : Idle, Cheer, Spellcasting), soit environ 215 Ko par personnage au lieu de 3,6 Mo ; seules les pièces portées et une arme emblématique restent visibles.
