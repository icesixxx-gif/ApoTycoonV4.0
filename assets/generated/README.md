# ApoTycoon — index des planches générées

Cette première livraison comprend **45 images PNG** générées à partir du référentiel graphique et des prompts de planches. Chaque planche est rangée dans son propre dossier. Elles constituent une base visuelle de production et de validation artistique.

## État de préparation

Les images générées sont des **planches de référence de premier jet**, pas encore des spritesheets prêtes à charger telles quelles dans le jeu. Le générateur ne garantit pas les dimensions exactes des cellules, les séparations régulières, la transparence alpha propre ni l’absence de halo. Avant intégration, il faut vérifier chaque image, choisir les variantes valides, recadrer/découper et normaliser les cellules, nettoyer les fonds/halos si nécessaire, puis produire un manifeste de coordonnées. Les planches qui ne respectent pas une grille exploitable devront être régénérées avec un prompt ajusté ou découpées manuellement.

Les états de visibilité (inconnu, frontière à explorer, découvert) restent des effets communs appliqués par le jeu. Les planches de bâtiments représentent les changements concrets de contenu (ruine, fouillé, restauré, démantelé selon la famille) et ne doivent pas dupliquer ces couches de brouillard.

## Inventaire

### Carte et terrain

| Planche | Fichier |
|---|---|
| Brouillard et visibilité | [visibility-fog.png](./visibility-fog/visibility-fog.png) |
| Sol urbain | [urban-ground.png](./urban-ground/urban-ground.png) |
| Prairie | [prairie.png](./prairie/prairie.png) |
| Forêts | [forests.png](./forests/forests.png) |
| Collines | [hills.png](./hills/hills.png) |
| Montagne | [mountain.png](./mountain/mountain.png) |
| Eau et rives | [water-shores.png](./water-shores/water-shores.png) |
| Routes | [roads.png](./roads/roads.png) |
| Ponts | [bridges.png](./bridges/bridges.png) |

### Bâtiments et lieux

| Planche | Fichier |
|---|---|
| Maisons et états | [house-states.png](./house-states/house-states.png) |
| Commerces et états | [shop-states.png](./shop-states/shop-states.png) |
| Ateliers et états | [workshop-states.png](./workshop-states/workshop-states.png) |
| Immeubles et états | [apartment-states.png](./apartment-states/apartment-states.png) |
| Entrepôts et états | [warehouse-states.png](./warehouse-states/warehouse-states.png) |
| Usines et états | [factory-states.png](./factory-states/factory-states.png) |
| Postes de police et états | [police-states.png](./police-states/police-states.png) |
| Hôpitaux et états | [hospital-states.png](./hospital-states/hospital-states.png) |
| Centre commercial et états | [mall-states.png](./mall-states/mall-states.png) |
| Bunker et états | [bunker-states.png](./bunker-states/bunker-states.png) |
| Intérieur du poste de police | [interior-police.png](./interior-police/interior-police.png) |
| Intérieur de l’hôpital | [interior-hospital.png](./interior-hospital/interior-hospital.png) |
| Intérieur du centre commercial | [interior-mall.png](./interior-mall/interior-mall.png) |

### Exploitation et ressources

| Planche | Fichier |
|---|---|
| Cultures et niveaux | [crop-levels.png](./crop-levels/crop-levels.png) |
| Petite scierie et niveaux | [small-sawmill-levels.png](./small-sawmill-levels/small-sawmill-levels.png) |
| Grande scierie et niveaux | [large-sawmill-levels.png](./large-sawmill-levels/large-sawmill-levels.png) |
| Carrière et niveaux | [quarry-levels.png](./quarry-levels/quarry-levels.png) |
| Site de fer et niveaux | [iron-site-levels.png](./iron-site-levels/iron-site-levels.png) |
| Site d’or et niveaux | [gold-site-levels.png](./gold-site-levels/gold-site-levels.png) |

### Personnages et éléments de carte

| Planche | Fichier |
|---|---|
| Classes du joueur | [player-classes.png](./player-classes/player-classes.png) |
| Directions et poses du joueur | [player-directions.png](./player-directions/player-directions.png) |
| Portraits du joueur | [player-portraits.png](./player-portraits/player-portraits.png) |
| Personnages non-joueurs | [npc-characters.png](./npc-characters/npc-characters.png) |
| Objets urbains | [urban-props.png](./urban-props/urban-props.png) |
| Cachettes, pièges et indices | [cache-traps-clues.png](./cache-traps-clues/cache-traps-clues.png) |
| Repères narratifs | [narrative-landmarks.png](./narrative-landmarks/narrative-landmarks.png) |
| Chiens errants | [stray-dogs.png](./stray-dogs/stray-dogs.png) |

### Interface, quêtes et identité

| Planche | Fichier |
|---|---|
| Icônes de ressources | [resource-icons.png](./resource-icons/resource-icons.png) |
| Équipement | [gear-icons.png](./gear-icons/gear-icons.png) |
| Compétences | [skill-icons.png](./skill-icons/skill-icons.png) |
| Icônes d’interface | [ui-icons.png](./ui-icons/ui-icons.png) |
| Quêtes et bonus | [quest-buff-icons.png](./quest-buff-icons/quest-buff-icons.png) |
| Emblèmes de factions | [faction-emblems.png](./faction-emblems/faction-emblems.png) |
| Rencontres | [encounter-icons.png](./encounter-icons/encounter-icons.png) |
| Marque de jeu | [brand-mark.png](./brand-mark/brand-mark.png) |
| Illustration promotionnelle | [promo-key-art.png](./promo-key-art/promo-key-art.png) |

## Étape suivante

Contrôler les planches par famille à côté des prompts, sélectionner les rendus conformes, puis établir les atlas de production avec dimensions/cellules mesurées, transparence contrôlée, identifiants stables et manifeste de découpe. L’illustration promotionnelle et la marque de jeu sont des visuels autonomes, pas des tuiles de carte.

## Première intégration dans la démo

Le script [`scripts/prepare-city-art.ps1`](../../scripts/prepare-city-art.ps1) découpe les planches de terrain, routes, ponts et bâtiments utilisées par la carte. Il normalise les cellules en 256 × 256 px et les écrit dans [`public/assets/apotycoon/`](../../public/assets/apotycoon/), avec un manifeste de dimensions. Les planches générées dans ce dossier restent les sources de référence ; relancer le script après tout remplacement d’une planche.
