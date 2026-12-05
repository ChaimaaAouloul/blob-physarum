// Colour palettes and behaviour presets.

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

export const PALETTES = {
  bioluminescence: { name: 'Bioluminescence', bg: hex('#03060d'), colors: [hex('#3ef2d0'), hex('#ff4fa3'), hex('#ffd25a')] },
  blob:            { name: 'Blob jaune',      bg: hex('#0b0703'), colors: [hex('#ffc93c'), hex('#ff6b35'), hex('#7bdff2')] },
  magma:           { name: 'Magma',           bg: hex('#080204'), colors: [hex('#ff5a1f'), hex('#ffd166'), hex('#9b5de5')] },
  aurore:          { name: 'Aurore',          bg: hex('#020812'), colors: [hex('#7cff6b'), hex('#5ab8ff'), hex('#e36bff')] },
  encre:           { name: 'Encre',           bg: hex('#f3efe6'), colors: [[-0.88, -0.86, -0.82], [-0.15, -0.62, -0.72], [-0.75, -0.5, -0.1]] }, // subtractive
  neon:            { name: 'Néon',            bg: hex('#05010a'), colors: [hex('#00e5ff'), hex('#ff2bd6'), hex('#b4ff39')] },
};

export const PATTERNS = {
  random: 'Aléatoire',
  disk: 'Disque',
  ring: 'Anneau',
  center: 'Big bang',
  clusters: 'Colonies',
  food: 'Depuis la nourriture',
};

// Parameters common to every preset; presets override a subset.
export const DEFAULTS = {
  sensorAngle: 30,   // degrees
  sensorDist: 12,    // css pixels
  turn: 25,          // degrees per step
  speed: 1.2,        // css pixels per step
  jitter: 0.05,
  deposit: 1,
  decay: 0.94,
  diffuse: 0.5,
  repulsion: 0.5,
  species: 1,
  exposure: 0.9,
  steps: 2,
  resolution: 1,
  agentSide: 1024,
  palette: 'bioluminescence',
  pattern: 'random',
};

export const PRESETS = [
  {
    id: 'reseau',
    name: 'Réseau',
    hint: 'Le comportement classique : un réseau de transport qui s\'optimise tout seul.',
    params: { sensorAngle: 30, sensorDist: 12, turn: 25, speed: 1.2, decay: 0.92, diffuse: 0.25, species: 1, palette: 'blob', pattern: 'random', exposure: 0.6 },
  },
  {
    id: 'corail',
    name: 'Corail',
    hint: 'Grand angle de vision et virages doux : des structures qui s\'étendent en éventail.',
    params: { sensorAngle: 50, sensorDist: 26, turn: 14, speed: 1.6, decay: 0.965, diffuse: 0.35, species: 1, palette: 'bioluminescence', pattern: 'disk', exposure: 0.9 },
  },
  {
    id: 'guerre',
    name: 'Trois colonies',
    hint: 'Trois espèces qui suivent leur propre piste et fuient celle des autres.',
    params: { sensorAngle: 35, sensorDist: 16, turn: 30, speed: 1.3, decay: 0.93, diffuse: 0.45, species: 3, repulsion: 0.8, palette: 'neon', pattern: 'clusters', exposure: 1.1 },
  },
  {
    id: 'cellules',
    name: 'Cellules',
    hint: 'Capteurs très ouverts et rotation brutale : un tissu de cellules qui respire.',
    params: { sensorAngle: 60, sensorDist: 30, turn: 60, speed: 1.0, decay: 0.85, diffuse: 0.3, species: 1, palette: 'aurore', pattern: 'random', exposure: 0.8 },
  },
  {
    id: 'bigbang',
    name: 'Big bang',
    hint: 'Tous les agents partent du centre en même temps.',
    params: { sensorAngle: 22, sensorDist: 22, turn: 12, speed: 2.0, decay: 0.96, diffuse: 0.4, species: 2, repulsion: 0.4, palette: 'magma', pattern: 'center', exposure: 0.5 },
  },
  {
    id: 'villes',
    name: 'Villes',
    hint: 'Des sources de nourriture : le blob trace le réseau qui les relie, comme les lignes de train de Tokyo.',
    food: 'cities',
    params: { sensorAngle: 40, sensorDist: 20, turn: 30, speed: 1.3, decay: 0.9, diffuse: 0.2, species: 1, palette: 'blob', pattern: 'food', exposure: 0.6 },
  },
  {
    id: 'encre',
    name: 'Encre',
    hint: 'Les mêmes règles, rendues comme de l\'encre sur du papier.',
    params: { sensorAngle: 40, sensorDist: 18, turn: 20, speed: 1.3, decay: 0.95, diffuse: 0.45, species: 1, palette: 'encre', pattern: 'ring', exposure: 0.7 },
  },
];

/** A hand-placed constellation of "cities" (normalised coordinates). */
export function cityLayout() {
  const pts = [
    [0.5, 0.5], [0.36, 0.58], [0.62, 0.62], [0.44, 0.34], [0.66, 0.4],
    [0.25, 0.72], [0.18, 0.45], [0.3, 0.22], [0.55, 0.16], [0.8, 0.25],
    [0.84, 0.55], [0.74, 0.8], [0.52, 0.84], [0.12, 0.85], [0.9, 0.85],
    [0.08, 0.18], [0.38, 0.9], [0.92, 0.1],
  ];
  return pts.map(([x, y]) => ({ x, y }));
}
