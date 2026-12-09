<div align="center">

# blob.

**Un million d'agents sur ton GPU, une intelligence sans cerveau.**

Simulation temps réel du blob (*Physarum polycephalum*) en WebGL2 : jusqu'à 4 millions d'agents,
zéro dépendance, zéro étape de build.

### [▶ Essayer en direct](https://chaimaaaouloul.github.io/blob-physarum/)

<img src="docs/preview.jpg" alt="Le blob relie des sources de nourriture en un réseau" width="100%">

</div>

---

## Pourquoi c'est fascinant

*Physarum polycephalum* est **une seule cellule**, sans neurone, qui sait pourtant résoudre un labyrinthe.
En 2010, une équipe japonaise a disposé des flocons d'avoine aux emplacements des villes autour de Tokyo.
En une journée, le blob a tissé un réseau presque aussi efficace, robuste et économe que le vrai réseau ferré,
conçu par des ingénieurs pendant des décennies ([Tero et al., *Science*, 2010](https://www.science.org/doi/10.1126/science.1177894)).

Ce projet reproduit ce comportement avec le modèle multi-agents de Jeff Jones
([*Characteristics of pattern formation and evolution in approximations of Physarum transport networks*, 2010](https://doi.org/10.1162/artl.2010.16.2.16202)).
Chaque agent ne connaît que trois règles, et un réseau optimisé **émerge** de leur somme.

<img src="docs/presets.jpg" alt="Les préréglages : réseau, cellules, trois colonies, corail, encre, big bang" width="100%">

## Fonctionnalités

- **Jusqu'à 4,2 millions d'agents** simulés en temps réel (1 M par défaut sur ordinateur, 262 k sur mobile).
- **7 préréglages** aux comportements très différents : réseau, corail, trois colonies en guerre, cellules, big bang, villes, encre.
- **Jusqu'à 3 espèces** qui suivent leur propre piste et fuient celle des autres.
- **Interaction directe** au doigt ou à la souris : peindre une piste, effacer, repousser les agents, poser de la nourriture.
- **Toute la physique est réglable en direct** : angle et portée des capteurs, rotation, vitesse, persistance, diffusion, répulsion.
- **6 palettes**, dont un rendu « encre sur papier » soustractif.
- **Photo PNG et vidéo** (WebM ou MP4) en un clic.
- **Lien partageable** : l'URL encode la configuration complète, nourriture comprise.
- **Ajustement automatique** : si l'appareil peine, la population est réduite pour rester fluide.
- Interface en français, adaptée au mobile, raccourcis clavier.

## Comment ça marche

### Les trois règles d'un agent

```
      gauche   avant   droite          1. SENTIR   la piste chimique avec 3 capteurs
         ╲      │      ╱               2. TOURNER  vers le capteur le plus fort
          ╲     │     ╱                3. AVANCER  et déposer un peu de piste
           ╲    │    ╱
            ╲   │   ╱                  La piste se diffuse, puis s'évapore.
              ● agent
```

C'est tout. Les pistes fortes attirent plus d'agents, qui les renforcent encore : une boucle de rétroaction positive.
L'évaporation, elle, élimine les chemins inutiles. Le compromis entre les deux produit des réseaux qui minimisent la longueur
totale tout en restant robustes.

### Pipeline GPU

Tout l'état de la simulation vit sur la carte graphique. Le CPU ne fait qu'enchaîner les passes.

```mermaid
flowchart LR
    A[(Agents<br/>RGBA32F<br/>x, y, cap, espèce)] -->|1. update.frag<br/>sentir · tourner · avancer| A2[(Agents')]
    T[(Piste<br/>RGBA16F<br/>1 canal / espèce)] -.lue par.-> A2
    A2 -->|2. deposit.vert<br/>1 point par agent<br/>blending additif| T
    T -->|3. diffuse.frag<br/>flou 3×3 · évaporation<br/>nourriture · pinceau| T2[(Piste')]
    T2 -->|4. render.frag<br/>tone mapping · halo<br/>vignette| S[Écran]
```

| Passe | Technique |
|---|---|
| **Mise à jour** | Un fragment par agent. L'état (position, cap, espèce) est stocké dans une texture `RGBA32F` en ping-pong. Pas de buffer de sommets : un triangle plein écran généré depuis `gl_VertexID`. |
| **Dépôt** | `gl.drawArrays(POINTS, 0, N)` sans aucun attribut : le vertex shader lit son agent par `texelFetch(gl_VertexID)` et dépose dans le canal de son espèce, en blending additif sur une texture `RGBA16F`. |
| **Diffusion** | Flou 3×3, évaporation exponentielle, sources de nourriture et pinceau. Le monde est un tore : tout se replie aux bords. |
| **Rendu** | Chaque canal est tone-mappé (`1 − e^(−k·t)`) puis coloré par la palette, avec un halo, une vignette et un grain léger. |

Quelques détails qui comptent :

- **Indépendance d'échelle** : le dépôt est normalisé par la densité d'agents, et l'exposition par la concentration d'équilibre
  théorique `dépôt / (n·(1 − évaporation))`. Le rendu reste identique que tu simules 65 k ou 4 M d'agents.
- **Grille découplée de l'écran** : la résolution de simulation est indépendante du `devicePixelRatio` et plafonnée à 2048 px.
- **Distances en pixels CSS** : les capteurs « voient » à la même distance physique quelle que soit la résolution.
- **Aucune allocation par image** : toutes les textures sont créées une fois, les uniforms sont mis en cache au démarrage.

## Lancer en local

Aucune installation, aucun `npm install`. Il suffit d'un serveur statique (les modules ES ne se chargent pas en `file://`) :

```bash
git clone https://github.com/ChaimaaAouloul/blob-physarum.git && cd blob-physarum
python3 -m http.server 8000
# puis ouvrir http://localhost:8000
```

Version en un seul fichier HTML (CSS et JS intégrés, pratique pour l'héberger n'importe où) :

```bash
node scripts/bundle.mjs   # écrit dist/blob.html
```

**Navigateurs** : tout navigateur avec WebGL2 et `EXT_color_buffer_float`, c'est-à-dire Chrome, Edge, Firefox et Safari 15+, sur ordinateur comme sur mobile.

## Structure

```
.
├── index.html          interface (HTML sémantique, aucune librairie)
├── css/style.css       verre dépoli, responsive, safe areas iOS
├── js/
│   ├── shaders.js      les 4 programmes GLSL ES 3.00
│   ├── sim.js          moteur WebGL2 : FBO ping-pong, passes, ensemencement
│   ├── presets.js      palettes, préréglages, carte des villes
│   ├── ui.js           panneau de réglages généré depuis un schéma
│   ├── recorder.js     capture vidéo via MediaRecorder
│   └── main.js         boucle, entrées, état dans l'URL, raccourcis
├── scripts/bundle.mjs  génère la version fichier unique
└── netlify.toml        déploiement statique + en-têtes de sécurité (CSP)
```

## Raccourcis

| Touche | Action | Touche | Action |
|---|---|---|---|
| `Espace` | pause | `⌫` | recommencer |
| `1`–`7` | préréglages | `G` | réglages |
| `P` `E` `R` `F` | peindre, effacer, repousser, nourrir | `H` | masquer l'interface |
| `S` | photo | `V` | vidéo (15 s max) |
| `I` | à propos | | |

## Idées pour la suite

- Calculer la longueur et la robustesse du réseau obtenu et les comparer à l'arbre couvrant minimal des villes.
- Charger une vraie carte (villes de France, stations de métro) comme sources de nourriture.
- Porter le moteur sur WebGPU avec des compute shaders et un dépôt par opérations atomiques.

## Crédits

- Modèle multi-agents : Jeff Jones, *Artificial Life*, 2010.
- Expérience du réseau de Tokyo : Atsushi Tero *et al.*, *Rules for Biologically Inspired Adaptive Network Design*, *Science*, 2010.
- Inspiré des travaux de Sage Jenson sur la visualisation de *Physarum*.

## Licence

[MIT](LICENSE)
