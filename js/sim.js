// Physarum simulation engine: WebGL2 GPGPU with ping-pong framebuffers.
import {
  FULLSCREEN_VS, UPDATE_FS, DEPOSIT_VS, DEPOSIT_FS, DIFFUSE_FS, RENDER_FS, MAX_FOOD,
} from './shaders.js';

const DEG = Math.PI / 180;

function compile(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error('Shader: ' + log);
  }
  return sh;
}

function program(gl, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error('Link: ' + gl.getProgramInfoLog(p));
  }
  // Cache every active uniform location once.
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i);
    const name = info.name.replace(/\[0\]$/, '');
    u[name] = gl.getUniformLocation(p, info.name);
  }
  return { p, u };
}

function makeTarget(gl, w, h, internal, format, type, filter, wrap, data = null) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  if (status !== gl.FRAMEBUFFER_COMPLETE) {
    throw new Error('Framebuffer incomplet (0x' + status.toString(16) + ')');
  }
  return { tex, fbo, w, h };
}

export class Simulation {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      antialias: false, alpha: false, depth: false, stencil: false,
      preserveDrawingBuffer: false, powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('WebGL2 n\'est pas disponible sur ce navigateur.');
    if (!gl.getExtension('EXT_color_buffer_float')) {
      throw new Error('Ce GPU ne sait pas écrire dans des textures flottantes (EXT_color_buffer_float).');
    }
    gl.getExtension('EXT_float_blend');
    this.gl = gl;

    this.progs = {
      update: program(gl, FULLSCREEN_VS, UPDATE_FS),
      deposit: program(gl, DEPOSIT_VS, DEPOSIT_FS),
      diffuse: program(gl, FULLSCREEN_VS, DIFFUSE_FS),
      render: program(gl, FULLSCREEN_VS, RENDER_FS),
    };
    this.vao = gl.createVertexArray(); // empty: vertices come from gl_VertexID

    this.food = [];               // [{x, y}] in normalised 0..1 coords
    this.pointer = { x: 0, y: 0, active: false, mode: 'paint', hover: false };
    this.frame = 0;
    this.time = 0;
    this.agentSide = 0;
  }

  get agentCount() { return this.agentSide * this.agentSide; }

  /** (Re)allocate every GPU buffer and seed the agents. */
  reset(params, pattern) {
    const gl = this.gl;
    this._dispose();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = Math.max(1, Math.round(this.canvas.clientWidth * dpr));
    const ch = Math.max(1, Math.round(this.canvas.clientHeight * dpr));
    this.canvas.width = cw;
    this.canvas.height = ch;

    // Simulation grid: decoupled from screen size, capped for performance.
    const scale = params.resolution;
    const css = Math.max(this.canvas.clientWidth, this.canvas.clientHeight);
    const longSide = Math.min(2048, Math.round(css * scale));
    const aspect = this.canvas.clientWidth / this.canvas.clientHeight;
    this.resX = aspect >= 1 ? longSide : Math.round(longSide * aspect);
    this.resY = aspect >= 1 ? Math.round(longSide / aspect) : longSide;

    this.trail = [0, 1].map(() => makeTarget(gl, this.resX, this.resY,
      gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR, gl.REPEAT));
    for (const t of this.trail) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }

    this.agentSide = params.agentSide;
    const data = seedAgents(this.agentSide, this.resX, this.resY, params.species, pattern, this.food);
    this.agents = [0, 1].map((i) => makeTarget(gl, this.agentSide, this.agentSide,
      gl.RGBA32F, gl.RGBA, gl.FLOAT, gl.NEAREST, gl.CLAMP_TO_EDGE, i === 0 ? data : null));
    this.frame = 0;
  }

  _dispose() {
    const gl = this.gl;
    for (const t of [...(this.trail || []), ...(this.agents || [])]) {
      gl.deleteTexture(t.tex);
      gl.deleteFramebuffer(t.fbo);
    }
    this.trail = this.agents = null;
  }

  /** Advance the simulation by one step. */
  step(p) {
    const gl = this.gl;
    gl.bindVertexArray(this.vao);
    const [aIn, aOut] = this.agents;
    const [tIn, tOut] = this.trail;
    const ptr = this._pointerSim();

    // 1. update agents (reads trail) ------------------------------------
    let { p: prog, u } = this.progs.update;
    gl.useProgram(prog);
    gl.bindFramebuffer(gl.FRAMEBUFFER, aOut.fbo);
    gl.viewport(0, 0, aOut.w, aOut.h);
    gl.disable(gl.BLEND);
    this._bind(0, aIn.tex, u.uAgents);
    this._bind(1, tIn.tex, u.uTrail);
    gl.uniform2f(u.uRes, this.resX, this.resY);
    gl.uniform1f(u.uSensorAngle, p.sensorAngle * DEG);
    gl.uniform1f(u.uSensorDist, p.sensorDist * p.resolution);
    gl.uniform1f(u.uTurn, p.turn * DEG);
    gl.uniform1f(u.uSpeed, p.speed * p.resolution);
    gl.uniform1f(u.uJitter, p.jitter);
    gl.uniform1f(u.uRepulsion, p.species > 1 ? p.repulsion : 0);
    gl.uniform1f(u.uSeed, (this.frame * 0.618034) % 997);
    const repel = this.pointer.active && this.pointer.mode === 'repel';
    gl.uniform4f(u.uPointer, ptr.x, ptr.y, ptr.r * 1.6, repel ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 2. deposit (additive points into current trail) -----------------------
    ({ p: prog, u } = this.progs.deposit);
    gl.useProgram(prog);
    gl.bindFramebuffer(gl.FRAMEBUFFER, tIn.fbo);
    gl.viewport(0, 0, this.resX, this.resY);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    this._bind(0, aOut.tex, u.uAgents);
    gl.uniform1i(u.uTexW, this.agentSide);
    gl.uniform2f(u.uRes, this.resX, this.resY);
    // Normalise so that the mean deposit per pixel per step equals p.deposit,
    // independently of agent count and resolution.
    gl.uniform1f(u.uDeposit, p.deposit * (this.resX * this.resY) / this.agentCount);
    gl.drawArrays(gl.POINTS, 0, this.agentCount);
    gl.disable(gl.BLEND);

    // 3. diffuse + decay -------------------------------------------------
    ({ p: prog, u } = this.progs.diffuse);
    gl.useProgram(prog);
    gl.bindFramebuffer(gl.FRAMEBUFFER, tOut.fbo);
    this._bind(0, tIn.tex, u.uTrail);
    gl.uniform2f(u.uRes, this.resX, this.resY);
    gl.uniform1f(u.uDecay, p.decay);
    gl.uniform1f(u.uDiffuse, p.diffuse);
    this._food(u);
    gl.uniform1f(u.uFoodStrength, 120 * p.deposit);
    const brush = this.pointer.active && this.pointer.mode !== 'repel' && this.pointer.mode !== 'food'
      ? (this.pointer.mode === 'erase' ? -1 : 1) : 0;
    gl.uniform4f(u.uBrush, ptr.x, ptr.y, ptr.r, brush);
    gl.uniform1f(u.uBrushStrength, 4 * p.deposit);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    this.agents.reverse();
    this.trail.reverse();
    this.frame++;
  }

  render(p, palette, dt) {
    const gl = this.gl;
    this.time += dt;
    gl.bindVertexArray(this.vao);
    const { p: prog, u } = this.progs.render;
    gl.useProgram(prog);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    this._bind(0, this.trail[0].tex, u.uTrail);
    gl.uniform2f(u.uView, this.canvas.width, this.canvas.height);
    gl.uniform2f(u.uRes, this.resX, this.resY);
    gl.uniform3fv(u.uBg, palette.bg);
    gl.uniform3fv(u.uC0, palette.colors[0]);
    gl.uniform3fv(u.uC1, palette.colors[1]);
    gl.uniform3fv(u.uC2, palette.colors[2]);
    // Expected steady-state concentration per channel ≈ deposit / (n·(1-decay)).
    const mean = p.deposit / (p.species * (1 - p.decay));
    gl.uniform1f(u.uExposure, p.exposure / mean);
    this._food(u);
    gl.uniform1f(u.uTime, this.time);
    const ptr = this._pointerSim();
    const showRing = this.pointer.hover && this.pointer.mode !== 'food';
    gl.uniform4f(u.uPointer, ptr.x, ptr.y, ptr.r, showRing ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  _bind(unit, tex, loc) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(loc, unit);
  }

  _food(u) {
    const gl = this.gl;
    const n = Math.min(this.food.length, MAX_FOOD);
    const arr = new Float32Array(MAX_FOOD * 4);
    const r = Math.max(4, Math.min(this.resX, this.resY) * 0.012);
    for (let i = 0; i < n; i++) {
      arr[i * 4] = this.food[i].x * this.resX;
      arr[i * 4 + 1] = this.food[i].y * this.resY;
      arr[i * 4 + 2] = r;
    }
    gl.uniform4fv(u.uFood, arr);
    gl.uniform1i(u.uFoodCount, n);
  }

  _pointerSim() {
    const c = this.canvas;
    return {
      x: (this.pointer.x / c.clientWidth) * this.resX,
      y: (1 - this.pointer.y / c.clientHeight) * this.resY,
      r: Math.min(this.resX, this.resY) * 0.06,
    };
  }

  addFood(clientX, clientY) {
    const c = this.canvas;
    const x = clientX / c.clientWidth;
    const y = 1 - clientY / c.clientHeight;
    // Tap on an existing source removes it.
    const hit = this.food.findIndex((f) => Math.hypot((f.x - x) * c.clientWidth, (f.y - y) * c.clientHeight) < 22);
    if (hit >= 0) this.food.splice(hit, 1);
    else if (this.food.length < MAX_FOOD) this.food.push({ x, y });
  }
}

/** Build the initial agent texture on the CPU. */
function seedAgents(side, w, h, species, pattern, food = []) {
  const n = side * side;
  const data = new Float32Array(n * 4);
  const cx = w / 2, cy = h / 2;
  const m = Math.min(w, h);
  const TAU = Math.PI * 2;
  for (let i = 0; i < n; i++) {
    let x, y, a, s = Math.floor(Math.random() * species);
    const t = Math.random() * TAU;
    switch (pattern) {
      case 'disk': {
        const r = Math.sqrt(Math.random()) * m * 0.32;
        x = cx + Math.cos(t) * r; y = cy + Math.sin(t) * r;
        a = t; // facing outward
        break;
      }
      case 'ring': {
        const r = m * (0.38 + (Math.random() - 0.5) * 0.04);
        x = cx + Math.cos(t) * r; y = cy + Math.sin(t) * r;
        a = t + Math.PI; // facing the centre
        s = Math.floor((t / TAU) * species) % species; // one arc per species
        break;
      }
      case 'center': {
        const r = Math.random() * m * 0.02;
        x = cx + Math.cos(t) * r; y = cy + Math.sin(t) * r;
        a = t;
        break;
      }
      case 'clusters': {
        const k = s; // one blob per species
        const ang = (k / species) * TAU + Math.PI / 2;
        const ox = species > 1 ? Math.cos(ang) * m * 0.22 : 0;
        const oy = species > 1 ? Math.sin(ang) * m * 0.22 : 0;
        const r = Math.sqrt(Math.random()) * m * 0.12;
        x = cx + ox + Math.cos(t) * r; y = cy + oy + Math.sin(t) * r;
        a = Math.random() * TAU;
        break;
      }
      case 'food': {
        if (!food.length) { x = Math.random() * w; y = Math.random() * h; a = t; break; }
        const f = food[Math.floor(Math.random() * food.length)];
        const r = Math.random() * m * 0.03;
        x = f.x * w + Math.cos(t) * r; y = f.y * h + Math.sin(t) * r;
        a = t;
        break;
      }
      default: // 'random'
        x = Math.random() * w; y = Math.random() * h; a = t;
    }
    data[i * 4] = ((x % w) + w) % w;
    data[i * 4 + 1] = ((y % h) + h) % h;
    data[i * 4 + 2] = a;
    data[i * 4 + 3] = s;
  }
  return data;
}
