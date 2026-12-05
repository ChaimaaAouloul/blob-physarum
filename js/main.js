import { Simulation } from './sim.js';
import { DEFAULTS, PRESETS, PALETTES, PATTERNS, cityLayout } from './presets.js';
import { buildControls } from './ui.js';
import { Recorder } from './recorder.js';

const REPO_URL = 'https://github.com/ChaimaaAouloul/blob-physarum';
const $ = (s) => document.querySelector(s);
const canvas = $('#stage');

const isSmall = matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 700;
const deviceDefaults = { agentSide: isSmall ? 512 : 1024, resolution: 1 };

let sim;
try {
  sim = new Simulation(canvas);
} catch (err) {
  $('#fatal-msg').textContent = err.message;
  $('#fatal').hidden = false;
  throw err;
}

const state = {
  params: { ...DEFAULTS, ...deviceDefaults },
  presetId: null,
  paused: false,
  tool: 'paint',
  uiHidden: false,
};

// ---------------------------------------------------------------------------
// Presets & URL state
// ---------------------------------------------------------------------------
function applyPreset(id, { resetFood = true } = {}) {
  const preset = PRESETS.find((p) => p.id === id) || PRESETS[0];
  state.presetId = preset.id;
  const keep = { agentSide: state.params.agentSide, resolution: state.params.resolution };
  state.params = { ...DEFAULTS, ...keep, ...preset.params };
  if (resetFood) sim.food = preset.food === 'cities' ? cityLayout() : [];
  restart();
  controls.sync(state.params);
  showHint(preset.hint);
  document.querySelectorAll('#presets button').forEach((b) => b.classList.toggle('active', b.dataset.id === preset.id));
}

function restart() {
  sim.reset(state.params, state.params.pattern);
  updateStats();
}

function encodeState() {
  const q = new URLSearchParams();
  if (state.presetId) q.set('preset', state.presetId);
  for (const [k, v] of Object.entries(state.params)) {
    if (k === 'agentSide' || k === 'resolution') continue; // device-specific
    const preset = PRESETS.find((p) => p.id === state.presetId);
    const base = { ...DEFAULTS, ...(preset ? preset.params : {}) };
    if (base[k] !== v) q.set(k, v);
  }
  if (sim.food.length) q.set('food', sim.food.map((f) => `${f.x.toFixed(3)},${f.y.toFixed(3)}`).join(';'));
  return q.toString();
}

function decodeState() {
  const q = new URLSearchParams(location.hash.slice(1));
  if (![...q.keys()].length) return false;
  applyPreset(q.get('preset') || 'reseau', { resetFood: !q.has('food') });
  for (const [k, v] of q) {
    if (!(k in DEFAULTS) || k === 'agentSide' || k === 'resolution') continue;
    state.params[k] = typeof DEFAULTS[k] === 'number' ? Number(v) : v;
  }
  if (q.has('food')) {
    sim.food = q.get('food').split(';').map((s) => s.split(',').map(Number))
      .filter((a) => a.length === 2 && a.every(Number.isFinite)).map(([x, y]) => ({ x, y }));
  }
  restart();
  controls.sync(state.params);
  return true;
}

// ---------------------------------------------------------------------------
// UI
// ---------------------------------------------------------------------------
const controls = buildControls($('#controls'), {
  PALETTES, PATTERNS,
  get: () => state.params,
  onChange(key, value, needsReset) {
    state.params[key] = value;
    if (needsReset) restart();
  },
});

const presetNav = $('#presets');
PRESETS.forEach((p, i) => {
  const b = document.createElement('button');
  b.dataset.id = p.id;
  b.innerHTML = `<kbd>${i + 1}</kbd>${p.name}`;
  b.onclick = () => applyPreset(p.id);
  presetNav.append(b);
});

let hintTimer;
function showHint(text) {
  const el = $('#hint');
  el.textContent = text;
  el.style.opacity = 1;
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => { el.style.opacity = 0; }, 7000);
}

let toastTimer;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

function setTool(tool) {
  state.tool = tool;
  sim.pointer.mode = tool;
  document.querySelectorAll('#tools button').forEach((b) => b.classList.toggle('active', b.dataset.tool === tool));
  canvas.style.cursor = tool === 'food' ? 'copy' : 'crosshair';
  if (tool === 'food') showHint('Touche l\'écran pour poser de la nourriture. Touche une source pour l\'enlever.');
}
document.querySelectorAll('#tools button').forEach((b) => { b.onclick = () => setTool(b.dataset.tool); });

function togglePause(force) {
  state.paused = force ?? !state.paused;
  document.body.classList.toggle('paused', state.paused);
}
function togglePanel(force) {
  $('#panel').classList.toggle('open', force);
}
function toggleInfo() {
  const d = $('#info');
  d.open ? d.close() : d.showModal();
}

$('#btn-play').onclick = () => togglePause();
$('#btn-reset').onclick = () => { restart(); toast('Nouvelle culture'); };
$('#btn-panel').onclick = () => togglePanel();
$('#btn-info').onclick = toggleInfo;
$('#btn-shot').onclick = () => { shotRequested = true; };
$('#btn-share').onclick = share;
$('#btn-rec').onclick = () => recorder.toggle();
document.querySelectorAll('[data-close]').forEach((b) => {
  b.onclick = () => {
    const t = b.dataset.close;
    t === 'info' ? $('#info').close() : togglePanel(false);
  };
});
$('#info').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });
$('#repo-link').href = REPO_URL;

async function share() {
  const url = `${location.origin}${location.pathname}#${encodeState()}`;
  history.replaceState(null, '', url);
  try {
    if (navigator.share && isSmall) await navigator.share({ title: 'Blob', url });
    else { await navigator.clipboard.writeText(url); toast('Lien copié !'); }
  } catch { /* user cancelled */ }
}

const recorder = new Recorder(canvas, {
  onStart: () => { document.body.classList.add('recording'); toast('Enregistrement… (15 s max)'); },
  onStop: () => { document.body.classList.remove('recording'); toast('Vidéo enregistrée'); },
  onError: (m) => toast(m),
});

// ---------------------------------------------------------------------------
// Input
// ---------------------------------------------------------------------------
function pointerPos(e) {
  const r = canvas.getBoundingClientRect();
  sim.pointer.x = e.clientX - r.left;
  sim.pointer.y = e.clientY - r.top;
}
canvas.addEventListener('pointerdown', (e) => {
  pointerPos(e);
  togglePanel(false);
  if (state.tool === 'food') {
    sim.addFood(sim.pointer.x, sim.pointer.y);
    return;
  }
  canvas.setPointerCapture(e.pointerId);
  sim.pointer.active = true;
});
canvas.addEventListener('pointermove', (e) => {
  pointerPos(e);
  sim.pointer.hover = e.pointerType === 'mouse' || sim.pointer.active;
});
const release = (e) => {
  sim.pointer.active = false;
  if (e.pointerType !== 'mouse') sim.pointer.hover = false;
};
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);
canvas.addEventListener('pointerleave', () => { sim.pointer.hover = false; });

addEventListener('keydown', (e) => {
  if (e.target.closest('input, select, textarea') || e.metaKey || e.ctrlKey) return;
  const k = e.key.toLowerCase();
  if (k === ' ') { e.preventDefault(); togglePause(); }
  else if (k === 'backspace') restart();
  else if (k >= '1' && k <= String(PRESETS.length)) applyPreset(PRESETS[+k - 1].id);
  else if (k === 'p') setTool('paint');
  else if (k === 'e') setTool('erase');
  else if (k === 'r') setTool('repel');
  else if (k === 'f') setTool('food');
  else if (k === 'g') togglePanel();
  else if (k === 'i') toggleInfo();
  else if (k === 's') shotRequested = true;
  else if (k === 'v') recorder.toggle();
  else if (k === 'h') {
    state.uiHidden = !state.uiHidden;
    document.body.classList.toggle('ui-hidden', state.uiHidden);
  }
});

let resizeTimer;
addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(restart, 250);
});

// ---------------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------------
let shotRequested = false;
let last = performance.now();
let fps = 60;
let fpsTimer = 0;
let lowFpsTime = 0;
let autoDowngraded = false;

function updateStats() {
  const n = sim.agentCount;
  $('#stat-agents').textContent = n >= 1e6 ? (n / 1e6).toFixed(1).replace('.', ',') + ' M'
    : Math.round(n / 1000) + ' k';
}

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  fps += (1 / Math.max(dt, 1e-3) - fps) * 0.05;

  if (!state.paused) {
    for (let i = 0; i < state.params.steps; i++) sim.step(state.params);
  }
  sim.render(state.params, PALETTES[state.params.palette] || PALETTES.bioluminescence, dt);

  if (shotRequested) {
    shotRequested = false;
    canvas.toBlob((blob) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `blob-${Date.now()}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      toast('Photo enregistrée');
    }, 'image/png');
  }

  fpsTimer += dt;
  if (fpsTimer > 0.5) {
    fpsTimer = 0;
    $('#stat-fps').textContent = Math.round(fps);
  }

  // If the device struggles in the first seconds, halve the population once.
  if (!autoDowngraded && !state.paused && sim.frame > 30) {
    lowFpsTime = fps < 24 ? lowFpsTime + dt : 0;
    if (lowFpsTime > 2.5 && state.params.agentSide > 256) {
      autoDowngraded = true;
      state.params.agentSide = state.params.agentSide >= 1024 ? 512 : 256;
      controls.sync(state.params);
      restart();
      toast('Population réduite pour rester fluide');
    }
  }
  requestAnimationFrame(frame);
}

if (!decodeState()) applyPreset('reseau');
setTool('paint');
requestAnimationFrame(frame);

// Expose for debugging & automated screenshots.
window.blob = { sim, state, applyPreset, restart };
