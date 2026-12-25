/* ------------------------------------------------------------------ */
/*  GLSL — alle materiaalshaders voor de globe-engine.                  */
/*  Kleuren worden display-referred doorgegeven (bewuste neon-pipeline).*/
/* ------------------------------------------------------------------ */

export const surfaceVert = /* glsl */ `
varying vec3 vLocal;
varying vec3 vN;
varying vec3 vView;
void main() {
  vLocal = normalize(position);
  vN = normalize(normalMatrix * normal);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vView = -mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

export const surfaceFrag = /* glsl */ `
uniform sampler2D uMask;
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;
uniform vec3 uAtmo;
uniform vec3 uSun;
uniform float uTime;
uniform float uOpacity;
uniform float uReveal;
uniform float uGlow;
varying vec3 vLocal;
varying vec3 vN;
varying vec3 vView;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

void main() {
  float lon = atan(vLocal.z, vLocal.x);
  float u = lon / 6.2831853 + 0.5;
  float v = asin(clamp(vLocal.y, -1.0, 1.0)) / 3.14159265 + 0.5;
  float land = texture2D(uMask, vec2(u, v)).r;

  vec3 n = normalize(vN);
  vec3 vd = normalize(vView);
  float day = clamp(dot(n, normalize(uSun)) * 0.5 + 0.5, 0.0, 1.0);
  day = pow(day, 1.6);

  vec3 grad = uColA * (0.5 + 0.5 * sin(lon))
            + uColB * (0.5 + 0.5 * sin(lon + 2.97))
            + uColC * (0.5 + 0.5 * sin(lon + 0.96));
  grad /= 1.05;

  // Oceaan: diep obsidian met subtiele digitale shimmer
  float shim = noise(vec2(u * 90.0, v * 45.0) + uTime * 0.03) * 0.5
             + noise(vec2(u * 220.0, v * 110.0) - uTime * 0.02) * 0.5;
  vec3 ocean = mix(vec3(0.012, 0.014, 0.035), vec3(0.04, 0.06, 0.14), day)
             + grad * 0.02 * shim;

  // Landmassa: donker reliëf + stadslichten aan de nachtzijde
  float terr = noise(vec2(u * 160.0, v * 80.0));
  vec3 landCol = grad * (0.038 + 0.106 * day) * (0.7 + 0.6 * terr);
  float cityNoise = noise(vec2(u * 420.0, v * 210.0));
  float cities = smoothstep(0.62, 0.95, cityNoise) * land;
  float flick = 0.75 + 0.25 * sin(uTime * 2.0 + cityNoise * 60.0);
  landCol += grad * cities * flick * (1.2 - day) * 0.48 * uGlow;

  // Kustlijn-gloed
  float coast = smoothstep(0.05, 0.5, land) * (1.0 - smoothstep(0.5, 0.95, land));
  landCol += grad * coast * 0.1;

  // Subtiel lengte/breedte-raster op de oceaan
  float gl = abs(fract(lon / 6.2831853 * 24.0) - 0.5);
  float gb = abs(fract(v * 12.0) - 0.5);
  float grid = (smoothstep(0.035, 0.0, gl) + smoothstep(0.035, 0.0, gb)) * (1.0 - land) * 0.028;

  vec3 col = mix(ocean, landCol, smoothstep(0.25, 0.6, land));
  col += grad * grid;

  // Fresnel-rand in atmosfeerkleur
  float fres = pow(1.0 - abs(dot(n, vd)), 2.6);
  vec3 rim = mix(uAtmo, uColB, smoothstep(-0.15, 0.94, n.x));
  col += rim * fres * (0.88 * uGlow + 0.22);
  col += vec3(0.45, 0.50, 1.0) * pow(fres, 3.5) * uGlow;

  gl_FragColor = vec4(col, uOpacity * uReveal);
}
`;

/* ------------------------------ dots ------------------------------ */

export const dotsVert = /* glsl */ `
attribute float aPhase;
uniform float uTime;
uniform float uSize;
uniform float uPixelRatio;
uniform float uReveal;
uniform float uOpacity;
uniform float uBackFade;
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;
varying vec3 vColor;
varying float vA;
void main() {
  float lon = atan(position.z, position.x);
  // fasen zo dat Europa/Afrika violet-magenta gloeit en Amerika cyaan
  vec3 grad = uColA * (0.5 + 0.5 * sin(lon))
            + uColB * (0.5 + 0.5 * sin(lon + 2.97))
            + uColC * (0.5 + 0.5 * sin(lon + 0.96));
  vColor = grad / 1.05;
  float rev = smoothstep(aPhase * 0.72, aPhase * 0.72 + 0.28, uReveal);
  float tw = 0.74 + 0.26 * sin(uTime * (1.1 + aPhase * 1.3) + aPhase * 40.0);
  vec3 nv = normalize(normalMatrix * normalize(position));
  float face = mix(uBackFade, 1.0, smoothstep(-0.4, 0.2, nv.z));
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = uSize * uPixelRatio * rev * tw * (170.0 / -mv.z);
  vA = rev * uOpacity * tw * face;
  gl_Position = projectionMatrix * mv;
}
`;

export const dotsFrag = /* glsl */ `
varying vec3 vColor;
varying float vA;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  float a = smoothstep(1.0, 0.3, d);
  float core = smoothstep(0.5, 0.0, d);
  vec3 col = vColor * (1.1 + core * 2.1) + vec3(1.0) * core * 0.25;
  gl_FragColor = vec4(col, a * vA);
}
`;

/* ------------------------------ arcs ------------------------------ */

export const arcsVert = /* glsl */ `
attribute float aT;
attribute float aSeed;
attribute float aVisible;
attribute vec3 aColA;
attribute vec3 aColB;
varying float vT;
varying float vSeed;
varying float vVisible;
varying vec3 vColor;
varying float vFace;
void main() {
  vT = aT;
  vSeed = aSeed;
  vVisible = aVisible;
  vColor = mix(aColA, aColB, aT);
  vec3 nv = normalize(normalMatrix * normalize(position));
  vFace = mix(0.1, 1.0, smoothstep(-0.55, 0.15, nv.z));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const arcsFrag = /* glsl */ `
uniform float uTime;
uniform float uPulseSpeed;
uniform float uPulseGate;
uniform float uReveal;
uniform float uOpacity;
uniform float uPulses;
uniform float uGlow;
varying float vT;
varying float vSeed;
varying float vVisible;
varying vec3 vColor;
varying float vFace;
void main() {
  float p = fract(uTime * 0.11 * uPulseSpeed + vSeed);
  float behind = fract(p - vT);
  float head = exp(-pow(min(behind, 1.0 - behind) * 34.0, 2.0));
  float trail = exp(-behind * 8.0) * 0.5;
  float gate = uPulses * uPulseGate;
  float pulse = (head * 2.1 + trail) * gate;
  float base = 0.52;
  float alpha = (base + pulse) * uReveal * uOpacity * vFace * vVisible;
  vec3 col = (vColor + vec3(0.094, 0.072, 0.18)) * (1.1 + pulse * 1.15) * (0.7 + 0.5 * uGlow)
           + vec3(1.0) * head * 0.55 * gate;
  gl_FragColor = vec4(col, alpha);
}
`;

/* ------------------------------ nodes ----------------------------- */

export const nodesVert = /* glsl */ `
attribute vec3 aColor;
attribute float aSize;
attribute float aIdx;
attribute float aVisible;
uniform float uTime;
uniform float uPixelRatio;
uniform float uReveal;
uniform float uOpacity;
uniform float uHighlight;
uniform float uScale;
varying vec3 vColor;
varying float vA;
varying float vHi;
void main() {
  vColor = aColor;
  float hi = 1.0 - step(0.5, abs(aIdx - uHighlight));
  vHi = hi;
  float pulse = 1.0 + 0.16 * sin(uTime * 2.2 + aIdx * 1.71);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uScale * uPixelRatio * pulse * (1.0 + hi * 0.55) * (170.0 / -mv.z) * aVisible;
  vA = uReveal * uOpacity * aVisible;
  gl_Position = projectionMatrix * mv;
}
`;

export const nodesFrag = /* glsl */ `
varying vec3 vColor;
varying float vA;
varying float vHi;
void main() {
  vec2 pc = gl_PointCoord - 0.5;
  float d = length(pc) * 2.0;
  if (d > 1.0) discard;
  float core = smoothstep(0.34, 0.06, d);
  float ring = smoothstep(0.055, 0.0, abs(d - 0.62) - 0.028);
  float halo = exp(-d * 3.4) * 0.9;
  float alpha = (core * 1.5 + ring * (0.5 + vHi * 0.5) + halo) * vA;
  vec3 col = mix(vColor, vec3(1.0), core * 0.55);
  gl_FragColor = vec4(col, alpha);
}
`;

/* --------------------------- atmosphere --------------------------- */

export const atmoVert = /* glsl */ `
varying vec3 vN;
void main() {
  vN = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const atmoFrag = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uColorB;
uniform float uIntensity;
uniform float uOpacity;
varying vec3 vN;
void main() {
  float i = pow(smoothstep(0.65, -0.36, normalize(vN).z), 3.0) * 0.54;
  vec3 col = mix(uColor, uColorB, smoothstep(-0.25, 1.1, vN.x));
  gl_FragColor = vec4(col * i * uIntensity, clamp(i, 0.0, 1.0) * uOpacity);
}
`;

/* ------------------------------ stars ----------------------------- */

export const starsVert = /* glsl */ `
attribute float aSize;
attribute float aPhase;
uniform float uTime;
uniform float uPixelRatio;
uniform float uReveal;
uniform float uOpacity;
varying float vA;
varying vec3 vColor;
void main() {
  float tw = 0.55 + 0.45 * sin(uTime * (0.4 + aPhase) + aPhase * 80.0);
  vColor = mix(vec3(0.75, 0.8, 1.0), vec3(0.85, 0.7, 1.0), step(0.6, aPhase));
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uPixelRatio * (300.0 / -mv.z);
  vA = tw * uReveal * uOpacity;
  gl_Position = projectionMatrix * mv;
}
`;

export const starsFrag = /* glsl */ `
varying float vA;
varying vec3 vColor;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  float a = smoothstep(1.0, 0.2, d);
  gl_FragColor = vec4(vColor, a * vA * 0.85);
}
`;
