// GLSL ES 3.00 shaders for the Physarum simulation.
// All simulation state lives on the GPU:
//   - agents : RGBA32F texture, one texel per agent  (x, y, heading, species)
//   - trail  : RGBA16F texture, one channel per species (chemo-attractant map)

const MAX_FOOD = 32;

export const FULLSCREEN_VS = /* glsl */ `#version 300 es
// Fullscreen triangle generated from gl_VertexID, no vertex buffer needed.
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const COMMON = /* glsl */ `
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec4 speciesMask(float s) {
  return s < 0.5 ? vec4(1, 0, 0, 0) : s < 1.5 ? vec4(0, 1, 0, 0) : vec4(0, 0, 1, 0);
}
// Shortest vector on a torus (the world wraps around).
vec2 torusDelta(vec2 d, vec2 size) {
  return d - size * floor(d / size + 0.5);
}
`;

// ---------------------------------------------------------------------------
// 1. Agent update: sense -> rotate -> move. One fragment = one agent.
// ---------------------------------------------------------------------------
export const UPDATE_FS = /* glsl */ `#version 300 es
precision highp float;
precision highp sampler2D;

uniform sampler2D uAgents;
uniform sampler2D uTrail;
uniform vec2  uRes;          // trail map size in pixels
uniform float uSensorAngle;  // radians
uniform float uSensorDist;   // pixels
uniform float uTurn;         // radians per step
uniform float uSpeed;        // pixels per step
uniform float uJitter;       // random wander, 0..1
uniform float uRepulsion;    // how much other species' trails repel
uniform float uSeed;
uniform vec4  uPointer;      // x, y (sim px), radius, active (1 = repel)

out vec4 outAgent;
${COMMON}

float sense(vec2 pos, float ang, vec4 mask) {
  vec2 p = pos + vec2(cos(ang), sin(ang)) * uSensorDist;
  vec4 t = texture(uTrail, p / uRes);
  float own = dot(t, mask);
  float others = t.r + t.g + t.b - own;
  return own - uRepulsion * others;
}

void main() {
  ivec2 id = ivec2(gl_FragCoord.xy);
  vec4 a = texelFetch(uAgents, id, 0);
  vec2 pos = a.xy;
  float ang = a.z;
  vec4 mask = speciesMask(a.w);

  float F = sense(pos, ang, mask);
  float L = sense(pos, ang + uSensorAngle, mask);
  float R = sense(pos, ang - uSensorAngle, mask);

  float rnd = hash12(vec2(id) + uSeed);

  if (F >= L && F >= R) {
    // keep going straight
  } else if (F < L && F < R) {
    ang += (rnd - 0.5) * 2.0 * uTurn;   // both sides better: pick randomly
  } else if (L > R) {
    ang += uTurn;
  } else {
    ang -= uTurn;
  }
  ang += (rnd - 0.5) * uJitter;

  // Pointer repulsion: agents within the radius steer away from the finger.
  if (uPointer.w > 0.5) {
    vec2 d = torusDelta(pos - uPointer.xy, uRes);
    float dist = length(d);
    if (dist < uPointer.z && dist > 0.001) {
      float target = atan(d.y, d.x);
      float diff = atan(sin(target - ang), cos(target - ang));
      float k = 1.0 - dist / uPointer.z;
      ang += clamp(diff, -0.8, 0.8) * k;
    }
  }

  pos += vec2(cos(ang), sin(ang)) * uSpeed;
  pos = mod(pos, uRes);              // wrap around the world
  ang = mod(ang, 6.28318530718);

  outAgent = vec4(pos, ang, a.w);
}`;

// ---------------------------------------------------------------------------
// 2. Deposit: every agent is a 1px point additively blended into the trail.
// ---------------------------------------------------------------------------
export const DEPOSIT_VS = /* glsl */ `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uAgents;
uniform int   uTexW;
uniform vec2  uRes;
uniform float uDeposit;
out vec4 vColor;
${COMMON}
void main() {
  ivec2 id = ivec2(gl_VertexID % uTexW, gl_VertexID / uTexW);
  vec4 a = texelFetch(uAgents, id, 0);
  gl_Position = vec4(a.xy / uRes * 2.0 - 1.0, 0.0, 1.0);
  gl_PointSize = 1.0;
  vColor = speciesMask(a.w) * uDeposit;
}`;

export const DEPOSIT_FS = /* glsl */ `#version 300 es
precision highp float;
in vec4 vColor;
out vec4 outColor;
void main() { outColor = vColor; }`;

// ---------------------------------------------------------------------------
// 3. Diffuse + decay, plus food sources and the paint/erase brush.
// ---------------------------------------------------------------------------
export const DIFFUSE_FS = /* glsl */ `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uTrail;
uniform vec2  uRes;
uniform float uDecay;
uniform float uDiffuse;
uniform vec4  uFood[${MAX_FOOD}];   // x, y, radius, unused
uniform int   uFoodCount;
uniform float uFoodStrength;
uniform vec4  uBrush;               // x, y, radius, mode (+1 paint, -1 erase, 0 off)
uniform float uBrushStrength;
out vec4 outTrail;
${COMMON}
void main() {
  vec2 px = 1.0 / uRes;
  vec2 uv = gl_FragCoord.xy * px;
  vec4 center = texture(uTrail, uv);
  vec4 sum = vec4(0.0);
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++)
      sum += texture(uTrail, uv + vec2(x, y) * px);
  vec4 v = mix(center, sum / 9.0, uDiffuse) * uDecay;

  for (int i = 0; i < ${MAX_FOOD}; i++) {
    if (i >= uFoodCount) break;
    vec2 d = torusDelta(gl_FragCoord.xy - uFood[i].xy, uRes);
    float r = uFood[i].z;
    v.rgb += smoothstep(r, r * 0.25, length(d)) * uFoodStrength;
  }

  if (uBrush.w != 0.0) {
    vec2 d = torusDelta(gl_FragCoord.xy - uBrush.xy, uRes);
    float f = smoothstep(uBrush.z, 0.0, length(d));
    if (uBrush.w > 0.0) v.rgb += f * uBrushStrength;
    else v *= 1.0 - f;
  }

  outTrail = clamp(v, 0.0, 60000.0);   // stay inside half-float range
}`;

// ---------------------------------------------------------------------------
// 4. Display: tone-map each species channel to a palette colour.
// ---------------------------------------------------------------------------
export const RENDER_FS = /* glsl */ `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uTrail;
uniform vec2  uView;
uniform vec2  uRes;
uniform vec3  uBg;
uniform vec3  uC0;
uniform vec3  uC1;
uniform vec3  uC2;
uniform float uExposure;
uniform vec4  uFood[${MAX_FOOD}];
uniform int   uFoodCount;
uniform float uTime;
uniform vec4  uPointer;             // x, y, radius, visible
out vec4 outColor;
${COMMON}

vec3 shade(vec4 t) {
  vec3 f = 1.0 - exp(-t.rgb * uExposure);
  return uC0 * f.r + uC1 * f.g + uC2 * f.b;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uView;
  vec2 px = 1.0 / uRes;
  vec3 col = shade(texture(uTrail, uv));

  // cheap glow: a wider, dimmer sample ring
  vec3 glow = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.785398;
    glow += shade(texture(uTrail, uv + vec2(cos(a), sin(a)) * px * 6.0));
  }
  col += glow / 8.0 * 0.35;

  // bright highlights where the network is densest
  col += pow(max(col - 0.75, 0.0), vec3(2.0)) * 1.5;

  col = uBg + col;

  vec2 simPx = uv * uRes;
  for (int i = 0; i < ${MAX_FOOD}; i++) {
    if (i >= uFoodCount) break;
    vec2 d = torusDelta(simPx - uFood[i].xy, uRes);
    float r = uFood[i].z;
    float dist = length(d);
    float pulse = 0.5 + 0.5 * sin(uTime * 2.5 + float(i));
    float ring = smoothstep(1.6, 0.0, abs(dist - r * 1.15));
    float core = smoothstep(r * 0.55, 0.0, dist);
    col += vec3(1.0, 0.85, 0.45) * (ring * (0.35 + 0.35 * pulse) + core * 0.6);
  }

  if (uPointer.w > 0.5) {
    float dist = length(torusDelta(simPx - uPointer.xy, uRes));
    col += vec3(0.6) * smoothstep(1.5, 0.0, abs(dist - uPointer.z)) * 0.5;
  }

  // vignette + subtle film grain
  float vig = smoothstep(1.25, 0.35, length(uv - 0.5) * 1.35);
  col *= mix(0.55, 1.0, vig);
  col += (hash12(gl_FragCoord.xy + fract(uTime) * 100.0) - 0.5) * 0.02;

  outColor = vec4(pow(clamp(col, 0.0, 1.0), vec3(0.95)), 1.0);
}`;

export { MAX_FOOD };
