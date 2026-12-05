// Tiny dependency-free control panel.

const AGENT_OPTIONS = [
  [256, '65 k'], [512, '262 k'], [1024, '1 M'], [1448, '2 M'], [2048, '4,2 M'],
];
const RES_OPTIONS = [[0.5, 'Basse'], [0.75, 'Moyenne'], [1, 'Normale'], [1.5, 'Haute']];

function schema({ PALETTES, PATTERNS }) {
  return [
    {
      title: 'Comportement',
      items: [
        { k: 'sensorAngle', label: 'Angle des capteurs', type: 'range', min: 5, max: 120, step: 1, fmt: (v) => `${v}°` },
        { k: 'sensorDist', label: 'Portée des capteurs', type: 'range', min: 2, max: 60, step: 0.5, fmt: (v) => `${v} px` },
        { k: 'turn', label: 'Rotation par pas', type: 'range', min: 2, max: 90, step: 1, fmt: (v) => `${v}°` },
        { k: 'speed', label: 'Vitesse', type: 'range', min: 0.2, max: 4, step: 0.05, fmt: (v) => v.toFixed(2) },
        { k: 'jitter', label: 'Errance', type: 'range', min: 0, max: 1, step: 0.01, fmt: (v) => v.toFixed(2) },
      ],
    },
    {
      title: 'Chimie',
      items: [
        { k: 'decay', label: 'Persistance de la piste', type: 'range', min: 0.8, max: 0.995, step: 0.001, fmt: (v) => v.toFixed(3) },
        { k: 'diffuse', label: 'Diffusion', type: 'range', min: 0, max: 1, step: 0.01, fmt: (v) => v.toFixed(2) },
        { k: 'repulsion', label: 'Répulsion entre espèces', type: 'range', min: 0, max: 2, step: 0.05, fmt: (v) => v.toFixed(2) },
      ],
    },
    {
      title: 'Population',
      items: [
        { k: 'agentSide', label: 'Agents', type: 'select', options: AGENT_OPTIONS, reset: true, num: true },
        { k: 'species', label: 'Espèces', type: 'seg', options: [[1, '1'], [2, '2'], [3, '3']], reset: true },
        { k: 'pattern', label: 'Départ', type: 'select', options: Object.entries(PATTERNS), reset: true },
      ],
    },
    {
      title: 'Rendu',
      items: [
        { k: 'palette', label: 'Palette', type: 'select', options: Object.entries(PALETTES).map(([k, p]) => [k, p.name]) },
        { k: 'exposure', label: 'Exposition', type: 'range', min: 0.1, max: 3, step: 0.05, fmt: (v) => v.toFixed(2) },
        { k: 'steps', label: 'Pas par image', type: 'seg', options: [[1, '1'], [2, '2'], [3, '3'], [4, '4']] },
        { k: 'resolution', label: 'Résolution de la grille', type: 'select', options: RES_OPTIONS, reset: true, num: true },
      ],
    },
  ];
}

export function buildControls(root, ctx) {
  const views = {};
  for (const group of schema(ctx)) {
    const g = document.createElement('section');
    g.className = 'group';
    g.innerHTML = `<h3>${group.title}</h3>`;
    for (const item of group.items) {
      const row = document.createElement('div');
      row.className = 'ctl';
      const id = `ctl-${item.k}`;
      row.innerHTML = `<label for="${id}">${item.label}</label><output></output>`;
      const out = row.querySelector('output');
      let input;

      if (item.type === 'range') {
        input = document.createElement('input');
        Object.assign(input, { type: 'range', id, min: item.min, max: item.max, step: item.step });
        input.oninput = () => {
          const v = Number(input.value);
          out.textContent = item.fmt(v);
          ctx.onChange(item.k, v, item.reset);
        };
        views[item.k] = (v) => { input.value = v; out.textContent = item.fmt(Number(v)); };
      } else if (item.type === 'select') {
        input = document.createElement('select');
        input.id = id;
        for (const [value, text] of item.options) input.add(new Option(text, value));
        input.onchange = () => ctx.onChange(item.k, item.num ? Number(input.value) : input.value, item.reset);
        views[item.k] = (v) => { input.value = String(v); };
      } else {
        input = document.createElement('div');
        input.className = 'seg';
        input.id = id;
        for (const [value, text] of item.options) {
          const b = document.createElement('button');
          b.type = 'button';
          b.textContent = text;
          b.dataset.v = value;
          b.onclick = () => { views[item.k](value); ctx.onChange(item.k, value, item.reset); };
          input.append(b);
        }
        views[item.k] = (v) => input.querySelectorAll('button').forEach((b) => b.classList.toggle('active', Number(b.dataset.v) === Number(v)));
      }
      row.append(input);
      g.append(row);
    }
    root.append(g);
  }
  const note = document.createElement('p');
  note.className = 'note';
  note.textContent = 'Astuce : chaque réglage agit en direct. Le bouton lien copie une URL qui recrée exactement cette configuration.';
  root.append(note);

  const api = { sync(params) { for (const [k, set] of Object.entries(views)) set(params[k]); } };
  api.sync(ctx.get());
  return api;
}
