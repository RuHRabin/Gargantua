// Gargantua: Schwarzschild lensing (rs = 1) with a thin, hot, orbiting accretion disk.
//
// Nothing here integrates a light path. geodesics.ts solves the whole family of rays for the camera's current
// distance once per frame; a pixel only works out which ray it is and looks up where that ray meets the disk.

import { PHI_MAX, TABLE_SIZE } from "./geodesics";

const glsl = (n: number) => n.toFixed(8);

export const quadVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/** Runs once at start-up: turbulent disk density in polar space (x = angle, wraps; y = radius). */
export const diskBakeFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p, float period) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float x0 = mod(i.x, period), x1 = mod(i.x + 1.0, period);
  return mix(mix(hash(vec2(x0, i.y)), hash(vec2(x1, i.y)), f.x),
             mix(hash(vec2(x0, i.y + 1.0)), hash(vec2(x1, i.y + 1.0)), f.x), f.y);
}
/** Noise drawn out along the orbit, the way differential rotation shears gas into filaments. */
float filaments(vec2 uv, float around, float across, float seed) {
  float sum = 0.0, amp = 0.55, norm = 0.0;
  for (int i = 0; i < 5; i++) {
    sum += amp * noise(vec2(uv.x * around, uv.y * across + seed), around);
    norm += amp;
    amp *= 0.62; around *= 2.0; across *= 2.1; seed += 17.3;
  }
  return sum / norm;
}
void main() {
  vec2 uv = vUv;
  uv.y += (filaments(uv, 5.0, 4.0, 3.0) - 0.5) * 0.09;
  float broad = filaments(uv, 4.0, 7.0, 40.0);
  float fine = filaments(uv, 7.0, 44.0, 90.0);
  float rings = noise(vec2(0.0, uv.y * 58.0), 1.0) * 0.6 + noise(vec2(0.0, uv.y * 147.0), 1.0) * 0.4;
  float knots = smoothstep(0.55, 0.95, filaments(uv, 24.0, 30.0, 160.0));
  float d = 0.16 + 0.95 * smoothstep(0.25, 0.8, broad) * (0.35 + 0.65 * fine) + 0.32 * (rings - 0.5) + 0.35 * knots;
  float gaps = smoothstep(0.36, 0.55, filaments(uv, 5.0, 22.0, 240.0));
  gl_FragColor = vec4(vec3(clamp(d * mix(0.45, 1.0, gaps), 0.0, 1.0)), 1.0);
}
`;

/** Star colours, the star field and the Milky Way, shared by the lensed background and the wormhole. */
const skyChunk = /* glsl */ `
vec3 blackbody(float kelvin) {
  float t = clamp(kelvin, 900.0, 24000.0) / 100.0;
  vec3 c = t <= 66.0
    ? vec3(1.0, 0.39008 * log(t) - 0.63184, t <= 19.0 ? 0.0 : 0.54321 * log(t - 10.0) - 1.19625)
    : vec3(1.29294 * pow(t - 60.0, -0.13320), 1.12989 * pow(t - 60.0, -0.07551), 1.0);
  c = clamp(c, 0.0, 1.0);
  return c * c * (0.3 + 0.7 * c); // display values to linear light
}

float hash(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}

/** One layer of stars on a cube grid. They are drawn at the size of a pixel, so they stay points at any resolution. */
vec3 starLayer(vec3 d, float cells, float density, float gain, float pixel) {
  vec3 a = abs(d);
  float face; vec2 q;
  if (a.x > a.y && a.x > a.z) { face = d.x > 0.0 ? 0.0 : 1.0; q = d.yz / a.x; }
  else if (a.y > a.z) { face = d.y > 0.0 ? 2.0 : 3.0; q = d.xz / a.y; }
  else { face = d.z > 0.0 ? 4.0 : 5.0; q = d.xy / a.z; }
  vec2 id = floor(q * cells);
  vec3 key = vec3(id, face * 17.0 + cells);
  float pick = hash(key);
  if (pick > density) return vec3(0.0);
  vec2 at = (id + 0.25 + 0.5 * vec2(hash(key + 11.7), hash(key + 23.1))) / cells;
  vec3 s = face < 1.5 ? vec3(sign(d.x), at) : face < 3.5 ? vec3(at.x, sign(d.y), at.y) : vec3(at, sign(d.z));
  float size = max(pixel * 0.85, 0.0006);
  vec3 off = normalize(s) - d;
  float mag = hash(key + 5.3);
  float flux = 0.06 + pow(mag, 7.0) * 1.9;
  // Lensing changes how much sky a pixel covers; dimming by that footprint keeps the rim of the shadow from sparkling.
  float spread = 0.0014 / max(pixel, 0.0014);
  return blackbody(mix(3400.0, 11500.0, pow(hash(key + 41.9), 1.6))) * flux * gain * spread * exp(-dot(off, off) / (size * size));
}

vec3 sky(vec3 d, float pixel) {
  vec2 uv = vec2(atan(d.z, d.x) * INV_TAU + 0.5, 1.0 - acos(clamp(d.y, -1.0, 1.0)) * INV_PI);
  float lod = log2(max(pixel * 2048.0 * INV_TAU, 1.0));
  vec3 glow = textureLod(uSky, uv, lod).rgb;
  float plane = glow.g;
  vec3 col = pow(glow, vec3(2.0)) * 0.3;
  col += starLayer(d, 9.0, 0.30, 3.2, pixel);
  col += starLayer(d, 27.0, 0.30 + plane * 0.5, 1.0, pixel);
  col += starLayer(d, 71.0, 0.20 + plane * 0.7, 0.4, pixel);
  return col;
}
`;

export const bhFragment = /* glsl */ `
precision highp float;
precision highp sampler2D;

uniform float uTime;
uniform vec3 uCamPos;
uniform mat4 uCamMat;
uniform float uTanHalfFov;
uniform float uAspect;
uniform float uCritical;
uniform sampler2D uTable;
uniform sampler2D uSky;
uniform sampler2D uDisk;
varying vec2 vUv;

const float PI = 3.14159265;
const float INV_TAU = 0.15915494;
const float INV_PI = 0.31830989;
const float INNER = 2.6;
const float OUTER = 14.0;
const float PHI_MAX = ${glsl(PHI_MAX)};
const float COLS = ${glsl(TABLE_SIZE.cols)};
/** Seconds of shear before a layer of the disk pattern is refreshed. */
const float SHEAR = 14.0;

${skyChunk}
float table(float v, float phi) {
  return texture2D(uTable, vec2((phi / PHI_MAX * (COLS - 1.0) + 0.5) / COLS, v)).r;
}

/** Light from the disk where a ray crosses it. hit.xz is the point, slant the cosine to the disk normal. */
vec4 diskLight(vec3 hit, float r, float slant, float lz, float lod) {
  float v = (r - INNER) / (OUTER - INNER);
  float ang = atan(hit.z, hit.x) * INV_TAU;
  // Inner gas laps outer gas, which would wind the pattern into ever finer spirals. Two copies, each reset
  // while the other is in view, keep the orbital speed right without that.
  float omega = 2.4 / (r * sqrt(r));
  float base = uTime * 0.12;
  float clock = uTime / SHEAR;
  vec4 phase = vec4(fract(clock), fract(clock + 0.5), floor(clock), floor(clock + 0.5));
  float w = abs(phase.x * 2.0 - 1.0);
  float d1 = textureLod(uDisk, vec2(ang - (base + (omega - 0.12) * (phase.x - 0.5) * SHEAR) * INV_TAU + phase.z * 0.37, v), lod).r;
  float d2 = textureLod(uDisk, vec2(ang - (base + (omega - 0.12) * (phase.y - 0.5) * SHEAR) * INV_TAU + phase.w * 0.37 + 0.19, v), lod).r;
  float dens = mix(d1, d2, w);
  dens *= smoothstep(INNER, INNER + 0.5, r) * (1.0 - smoothstep(6.5, OUTER, r));

  // Doppler shift plus gravitational redshift for gas on a circular orbit.
  float g = sqrt(1.0 - 1.5 / r) / (1.0 - lz * sqrt(0.5 / (r * r * r)));
  g = clamp(g, 0.25, 1.9);
  float heat = pow(INNER / r, 0.72);
  vec3 col = blackbody(6900.0 * heat * mix(1.0, g, 0.8));
  float power = 3.3 * pow(heat, 2.0) * pow(g, 1.9);
  // A grazing ray crosses more gas, so the disk turns opaque edge-on and shows its gaps face-on.
  float alpha = 1.0 - exp(-dens * 1.5 / max(slant, 0.09));
  return vec4(col * power * (0.25 + 0.95 * dens) * alpha, alpha);
}

void main() {
  vec2 ndc = vUv * 2.0 - 1.0;
  vec3 rd = normalize(mat3(uCamMat) * vec3(ndc.x * uTanHalfFov * uAspect, ndc.y * uTanHalfFov, -1.0));

  // The ray stays in the plane spanned by the camera's radius and its own sideways direction.
  float r0 = length(uCamPos);
  vec3 er = uCamPos / r0;
  float inward = -dot(rd, er);
  vec3 et = rd + er * inward;
  float side = max(length(et), 1e-5);
  et /= side;
  float delta = atan(side, inward);
  float off = delta - uCritical;
  float row = 0.5 + 0.5 * sign(off) * sqrt(abs(off) / (off < 0.0 ? uCritical : PI - uCritical));

  // It meets the disk plane at one angle, then again every half turn.
  float phi0 = mod(atan(-er.y, et.y), PI);
  vec3 phi = vec3(phi0, phi0 + PI, phi0 + 2.0 * PI);
  vec3 u = vec3(table(row, phi.x), table(row, phi.y), table(row, phi.z));
  vec3 p0 = (cos(phi.x) * er + sin(phi.x) * et);
  vec2 dx = dFdx(p0.xz), dy = dFdy(p0.xz);
  vec2 turn = vec2(p0.x * dx.y - p0.z * dx.x, p0.x * dy.y - p0.z * dy.x) * INV_TAU;
  vec3 radius = 1.0 / max(u, 0.02);
  vec3 rx = dFdx(radius) / (OUTER - INNER), ry = dFdy(radius) / (OUTER - INNER);

  float sweep = PI - delta + texture2D(uTable, vec2(0.5, row)).g;
  vec3 out3 = cos(sweep) * er + sin(sweep) * et;
  float pixel = clamp(length(vec2(length(dFdx(out3)), length(dFdy(out3)))) * 0.7, 0.0002, 0.5);
  float grain = max(fwidth(delta), 1e-5);

  // Impact parameter, and the part of it along the disk's axis.
  float b = side * r0 / sqrt(max(1.0 - 1.0 / r0, 0.03));
  float lz = b * cross(er, et).y;

  vec3 col = vec3(0.0);
  float through = 1.0;
  for (int k = 0; k < 3; k++) {
    float uk = u[k];
    if (uk <= 0.0 || uk >= 1.0 || through < 0.02) break;
    float r = radius[k];
    if (r < INNER || r > OUTER) continue;
    float s = sin(phi[k]), c = cos(phi[k]);
    vec3 hit = c * er + s * et;
    float bend = max(1.0 / (b * b) - uk * uk * (1.0 - uk), 0.0) / (uk * uk);
    float slant = abs(c * et.y - s * er.y) / sqrt(1.0 + bend);
    // Explicit detail level: leaning towards the longer side of the footprint keeps filaments crisp without
    // shimmer, at a fraction of the price of anisotropic filtering.
    float along = length(turn) * 1024.0, across = length(vec2(rx[k], ry[k])) * 512.0;
    float lod = max(log2(max(max(along, across), 1e-3)) * 0.62 + log2(max(min(along, across), 1e-3)) * 0.38, 0.0);
    vec4 light = diskLight(hit, r, slant, lz, lod);
    col += light.rgb * through;
    through *= 1.0 - light.a;
  }

  if (through > 0.02) {
    float open = smoothstep(-0.7, 0.7, off / grain);
    if (open > 0.0) col += sky(out3, pixel) * through * open;
    // Light that circled more than once piles up in a ring too thin to resolve; add it as one pixel's worth.
    col += vec3(1.0, 0.72, 0.42) * through * 0.55 * exp(-pow(off / max(grain * 1.3, uCritical * 0.004), 2.0));
  }
  gl_FragColor = vec4(min(col, vec3(24.0)), 1.0);
}
`;

// ---- lens glow: blur down a small pyramid and back up. Costs less than one full-screen blur. ----
export const bloomDownFragment = /* glsl */ `
precision highp float;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform float uFirst;
varying vec2 vUv;
vec3 tap(vec2 o) {
  vec3 c = min(texture2D(uTex, vUv + o * uTexel).rgb, vec3(12.0));
  float l = max(c.r, max(c.g, c.b));
  return uFirst > 0.5 ? c * smoothstep(0.5, 2.2, l) / (1.0 + l * 0.08) : c;
}
void main() {
  gl_FragColor = vec4((tap(vec2(0.0)) * 4.0 + tap(vec2(-1.0)) + tap(vec2(1.0)) + tap(vec2(1.0, -1.0)) + tap(vec2(-1.0, 1.0))) / 8.0, 1.0);
}
`;

export const bloomUpFragment = /* glsl */ `
precision highp float;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform float uGain;
varying vec2 vUv;
vec3 tap(float x, float y) { return texture2D(uTex, vUv + vec2(x, y) * uTexel).rgb; }
void main() {
  vec3 c = tap(-1.0, 0.0) + tap(1.0, 0.0) + tap(0.0, 1.0) + tap(0.0, -1.0);
  c += (tap(-0.5, 0.5) + tap(0.5, 0.5) + tap(0.5, -0.5) + tap(-0.5, -0.5)) * 2.0;
  gl_FragColor = vec4(c / 12.0 * uGain, 1.0);
}
`;

// Finishing pass at screen resolution: glow, film response, fringing, vignette and grain.
export const compositeFragment = /* glsl */ `
precision highp float;
uniform sampler2D uTex;
uniform sampler2D uBloom;
uniform float uTime;
uniform float uAspect;
uniform float uWarp;
uniform float uFade;
varying vec2 vUv;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  vec2 c = vUv - 0.5;
  float ab = (0.0016 + uWarp * 0.006) * dot(c, c);
  vec3 col = vec3(texture2D(uTex, vUv + c * ab).r, texture2D(uTex, vUv).g, texture2D(uTex, vUv - c * ab).b);
  col += texture2D(uBloom, vUv).rgb * 0.24;
  col += vec3(1.0, 0.6, 0.3) * uWarp * 0.05 * (1.0 - length(c) * 0.9);
  float vig = 1.0 - smoothstep(0.3, 1.25, length(c * vec2(uAspect * 0.78, 1.0)) * 1.35);
  col = pow(aces(col * 0.72 * mix(0.4, 1.0, vig)), vec3(0.4545));
  col += (hash(gl_FragCoord.xy + fract(uTime) * 311.0) - 0.5) * 0.022;
  gl_FragColor = vec4(col * uFade, 1.0);
}
`;

export const wormholeFragment = /* glsl */ `
precision highp float;
precision highp sampler2D;
uniform sampler2D uSky;
uniform float uTime;
varying vec3 vNormalW;
varying vec3 vViewDirW;

const float INV_TAU = 0.15915494;
const float INV_PI = 0.31830989;

${skyChunk}

void main() {
  vec3 n = normalize(vNormalW);
  vec3 v = normalize(vViewDirW);
  float c = clamp(dot(n, v), 0.0, 1.0);
  float e = sqrt(1.0 - c * c);
  // Looking through the throat: straight ahead in the middle, the far side's whole sky wrapped round the edge.
  vec3 t = normalize(n - v * c + 1e-5);
  float bend = 1.3 * e + 3.6 * pow(e, 9.0);
  vec3 d = -v * cos(bend) + t * sin(bend);
  // The far side has its own sky, so turn ours well away from what is behind the sphere.
  float a = 2.1 + uTime * 0.01;
  d.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * d.xz;
  d.yz = mat2(0.62, -0.7846, 0.7846, 0.62) * d.yz;
  float pixel = clamp(length(fwidth(d)) * 0.6, 0.0002, 0.5);
  vec3 col = sky(d, pixel) * 1.7;
  col += vec3(0.35, 0.55, 0.95) * (0.018 + 0.7 * pow(e, 34.0));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const wormholeVertex = /* glsl */ `
varying vec3 vNormalW;
varying vec3 vViewDirW;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vViewDirW = cameraPosition - wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;
