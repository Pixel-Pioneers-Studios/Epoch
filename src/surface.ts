import * as THREE from 'three';
import { air, AIR_GLSL } from './air';
import { snowLine, SNOW_GLSL } from './snow';
import { LAKE, PASS } from './noise';
import { here } from './place';
import { detail, LAYER, SLOPE } from './textures';
import { hairMap } from './hair';

/**
 * What things are made of. Patches the game's plain Lambert materials so that a painted colour becomes a surface: grain
 * and relief from textures.ts, the way its kind of surface takes light (a sheen on wet stone and hair, light glowing
 * through leaves and the edges of ears), snow on top in an ice age, and the haze of air.ts over all of it.
 *
 * Only skin has texture coordinates (see `uSkin`); nothing else needs them: the pattern is projected along the three axes and blended
 * where they meet. Static things are projected in world space; anything that moves carries its pattern in the space it
 * was modelled in, so a hide does not swim as the deer runs.
 */

/** `scenery` works its surface out from the painted colour: merged tiles hold bark, leaves, stone and clay in one mesh. */
export type Kind = 'scenery' | 'ground' | 'skin' | 'hair' | 'fur' | 'pelt' | 'hide' | 'cloth' | 'bone' | 'eye' | 'stone' | 'blade' | 'plain'
  /** Cards cut out of the picture of twigs (foliage.ts). */
  | 'leaves'
  /** A whole person in one mesh (bodies.ts): each vertex says which part it belongs to. */
  | 'body';

interface Spec {
  /** Pattern, its repeats per metre, and how deep its relief is. */
  layer: keyof typeof LAYER; scale: number; bump: number;
  /** How much of the pattern's light and dark shows. */
  tone: number;
  /** Highlight: strength and sharpness. */
  spec: number; gloss: number;
  /** Light that bleeds round into the shade (skin: red first). */
  wrap: [number, number, number];
  /** Strands run along the body instead of down it. */
  along?: boolean;
}
const SPECS: Record<Exclude<Kind, 'scenery' | 'ground' | 'body' | 'leaves'>, Spec> = {
  skin: { layer: 'skin', scale: 9, bump: 0.07, tone: 0.5, spec: 0.22, gloss: 14, wrap: [0.2, 0.11, 0.08] },
  hair: { layer: 'fur', scale: 5.5, bump: 1.1, tone: 1, spec: 0.13, gloss: 22, wrap: [0.15, 0.12, 0.1] },
  fur: { layer: 'fur', scale: 2.6, bump: 1, tone: 1, spec: 0.04, gloss: 8, wrap: [0.2, 0.18, 0.15] },
  pelt: { layer: 'fur', scale: 2.4, bump: 0.7, tone: 0.9, spec: 0.07, gloss: 10, wrap: [0.18, 0.16, 0.14], along: true },
  hide: { layer: 'skin', scale: 2.2, bump: 0.6, tone: 1, spec: 0.09, gloss: 12, wrap: [0.1, 0.08, 0.06] },
  cloth: { layer: 'cloth', scale: 4.5, bump: 0.4, tone: 0.8, spec: 0.03, gloss: 6, wrap: [0.14, 0.14, 0.16] },
  bone: { layer: 'bark', scale: 2.5, bump: 0.25, tone: 0.4, spec: 0.15, gloss: 20, wrap: [0.15, 0.13, 0.1] },
  eye: { layer: 'skin', scale: 1, bump: 0, tone: 0, spec: 1.4, gloss: 120, wrap: [0.1, 0.1, 0.1] },
  stone: { layer: 'rock', scale: 0.55, bump: 1, tone: 1, spec: 0.07, gloss: 14, wrap: [0, 0, 0] },
  blade: { layer: 'fur', scale: 1.5, bump: 0.15, tone: 0.35, spec: 0.04, gloss: 14, wrap: [0.1, 0.1, 0.05] },
  plain: { layer: 'soil', scale: 1.2, bump: 0.5, tone: 0.7, spec: 0.02, gloss: 8, wrap: [0, 0, 0] },
};

/** What each part of a body is made of, by the name of its material. */
export const SKINS: Record<string, Exclude<Kind, 'scenery' | 'ground' | 'body' | 'leaves'>> = {
  skin: 'skin', hair: 'hair', fur: 'fur', cloak: 'fur', coat: 'cloth', pants: 'cloth', boot: 'hide', pack: 'cloth',
  deer: 'pelt', wolf: 'pelt', cat: 'pelt', mammoth: 'fur', ox: 'pelt', goat: 'pelt', dog: 'pelt', horn: 'bone', antler: 'bone', tusk: 'bone', fang: 'bone', eye: 'eye', deyes: 'eye',
};
/** The parts a person can be made of, in the order the `part` attribute counts them. */
export const BODY_PARTS = ['skin', 'hair', 'fur', 'cloak', 'coat', 'pants', 'boot', 'pack', 'eye'];

/** Leaves and blades let light through (SCENERY_GLSL does the same for anything painted green). */
const THROUGH: Partial<Record<Kind, number>> = { blade: 0.6 };

const f = (n: number) => n.toFixed(4);

/** Reading the patterns. `Tex` is a slope in the space of `p`, a brightness and a height. */
const DETAIL_GLSL = /* glsl */ `
uniform mediump sampler2DArray uDetail;
struct Tex { vec3 g; float tone; float h; };
vec3 axes(vec3 n) { vec3 w = abs(n); w = w * w * w; return w / (w.x + w.y + w.z); }
Tex flatTex(vec2 uv, float layer) {
  vec4 t = texture(uDetail, vec3(uv, layer));
  vec2 g = (t.rg * 2.0 - 1.0) * ${f(SLOPE)};
  return Tex(vec3(g.x, 0.0, g.y), t.b * 2.0, t.a);
}
Tex triTex(vec3 p, vec3 w, float layer) {
  vec4 x = texture(uDetail, vec3(p.zy, layer)), y = texture(uDetail, vec3(p.xz, layer)), z = texture(uDetail, vec3(p.xy + 0.37, layer));
  vec2 gx = x.rg * 2.0 - 1.0, gy = y.rg * 2.0 - 1.0, gz = z.rg * 2.0 - 1.0;
  Tex t;
  t.g = (vec3(0.0, gx.y, gx.x) * w.x + vec3(gy.x, 0.0, gy.y) * w.y + vec3(gz.x, gz.y, 0.0) * w.z) * ${f(SLOPE)};
  t.tone = (x.b * w.x + y.b * w.y + z.b * w.z) * 2.0;
  t.h = x.a * w.x + y.a * w.y + z.a * w.z;
  return t;
}
`;

/** Light on a surface. The globals are set by each material before three.js adds up the lights. */
export const LIGHT_GLSL = /* glsl */ `
float sSpec = 0.0, sGloss = 10.0, sThrough = 0.0;
vec3 sWrap = vec3(0.0);
vec3 sStrand = vec3(0.0); // along the hair, where there is any
float sShift = 0.0;       // and how far up or down it this strand's shine sits
void RE_Direct_Surface(const in IncidentLight light, const in vec3 pos, const in vec3 n, const in vec3 v, const in vec3 cn, const in LambertMaterial m, inout ReflectedLight r) {
  // Out of a lamp's reach, or a lamp that is not lit: most of the screen, most of the time.
  if (max(light.color.r, max(light.color.g, light.color.b)) < 1e-4) return;
  float nl = dot(n, light.direction);
  vec3 wrapped = max(vec3(0.0), (nl + sWrap) / (1.0 + sWrap)) / (1.0 + sWrap);
  r.directDiffuse += wrapped * light.color * BRDF_Lambert(m.diffuseColor);
  // Leaves and grass: light arriving on the far side comes through, strongest looking toward it.
  float through = sThrough * (0.35 * max(0.0, 0.35 - nl) + 0.6 * pow(max(0.0, dot(-v, light.direction)), 5.0));
  r.directDiffuse += through * light.color * BRDF_Lambert(m.diffuseColor * vec3(1.1, 1.15, 0.6));
  if (dot(sStrand, sStrand) > 0.5) {
    // A strand is a thin cylinder: it shines in a band across the hair, not in a spot. Twice: once off its surface, and once,
    // further down and in its own colour, from the light that has been through it.
    vec3 h = normalize(light.direction + v);
    float facing = smoothstep(-0.25, 0.45, nl);
    float a = dot(normalize(sStrand + n * (0.10 + sShift)), h), b = dot(normalize(sStrand + n * (sShift - 0.16)), h);
    float one = pow(sqrt(max(0.0, 1.0 - a * a)), 90.0), two = pow(sqrt(max(0.0, 1.0 - b * b)), 22.0);
    r.directDiffuse += light.color * facing * (one * sSpec + two * m.diffuseColor * 0.22);
    return;
  }
  if (sSpec > 0.0) {
    vec3 h = normalize(light.direction + v);
    float fr = 0.25 + 0.75 * pow(1.0 - max(0.0, dot(v, h)), 5.0);
    r.directDiffuse += light.color * (sSpec * fr * (sGloss + 8.0) / 25.0 * pow(max(0.0, dot(n, h)), sGloss) * max(0.0, nl));
  }
}
#undef RE_Direct
#define RE_Direct RE_Direct_Surface
void RE_Indirect_Surface(const in vec3 irradiance, const in vec3 pos, const in vec3 n, const in vec3 v, const in vec3 cn, const in LambertMaterial m, inout ReflectedLight r) {
  r.indirectDiffuse += irradiance * BRDF_Lambert(m.diffuseColor);
  // Black hair in the shade is not black: every strand mirrors a little of the sky, most where it lies across the view.
  float along = dot(sStrand, v);
  r.indirectDiffuse += irradiance * RECIPROCAL_PI * sSpec * dot(sStrand, sStrand) * (0.35 + 0.65 * (1.0 - along * along)) * (1.0 + 4.0 * max(0.0, sShift + 0.1));
}
#undef RE_IndirectDiffuse
#define RE_IndirectDiffuse RE_Indirect_Surface
`;

/** Haze and mist instead of three.js's single flat fog colour. Needs `vWorldP`. */
export const FOG_GLSL = /* glsl */ `
#ifdef USE_FOG
{
  vec3 toP = vWorldP - cameraPosition;
  vec3 haze = airColor(fogColor, normalize(toP));
  #ifdef FOG_EXP2
    float fogK = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
  #else
    float fogK = smoothstep(fogNear, fogFar, length(toP));
    fogK = max(fogK, mistAt(cameraPosition, vWorldP));
  #endif
  gl_FragColor.rgb = mix(gl_FragColor.rgb, haze, fogK);
}
#endif
`;

export const airUniforms = (sh: { uniforms: Record<string, THREE.IUniform> }) => { Object.assign(sh.uniforms, air, { uSnowLine: snowLine, uDetail: { value: detail } }); };

/** Which pattern a painted colour means, and how it takes light. Works on ratios, so baked shading does not change it. */
const SCENERY_GLSL = /* glsl */ `
  float hiC = max(col.r, max(col.g, col.b)) + 1e-4, sat = 1.0 - min(col.r, min(col.g, col.b)) / hiC;
  float leafy = smoothstep(0.03, 0.14, (col.g - max(col.r, col.b)) / hiC);
  float layer, sc, bump;
  bool foliage = leafy > 0.5;
  if (foliage) {
    // A conifer's green leans to blue (art/build_props.py paints it so): needles, not leaves.
    bool needles = col.b > col.g * 0.38;
    layer = needles ? ${f(LAYER.turf)} : ${f(LAYER.leaf)}; sc = needles ? 1.15 : 0.95; bump = 0.7; sThrough = 0.5; sSpec = 0.05; sGloss = 12.0;
  }
  else if (sat < 0.42) { layer = ${f(LAYER.rock)}; sc = 0.3; bump = 1.1; sSpec = 0.05; sGloss = 10.0; }
  else if (sat > 0.79) { layer = ${f(LAYER.bark)}; sc = 0.75; bump = 1.2; }
  else { layer = ${f(LAYER.soil)}; sc = 0.5; bump = 0.8; }
  vec3 ax = axes(Ng);
  Tex t = triTex(P * sc, ax, layer);
  float tone = t.tone, cut = 1.0;
  if (foliage) {
    // Leaves grow in sprays: the same pattern again, several times larger, breaks a round crown into clumps that catch
    // the light apart. It still shows from far off, when the single leaves have blurred together.
    Tex big = triTex(P * 0.13 + 0.4, ax, layer);
    t.g += big.g * 0.75;
    tone *= 0.55 + 0.45 * big.tone;
    float edge = mix(t.h, big.h, 0.35 + 0.4 * smoothstep(14.0, 45.0, vViewPosition.z));
    cut = edge - 0.5;
    // Living green is duller than paint, and no two plants quite match.
    float lum = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1));
    diffuseColor.rgb = mix(vec3(lum) * vec3(1.12, 1.0, 0.62), diffuseColor.rgb, 0.45) * (0.85 + 0.35 * snowNoise(P.xz * 0.23));
  }
`;

/** Leaves on a tree: `leafTx` is the picture (foliage.ts), already cut out. The card is lit as part of the crown, each leaf a little its own way. */
const LEAVES_GLSL = /* glsl */ `
  float bump = 0.0, tone = leafTx.r * 2.0;
  Tex t = Tex(vec3(0.0), 1.0, 0.5);
  normal *= faceDirection; // the crown has one outside, whichever side of a card you see
  {
    vec3 ex = dFdx(-vViewPosition), ey = dFdy(-vViewPosition);
    vec2 ux = dFdx(vMapUv), uy = dFdy(vMapUv);
    float turn = sign(ux.x * uy.y - uy.x * ux.y);
    vec3 across = (ex * uy.y - ey * ux.y) * turn, down = (ey * ux.x - ex * uy.x) * turn;
    vec2 tilt = leafTx.gb * 2.0 - 1.0;
    normal = normalize(normal + (normalize(across + 1e-9) * tilt.x - normalize(down + 1e-9) * tilt.y) * 0.55);
  }
  // No two trees quite match, and young leaves at the tips are yellower.
  diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))) * vec3(1.12, 1.0, 0.62), diffuseColor.rgb, 0.75) * (0.82 + 0.36 * snowNoise(P.xz * 0.19 + 7.0));
  diffuseColor.rgb *= mix(vec3(0.94, 0.98, 1.1), vec3(1.12, 1.05, 0.78), smoothstep(0.3, 0.75, leafTx.r));
  sThrough = 0.75; sSpec = 0.07; sGloss = 14.0;
`;

/** Built when a ground material is, since the wet ground follows the land's water (it changes when the people move on). */
const GROUND_GLSL = () => /* glsl */ `
  // Each kind of ground at two sizes (the second hides the repeats), laid over each other by height, so grass thins out
  // into the dirt blade by blade and stones stand up through it.
  float bare = vGround.x, stony = vGround.y, sandy = vGround.z;
  // The way in is the way on moved south (noise.ts, PASS): read it as if it were there, so the two halves of the canyon wear
  // the same pattern where they meet. Out in the land nobody can tell what this does to the far south.
  if (P.z > 120.0) P.z -= ${f(PASS.in - PASS.out)};
  vec2 q = P.xz;
  // Noise read from the side as well as from above, by how the ground faces: read from above only, it ran straight down cliffs
  // in streaks (the passes' walls). On flat ground it is exactly the old reading.
  vec3 ax = axes(Ng);
  #define GROUND_N3(k) (snowNoise(P.zy * (k)) * ax.x + snowNoise(P.xz * (k)) * ax.y + snowNoise(P.xy * (k)) * ax.z)
  float big = GROUND_N3(0.05) * 0.6 + GROUND_N3(0.31) * 0.4;
  float steep = smoothstep(0.72, 0.5, Ng.y);
  stony = max(stony, steep);
  float worn = smoothstep(0.62, 0.8, big) * 0.55;
  vec4 w = vec4(max(0.0, 1.0 - bare - stony - sandy), max(bare, worn), stony, sandy);
  Tex gr = Tex(vec3(0.0), 1.0, 0.5), so = gr, so2 = gr, ro = gr;
  if (w.x > 0.004) gr = flatTex(q * 0.55, ${f(LAYER.turf)});
  if (w.y + w.w > 0.004) {
    so = flatTex(q * 0.42, ${f(LAYER.soil)});
    so2 = flatTex(mat2(0.8, 0.6, -0.6, 0.8) * q * 1.13 + 0.3, ${f(LAYER.soil)});
    float far = smoothstep(10.0, 40.0, vViewPosition.z);
    so.tone = mix(so.tone, 1.0, far * 0.8); so2.tone = mix(so2.tone, 1.0, far * 0.8);
  }
  if (w.z > 0.004) {
    // A cliff is cracked; rock you walk on is worn smooth. Cracks and deep grit there turn into black lines and flecks in a low sun.
    Tex cliff = triTex(P * 0.16, axes(Ng), ${f(LAYER.rock)});
    Tex s1 = flatTex(q * 0.17, ${f(LAYER.slab)}), s2 = flatTex(mat2(0.8, 0.6, -0.6, 0.8) * q * 0.61 + 0.3, ${f(LAYER.slab)});
    ro.g = mix(s1.g * 0.6 + s2.g * 0.7, cliff.g, steep);
    ro.tone = mix(s1.tone * 0.5 + s2.tone * 0.5, cliff.tone, steep);
    ro.h = mix(s1.h * 0.5 + s2.h * 0.5, cliff.h, steep);
  }
  vec4 hts = vec4(gr.h * 0.8 + 0.1, so.h * 0.55 + so2.h * 0.35, ro.h, so2.h * 0.6) + w * 1.6;
  float top = max(hts.x * step(0.01, w.x), max(hts.y * step(0.01, w.y), max(hts.z * step(0.01, w.z), hts.w * step(0.01, w.w)))) - 0.28;
  w = max(hts - top, 0.0) * step(0.01, w);
  w /= w.x + w.y + w.z + w.w;
  Tex t;
  t.g = gr.g * 0.5 * w.x + (so.g + so2.g * 0.8) * w.y * 1.1 + ro.g * w.z * 0.95 + (so.g * 0.2 + so2.g * 0.5) * w.w;
  float tone = gr.tone * w.x + mix(so.tone, so2.tone, 0.4) * w.y + ro.tone * w.z + mix(1.0, so2.tone, 0.5) * w.w;
  tone *= 0.74 + 0.36 * big + 0.16 * GROUND_N3(1.7);
  // Where the turf is worn through, the earth under it shows its own colour.
  vec3 earth = vec3(0.17, 0.115, 0.068);
  diffuseColor.rgb = mix(diffuseColor.rgb, earth, w.y * (1.0 - bare) * 0.75);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.185, 0.165), w.z * steep * (1.0 - vGround.y) * 0.8);
  float bump = 0.9;
  // Wet sand at the water's edge: darker, and it shines.
  float wet = (1.0 - smoothstep(-1.12, -0.72, vWorldP.y)) * ${here.river ? '1.0' : `(1.0 - smoothstep(${f(LAKE.r + 4)}, ${f(LAKE.r + 10)}, distance(vWorldP.xz, vec2(${f(LAKE.x)}, ${f(LAKE.z)}))))`};
  diffuseColor.rgb *= 1.0 - 0.45 * wet;
  bump *= 1.0 - 0.7 * wet;
  sSpec = 0.02 + wet * 0.5; sGloss = 8.0 + wet * 60.0;
`;

/** How far a point stands between the eye and you, 0..1: a column along the line of sight, soft at its edge. */
const CLEAR_GLSL = /* glsl */ `
uniform vec4 uYou;
uniform vec4 uTalk;
float speckle(vec2 p) { return fract(52.9829189 * fract(dot(floor(p), vec2(0.06711056, 0.00583715)))); }
/** The column from the camera to a: soft at \`wide\` metres from the line, and it stops just short of a. */
float column(vec3 p, vec3 a, float wide) {
  vec3 ab = a - cameraPosition, ap = p - cameraPosition;
  float l = length(ab), s = dot(ap, ab) / l;
  if (s > l - 0.35) return 0.0;
  float off = length(ap - ab / l * max(s, 0.0));
  return (1.0 - smoothstep(0.95 * wide, 1.45 * wide, off)) * (1.0 - smoothstep(l - 0.75, l - 0.35, s));
}
float inTheWay(vec3 p) {
  if (uYou.w < 0.01) return 0.0;
  // Talking: one narrow column to each of you, and whatever is close enough to the lens to fill the picture.
  // A wide column here faded the walls and huts beside you too (they are near the line, not on it).
  if (uTalk.w > 0.5) return 1.02 * max(max(column(p, uYou.xyz, 1.0), column(p, uTalk.xyz, 1.0)), 1.0 - smoothstep(0.6, 1.0, distance(p, cameraPosition)));
  return 1.02 * min(uYou.w, 1.0) * column(p, uYou.xyz, uYou.w > 1.5 ? 4.5 : 1.0);
}
`;

const specGlsl = (s: Spec, through = 0) => /* glsl */ `
  vec3 q = P * ${f(s.scale)};
  Tex t = triTex(${s.along ? 'q.xzy' : 'q'}, axes(${s.along ? 'Ng.xzy' : 'Ng'}), ${f(LAYER[s.layer])});
  ${s.along ? 't.g = t.g.xzy;' : ''}
  float bump = ${f(s.bump)}, tone = mix(1.0, t.tone, ${f(s.tone)});
  sSpec = ${f(s.spec)} * (0.4 + 0.9 * t.h); sGloss = ${f(s.gloss)};
  sThrough = ${f(through)};
  sWrap = vec3(${s.wrap.map(f).join(', ')});
`;

/** An average patch of the skin textures, linear: the same number as in art/build_people.py. */
const SKIN_MID = 0.5;

/** The same for a whole person: every part's numbers in a table, looked up by the part this pixel belongs to. */
const BODY_GLSL = (() => {
  const all = BODY_PARTS.map((n) => SPECS[SKINS[n]]), N = all.length;
  return {
    table: /* glsl */ `
const vec4 BODY_A[${N}] = vec4[${N}](${all.map((s) => `vec4(${[LAYER[s.layer], s.scale, s.bump, s.tone].map(f).join(', ')})`).join(', ')});
const vec2 BODY_B[${N}] = vec2[${N}](${all.map((s) => `vec2(${f(s.spec)}, ${f(s.gloss)})`).join(', ')});
const vec3 BODY_W[${N}] = vec3[${N}](${all.map((s) => `vec3(${s.wrap.map(f).join(', ')})`).join(', ')});
flat varying float vPart;
varying vec2 vSkinUv;
uniform sampler2D uSkin, uHair;
`,
    use: /* glsl */ `
  int part = int(vPart + 0.5);
  vec4 A = BODY_A[part];
  Tex t = triTex(P * A.y, axes(Ng), A.x);
  float bump = A.z, tone = mix(1.0, t.tone, A.w);
  sSpec = BODY_B[part].x * (0.4 + 0.9 * t.h); sGloss = BODY_B[part].y;
  sWrap = BODY_W[part];
  // Skin has a picture of its own: pores, lips, creases, a little blood under the surface. It is evened out round ${f(SKIN_MID)}, so it
  // shades whatever tone this person has. Read outside the branch, or its mip levels would break along the edge of a part.
  vec3 pic = texture(uSkin, vSkinUv).rgb;
  if (part == 0) {
    diffuseColor.rgb *= pic / ${f(SKIN_MID)};
    // Lips are smoother and wetter than cheeks.
    sSpec *= 1.0 + 1.2 * smoothstep(1.25, 1.7, pic.r / max(pic.g, 0.02));
  }
  // Hair up close is cards cut out along the strands (hair.ts). What has no place in that picture (brows, lashes, the light version) is solid.
  vec4 lock = texture(uHair, vSkinUv);
  float crisp = fwidth(lock.a);
  vec3 ex = dFdx(-vViewPosition), ey = dFdy(-vViewPosition);
  vec2 ux = dFdx(vSkinUv), uy = dFdy(vSkinUv);
  if (part == ${BODY_PARTS.indexOf('hair')} && vSkinUv.x > 0.001) {
    diffuseColor.a = clamp((lock.a - 0.5) / max(crisp, 0.02) + 0.5, 0.0, 1.0);
    if (diffuseColor.a < 0.1) discard;
    normal *= faceDirection; // both sides of a card are the outside of the head
    tone = lock.r * 2.0 * (0.85 + 0.15 * t.tone);
    bump = 0.0;
    // The card is flat between its corners, but the normal is not: square the strand to it, or every facet would shine by itself.
    vec3 run = normalize((ey * ux.x - ex * uy.x) * sign(ux.x * uy.y - uy.x * ux.y) + 1e-9);
    sStrand = normalize(run - normal * dot(run, normal) + 1e-6);
    sShift = (lock.r - 0.42) * 0.9;
    sSpec = 0.012 + 0.022 * lock.r;
  }
`,
  };
})();

/** The way leaves move. */
const SWAY_GLSL = /* glsl */ `{
          // Boughs rock slowly, the tips of the cards shiver. The trunk end of a card stays where it is.
          vec3 wp = (modelMatrix * vec4(position, 1.0)).xyz;
          float loose = fract(uv.x < 0.5 ? 1.0 - uv.y : 1.0 - uv.y * 2.0);
          float gust = 0.45 + 0.55 * sin(uTime * 0.55 - wp.x * 0.05 - wp.z * 0.03);
          transformed += (vec3(0.04, 0.0, 0.02) * sin(uTime * 1.1 + wp.x * 0.6 + wp.y * 0.3)
            + vec3(0.02, 0.03, 0.02) * sin(uTime * vec3(3.1, 2.7, 3.7) + wp.zxy * 2.3)) * loose * (0.4 + gust);
        }`;

/** Patch a Lambert material. `moves`: it is on something that moves or is posed, so its pattern travels with it. */
export function surface<T extends THREE.Material>(m: T, kind: Kind = 'scenery', moves = false): T {
  m.onBeforeCompile = (sh) => {
    airUniforms(sh);
    if (kind === 'body') { sh.uniforms.uTint = { value: m.userData.tints }; sh.uniforms.uSkin = { value: m.userData.skin }; sh.uniforms.uHair = { value: hairMap }; }
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vP; varying vec3 vNg; varying vec3 vWorldP; varying float vSnowUp;
        ${kind === 'leaves' ? 'uniform float uTime;' : ''}
        ${kind === 'ground' ? 'attribute vec3 ground; varying vec3 vGround;' : ''}
        ${kind === 'body' ? `attribute float part; attribute vec2 skinUv; flat varying float vPart; varying vec2 vSkinUv; uniform vec3 uTint[${BODY_PARTS.length}];` : ''}`)
      .replace('#include <color_vertex>', `#include <color_vertex>
        ${kind === 'body' ? 'vPart = part; vSkinUv = skinUv; vColor.rgb *= uTint[int(part + 0.5)];' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${kind === 'leaves' ? SWAY_GLSL : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        {
          vec4 sp = vec4(transformed, 1.0);
          vec3 sn = objectNormal;
          mat4 im = modelMatrix;
          #ifdef USE_INSTANCING
            im = modelMatrix * instanceMatrix;
          #endif
          vWorldP = (im * sp).xyz;
          vec3 wn = mat3(im) * sn;
          vSnowUp = normalize(wn).y;
          ${moves
            ? 'vP = position * vec3(length(im[0].xyz), length(im[1].xyz), length(im[2].xyz)); vNg = normal;'
            : 'vP = vWorldP; vNg = wn;'}
          ${kind === 'ground' ? 'vGround = ground;' : ''}
        }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vP; varying vec3 vNg; varying vec3 vWorldP; varying float vSnowUp;
        ${kind === 'ground' ? 'varying vec3 vGround;' : ''}
        ${kind === 'scenery' || kind === 'leaves' ? CLEAR_GLSL : ''}
        ${AIR_GLSL}${SNOW_GLSL}${DETAIL_GLSL}${kind === 'body' ? BODY_GLSL.table : ''}`)
      .replace('#include <lights_lambert_pars_fragment>', `#include <lights_lambert_pars_fragment>\n${LIGHT_GLSL}`)
      .replace('#include <map_fragment>', kind === 'leaves' ? `
        vec4 leafTx = texture2D(map, vMapUv);
        diffuseColor.a = leafTx.a;` : '#include <map_fragment>')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec3 P = vP, Ng = normalize(vNg), col = diffuseColor.rgb;
          #ifdef FLAT_SHADED
            Ng = normalize(cross(dFdx(vP), dFdy(vP)));
          #endif
          float snow = ${moves ? '0.0' : 'snowCover(vWorldP, vSnowUp)'}; // it settles on the land, not on people
          ${kind === 'scenery' ? SCENERY_GLSL : kind === 'leaves' ? LEAVES_GLSL : kind === 'ground' ? GROUND_GLSL() : kind === 'body' ? BODY_GLSL.use : specGlsl(SPECS[kind], THROUGH[kind])}
          ${kind === 'leaves' ? `
          // The camera is often inside a crown: leaves between it and you go, and so does anything close enough to fill the picture.
          float close = min(uYou.w, 1.0) * 1.02 * (1.0 - smoothstep(3.2, 5.5, distance(vWorldP, cameraPosition)));
          if (max(close, inTheWay(vWorldP)) > speckle(gl_FragCoord.xy)) discard;` : ''}
          ${kind === 'scenery' ? `
          // Trunks, crowns and eaves between the camera and you are cut away. Their shadows stay.
          if (layer != ${f(LAYER.rock)} && inTheWay(vWorldP) > speckle(gl_FragCoord.xy)) discard;
          // Leaves thin out toward the edge of a crown, so it ends in leaves and not in a smooth curve.
          if (foliage) {
            float facing = abs(dot(normalize(vViewPosition), normal)), near = 1.0 - smoothstep(60.0, 110.0, vViewPosition.z);
            if (cut < -(0.1 + facing * 0.85) * near - (1.0 - near)) discard;
          }` : ''}
          diffuseColor.rgb = mix(diffuseColor.rgb * tone, vec3(0.86, 0.9, 0.95), snow);
          bump *= 1.0 - 0.75 * snow;
          sThrough *= 1.0 - snow;
          // Tilt the normal by the slope of the pattern along the surface (as three.js's bump maps do, but from a stored
          // slope instead of differences between pixels, so it stays smooth up close).
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
          vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
          float det = dot(sx, r1) * faceDirection;
          vec2 dh = vec2(dot(t.g, dFdx(vP)), dot(t.g, dFdy(vP))) * bump;
          vec3 bent = abs(det) * normal - sign(det) * (dh.x * r1 + dh.y * r2);
          float bl = length(bent);
          if (bl > 1e-12) normal = bent / bl;
        }`)
      .replace('#include <fog_fragment>', FOG_GLSL);
  };
  m.userData.kind = kind; // merged scenery keeps it (statics.ts)
  // The ground's code depends on the land, so a new land must not be handed the last one's program.
  const key = `surface-${kind}${moves ? '-m' : ''}${kind === 'ground' ? `-${here.id}` : ''}`;
  m.customProgramCacheKey = () => key;
  return m;
}
