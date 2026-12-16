/*
 * GLSL of the 3D model. World units are degrees of latitude: x to the east (a degree of longitude is a little shorter
 * there), y to the north, z up. The ground is one image (scripts/build-relief.mjs) whose single channel holds the
 * distance to the coast at sea and the elevation on land; the coastline is the line where it equals uCoast.x, which
 * keeps it sharp at any size.
 */

const COMMON = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uGround;
uniform vec4 uBounds;   // west, south, east, north of the image
uniform vec2 uCoast;    // value at the coastline, width of the rise behind it
uniform float uGamma;
uniform float uSlab;    // thickness of the land
uniform float uRelief;  // height of a 3,000 m mountain

vec2 toUv(vec2 p) { return vec2((p.x - uBounds.x) / (uBounds.z - uBounds.x), (uBounds.w - p.y) / (uBounds.w - uBounds.y)); }
vec2 toWorld(vec2 uv) { return vec2(mix(uBounds.x, uBounds.z, uv.x), mix(uBounds.w, uBounds.y, uv.y)); }
float elevation(float v) { return pow(clamp((v - uCoast.x - uCoast.y) / (1.0 - uCoast.x - uCoast.y), 0.0, 1.0), 1.0 / uGamma); }
`;

const FOG = /* glsl */ `
uniform vec3 uSky;      // color of the page behind: far ground fades into it
uniform vec2 uFog;      // distances where fading starts and ends
vec3 fogged(vec3 c, float d) { return mix(c, uSky, smoothstep(uFog.x, uFog.y, d)); }
`;

/** The sea: lines that follow the coast, the degree grid and the land's soft shadow, drawn over the page itself. */
export const SEA_VS = `${COMMON}
uniform mat4 uCamera;
out vec2 vPos;
out float vDist;
void main() {
  vPos = mix(uBounds.xy, uBounds.zw, vec2(gl_VertexID & 1, gl_VertexID >> 1));
  gl_Position = uCamera * vec4(vPos, 0.0, 1.0);
  vDist = gl_Position.w;
}`;

export const SEA_FS = `${COMMON}
uniform vec3 uLine;
uniform vec3 uShadow;
uniform vec4 uSeaInk;   // strength of: coastal lines, grid, shadow of the land, shallow water
uniform vec2 uSunFlat;  // how far a shadow moves per unit of height
uniform vec2 uFog;
uniform float uSeaKm;
uniform vec2 uGrid;     // where 120 E and 10 N cross
uniform float uLonScale;
in vec2 vPos;
in float vDist;
out vec4 color;

float stroke(float value, float at) {
  float w = fwidth(value);
  return 1.0 - smoothstep(w * 0.5, w * 1.5, abs(value - at));
}
void main() {
  // Softened copies of the image: the lines should flow around the islands, not follow every inlet.
  vec2 uv = toUv(vPos);
  float km = (1.0 - min(1.0, textureLod(uGround, uv, 2.5).r / uCoast.x)) * uSeaKm;
  float lines = 0.0;
  for (int i = 0; i < 5; i++) {
    float f = float(i);
    lines = max(lines, stroke(km, 8.0 + f * 9.5 + f * f * 2.4) * (1.0 - f * 0.19));
  }
  float shallow = 1.0 - smoothstep(0.0, 40.0, km);

  vec2 cell = (vPos - uGrid) / vec2(5.0 * uLonScale, 5.0);
  vec2 g = abs(fract(cell - 0.5) - 0.5) / fwidth(cell);
  float grid = 1.0 - min(min(g.x, g.y), 1.0);

  float shade = smoothstep(uCoast.x - 0.11, uCoast.x + 0.05, textureLod(uGround, toUv(vPos - uSunFlat * uSlab * 1.4), 2.0).r);

  vec2 e = min(vPos - uBounds.xy, uBounds.zw - vPos);
  float edge = smoothstep(0.0, 2.4, min(e.x, e.y)) * (1.0 - smoothstep(uFog.x, uFog.y, vDist));
  float ink = max(max(lines * uSeaInk.x, grid * uSeaInk.y), shallow * uSeaInk.w) * edge;
  float dark = shade * uSeaInk.z * edge;
  // Lines over the shadow, both see-through (premultiplied).
  color = vec4(uShadow * dark * (1.0 - ink) + uLine * ink, dark * (1.0 - ink) + ink);
}`;

/** The edge of the land: thin layers stacked from the water up. */
export const EDGE_VS = `${COMMON}
layout(location = 0) in vec2 aUv;
uniform mat4 uCamera;
uniform float uLayers;
out vec2 vUv;
out float vUp;
out float vDist;
void main() {
  vUp = float(gl_InstanceID) / uLayers;
  vUv = aUv;
  gl_Position = uCamera * vec4(toWorld(aUv), vUp * uSlab, 1.0);
  vDist = gl_Position.w;
}`;

export const EDGE_FS = `${COMMON}${FOG}
uniform vec3 uEdgeLow;
uniform vec3 uEdgeHigh;
in vec2 vUv;
in float vUp;
in float vDist;
out vec4 color;
void main() {
  float v = texture(uGround, vUv).r;
  float w = fwidth(v);
  float a = smoothstep(uCoast.x - w * 0.6, uCoast.x + w * 0.6, v);
  if (a < 0.02) discard;
  color = vec4(fogged(mix(uEdgeLow, uEdgeHigh, vUp), vDist) * a, a);
}`;

/** The top of the land, lifted by the real elevation and shaded like a paper relief map. */
export const LAND_VS = `${COMMON}
layout(location = 0) in vec2 aUv;
uniform mat4 uCamera;
out vec2 vUv;
out float vDist;
void main() {
  vUv = aUv;
  float z = uSlab + elevation(textureLod(uGround, aUv, 1.0).r) * uRelief;
  gl_Position = uCamera * vec4(toWorld(aUv), z, 1.0);
  vDist = gl_Position.w;
}`;

export const LAND_FS = `${COMMON}${FOG}
uniform vec3 uSun;
uniform vec3 uLand;
uniform vec3 uLandHigh;
uniform vec3 uLandShade;
uniform vec3 uRim;
uniform float uRimInk;
uniform vec2 uTexel;
in vec2 vUv;
in float vDist;
out vec4 color;
float at(vec2 o) { return elevation(texture(uGround, vUv + o * uTexel).r); }
void main() {
  float v = texture(uGround, vUv).r;
  float w = fwidth(v);
  float a = smoothstep(uCoast.x - w * 0.6, uCoast.x + w * 0.6, v);
  if (a < 0.02) discard;
  vec2 slope = vec2(at(vec2(-1.5, 0)) - at(vec2(1.5, 0)), at(vec2(0, 1.5)) - at(vec2(0, -1.5)));
  vec3 n = normalize(vec3(slope * 9.0, 1.0));
  float light = clamp(dot(n, uSun) / uSun.z, 0.0, 1.9);
  float e = elevation(v);
  vec3 base = mix(uLand, uLandHigh, smoothstep(0.02, 0.55, e));
  vec3 c = light < 1.0 ? mix(uLandShade, base, smoothstep(0.0, 1.0, light)) : base + (light - 1.0) * 0.10;
  // A fine line where the land begins.
  float rim = 1.0 - smoothstep(0.0, max(w * 1.6, uCoast.y * 0.10), v - uCoast.x);
  c = mix(c, uRim, rim * uRimInk);
  color = vec4(fogged(c, vDist) * a, a);
}`;

/** Shared by the columns, their shadows and their light: place, height and growth of one column. */
const COLUMN = /* glsl */ `
layout(location = 2) in vec2 aCenter;
layout(location = 3) in vec3 aHeight;   // from, to, delay (seconds)
uniform mat4 uCamera;
uniform float uTime;                    // seconds since the heights last changed
uniform float uGrow;                    // how long one column takes
const vec4 NOWHERE = vec4(2.0, 2.0, 2.0, 1.0);
float height() {
  float t = clamp((uTime - aHeight.z) / uGrow, 0.0, 1.0);
  return mix(aHeight.x, aHeight.y, 1.0 - pow(1.0 - t, 4.0));
}
float foot() {
  float v = textureLod(uGround, toUv(aCenter), 1.0).r;
  // Far from any coast is the key to the heights, which stands on the water.
  return v < uCoast.x * 0.66 ? 0.0 : uSlab + elevation(v) * uRelief;
}
`;

/** Each column's shadow, on the land or on the sea around it. */
export const SHADOW_VS = `${COMMON}${COLUMN}
uniform vec2 uSunFlat;
uniform float uRadius;
uniform float uOnSea;
out vec2 vPos;
out float vAlong;
void main() {
  float h = height();
  float z = foot();
  vec2 dir = normalize(uSunFlat);
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vAlong = corner.y;
  vPos = aCenter + vec2(-dir.y, dir.x) * (corner.x * 2.0 - 1.0) * uRadius * 0.92 + uSunFlat * (h * corner.y + z * uOnSea);
  gl_Position = h < 0.02 ? NOWHERE : uCamera * vec4(vPos, uOnSea > 0.5 ? 0.003 : z + 0.004, 1.0);
}`;

export const SHADOW_FS = `${COMMON}
uniform vec3 uShadow;
uniform float uShadowInk;
uniform float uOnSea;
in vec2 vPos;
in float vAlong;
out vec4 color;
void main() {
  bool sea = textureLod(uGround, toUv(vPos), 0.0).r < uCoast.x;
  if (sea != uOnSea > 0.5) discard;
  float a = uShadowInk * (1.0 - vAlong * 0.5);
  color = vec4(uShadow * a, a);
}`;

/** Night: light falling on the ground around the tall columns. Where pools of light meet, the brighter one counts (see draw). */
export const LIGHT_VS = `${COMMON}${COLUMN}
uniform float uTallest;
out vec2 vAt;
out float vLevel;
void main() {
  float h = height();
  vLevel = clamp(h / uTallest, 0.0, 1.0);
  vAt = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  float z = foot();
  // None on the water: the key needs no light.
  gl_Position = h < 0.05 || z == 0.0 ? NOWHERE : uCamera * vec4(aCenter + vAt * (0.10 + vLevel * 0.75), z + 0.006, 1.0);
}`;

export const LIGHT_FS = `${COMMON}
uniform vec3 uGlowColor;
uniform float uGlow;
in vec2 vAt;
in float vLevel;
out vec4 color;
void main() {
  float d = 1.0 - min(1.0, dot(vAt, vAt));
  color = vec4(uGlowColor * d * d * (0.22 + vLevel * 0.55) * uGlow, 0.0);
}`;

export const COLUMN_VS = `${COMMON}${COLUMN}
layout(location = 0) in vec3 aCorner;   // unit hexagon: z = 0 at the foot, 1 at the top
layout(location = 1) in vec3 aNormal;
uniform float uRadius;
uniform float uTallest;
uniform int uHover;
uniform float uHoverMix;
out vec3 vNormal;
out float vUp;
out float vLevel;
out float vDist;
out float vHot;
out float vTall;
void main() {
  float h = height();
  vHot = gl_InstanceID == uHover ? uHoverMix : 0.0;
  vNormal = aNormal;
  vUp = aCorner.z;
  vTall = h;
  vLevel = clamp(h / uTallest, 0.0, 1.0);
  vec3 p = vec3(aCenter + aCorner.xy * uRadius * (1.0 + vHot * 0.3), foot() + aCorner.z * h - 0.01);
  gl_Position = h < 0.0012 ? NOWHERE : uCamera * vec4(p, 1.0);
  vDist = gl_Position.w;
}`;

export const COLUMN_FS = `${COMMON}${FOG}
uniform vec3 uSun;
uniform vec3 uRamp[4];
uniform vec3 uHot;
uniform vec3 uLight;    // light on the side away from the sun, on the sunny side, on the top
uniform float uGlow;    // night: columns shine towards their top
in vec3 vNormal;
in float vUp;
in float vLevel;
in float vDist;
in float vHot;
in float vTall;
out vec4 color;
vec3 ramp(float t) {
  float x = t * 3.0;
  return x < 1.0 ? mix(uRamp[0], uRamp[1], x) : x < 2.0 ? mix(uRamp[1], uRamp[2], x - 1.0) : mix(uRamp[2], uRamp[3], x - 2.0);
}
void main() {
  vec3 c = mix(ramp(vLevel), uHot, vHot);
  bool top = vNormal.z > 0.5;
  float side = dot(vNormal, normalize(vec3(uSun.xy, 0.0))) * 0.5 + 0.5;
  float light = top ? uLight.z : mix(uLight.x, uLight.y, side);
  // A little darker at the foot, where less light arrives.
  light *= top ? 1.0 : mix(0.82, 1.0, smoothstep(0.0, 0.22, vUp * vTall));
  light *= mix(1.0, mix(0.55, 1.15, vUp), uGlow);
  // Full light brightens towards white, not towards a stronger color.
  c = light > 1.0 ? mix(c, vec3(1.0), (light - 1.0) * 1.3) : c * light;
  color = vec4(fogged(c, vDist), 1.0);
}`;
