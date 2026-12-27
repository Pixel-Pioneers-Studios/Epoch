import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { air } from './air';

/**
 * What happens to the picture between drawing the valley and showing it. The scene is drawn in full brightness range,
 * then: soft darkening in corners, folds and under things, and a short shadow where feet, stones and roots meet the
 * ground (the sun's shadow map is too coarse for those); light bleeding from what is bright; shafts of light past
 * trees; and last the exposure and a light colour grade.
 *
 * `full` off (the Effects setting) skips all but the exposure and grade.
 */
const VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const pass = (frag: string, uniforms: Record<string, THREE.IUniform>, extra: Partial<THREE.ShaderMaterialParameters> = {}) =>
  new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: 'varying vec2 vUv;\n' + frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });

const DEPTH_GLSL = /* glsl */ `
uniform sampler2D tDepth;
uniform mat4 uInv;
uniform vec2 uNF;
float viewZ(vec2 uv) { float d = texture2D(tDepth, uv).r; return uNF.x * uNF.y / ((uNF.y - uNF.x) * d - uNF.y); }
vec3 viewPos(vec2 uv) { float z = viewZ(uv); vec4 p = uInv * vec4(uv * 2.0 - 1.0, 0.0, 1.0); p.xyz /= p.w; return p.xyz * (z / p.z); }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
`;

const BLOOM_LEVELS = 5;

export class Post {
  full = true;
  /** Set with the light: how strong the sun's shafts are, how dark the world is, and how bright to show it. */
  readonly look = { shafts: 0, night: 0, exposure: 1, contact: 1, bloom: 1 };
  /** The world is drawn at this share of the screen's sharpness (labels and menus never are). See `pace`. */
  scale = 1;
  private scene: THREE.WebGLRenderTarget;
  private ao: THREE.WebGLRenderTarget;
  private aoB: THREE.WebGLRenderTarget;
  private rays: THREE.WebGLRenderTarget;
  private bloom: THREE.WebGLRenderTarget[] = [];
  private quad = new FullScreenQuad();
  private size = new THREE.Vector2();
  private sunV = new THREE.Vector3();
  private sunP = new THREE.Vector4();

  private depthU = { tDepth: { value: null as THREE.Texture | null }, uInv: { value: new THREE.Matrix4() }, uNF: { value: new THREE.Vector2() } };

  private aoMat = pass(/* glsl */ `
    ${DEPTH_GLSL}
    uniform mat4 uProj; uniform vec3 uSunV; uniform vec2 uPx; uniform float uContact;
    /** The middle of the depth pixel that holds this point: a depth belongs to that spot and no other. */
    vec2 mid(vec2 uv) { return (floor(uv / uPx) + 0.5) * uPx; }
    void main() {
      // This picture is half the size of the depth, so its pixels' middles fall exactly where depth pixels meet. Read there,
      // rounding picks one side or the other row by row, and flat ground shades itself in dark bands. So: step off the seam.
      vec2 at = mid(vUv - 0.25 * uPx);
      float z0 = viewZ(at);
      if (-z0 > 70.0) { gl_FragColor = vec4(1.0, 1.0, 0.0, 1.0); return; }
      vec3 p = viewPos(at);
      // The surface's facing, from the nearer neighbour on each side (so edges do not smear it).
      vec3 r = viewPos(at + vec2(uPx.x, 0.0)) - p, l = p - viewPos(at - vec2(uPx.x, 0.0));
      vec3 u = viewPos(at + vec2(0.0, uPx.y)) - p, d = p - viewPos(at - vec2(0.0, uPx.y));
      vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d));
      float step1 = min(abs(r.z), abs(l.z)) + min(abs(u.z), abs(d.z)); // how much depth one pixel of this surface spans
      float noise = ign(gl_FragCoord.xy), radius = 0.85;
      float rad = min(0.16, radius * uProj[1][1] * 0.5 / -p.z), aspect = uPx.y / uPx.x;
      float sum = 0.0;
      for (int i = 0; i < 11; i++) {
        float t = (float(i) + noise) / 11.0, a = float(i) * 2.399963 + noise * 6.2832;
        vec2 uv = mid(at + vec2(cos(a) / aspect, sin(a)) * rad * t);
        vec3 v = viewPos(uv) - p;
        float vv = dot(v, v), f = max(0.0, radius * radius - vv) / (radius * radius);
        sum += f * max(0.0, dot(v, n) - 0.012 * -p.z * 0.15 - 0.01) / (vv + 0.02) * sqrt(vv);
      }
      float ao = clamp(1.0 - sum / 11.0 * 2.3, 0.0, 1.0);
      // Contact shadow: walk a little way toward the sun and see whether something is in the way.
      float lit = 1.0;
      if (uContact > 0.0 && -p.z < 26.0) {
        vec3 o = p + n * 0.012 * (1.0 + -p.z * 0.15);
        float len = 0.32;
        for (int i = 0; i < 9; i++) {
          vec3 q = o + uSunV * len * (float(i) + 0.3 + noise * 0.7) / 9.0;
          vec4 c = uProj * vec4(q, 1.0);
          vec2 uv = c.xy / c.w * 0.5 + 0.5;
          if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;
          float gap = viewZ(mid(uv)) - q.z;
          if (gap > 0.012 + step1 && gap < 0.22) { lit = float(i) / 9.0 * 0.6; break; }
        }
        lit = mix(1.0, lit, uContact * smoothstep(26.0, 16.0, -p.z) * smoothstep(-0.05, 0.25, dot(n, uSunV)));
      }
      float far = smoothstep(70.0, 35.0, -p.z);
      gl_FragColor = vec4(mix(1.0, ao, far), lit, -p.z / 70.0, 1.0);
    }`, { ...this.depthU, uProj: { value: new THREE.Matrix4() }, uSunV: { value: this.sunV }, uPx: { value: new THREE.Vector2() }, uContact: { value: 1 } });

  private blurMat = pass(/* glsl */ `
    uniform sampler2D tIn; uniform vec2 uDir;
    void main() {
      vec4 c = texture2D(tIn, vUv);
      vec2 s = c.xy; float w = 1.0;
      for (int i = -3; i <= 3; i++) {
        if (i == 0) continue;
        vec4 q = texture2D(tIn, vUv + uDir * float(i));
        float k = exp(-float(i * i) * 0.12) * max(0.0, 1.0 - abs(q.z - c.z) * 70.0 / (0.12 + c.z * 4.0));
        s += q.xy * k; w += k;
      }
      gl_FragColor = vec4(s / w, c.z, 1.0);
    }`, { tIn: { value: null }, uDir: { value: new THREE.Vector2() } });

  private downMat = pass(/* glsl */ `
    uniform sampler2D tIn; uniform vec2 uPx; uniform float uFirst;
    vec3 tap(vec2 o) {
      vec3 c = min(texture2D(tIn, vUv + o * uPx).rgb, vec3(24.0));
      if (uFirst > 0.5) { float l = max(c.r, max(c.g, c.b)); c *= max(0.0, l - 0.9) / max(l, 1e-4) / (1.0 + l * 0.15); }
      return c;
    }
    void main() {
      vec3 c = tap(vec2(0.0)) * 0.25 + (tap(vec2(-1.0, -1.0)) + tap(vec2(1.0, -1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, 1.0))) * 0.1875;
      gl_FragColor = vec4(c, 1.0);
    }`, { tIn: { value: null }, uPx: { value: new THREE.Vector2() }, uFirst: { value: 0 } });

  private upMat = pass(/* glsl */ `
    uniform sampler2D tIn; uniform vec2 uPx;
    void main() {
      vec3 c = texture2D(tIn, vUv).rgb * 0.25;
      c += (texture2D(tIn, vUv + vec2(uPx.x, 0.0)).rgb + texture2D(tIn, vUv - vec2(uPx.x, 0.0)).rgb + texture2D(tIn, vUv + vec2(0.0, uPx.y)).rgb + texture2D(tIn, vUv - vec2(0.0, uPx.y)).rgb) * 0.125;
      c += (texture2D(tIn, vUv + uPx).rgb + texture2D(tIn, vUv - uPx).rgb + texture2D(tIn, vUv + vec2(uPx.x, -uPx.y)).rgb + texture2D(tIn, vUv + vec2(-uPx.x, uPx.y)).rgb) * 0.0625;
      gl_FragColor = vec4(c, 1.0);
    }`, { tIn: { value: null }, uPx: { value: new THREE.Vector2() } }, { blending: THREE.AdditiveBlending, transparent: true });

  /** Sky you can see toward the sun, smeared away from it: where a trunk stands in the way, a darker streak. */
  private raysMat = pass(/* glsl */ `
    uniform sampler2D tDepth; uniform vec2 uSun;
    float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
    void main() {
      vec2 d = (uSun - vUv) * 0.85 / 22.0, uv = vUv + d * ign(gl_FragCoord.xy);
      float s = 0.0, w = 1.0;
      for (int i = 0; i < 22; i++) {
        if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) {
          vec2 o = (uv - uSun) * vec2(1.6, 1.0);
          s += step(0.99999, texture2D(tDepth, uv).r) * w * exp(-dot(o, o) * 5.0);
        }
        w *= 0.955; uv += d;
      }
      gl_FragColor = vec4(vec3(s / 14.0), 1.0);
    }`, { tDepth: this.depthU.tDepth, uSun: { value: new THREE.Vector2() } });

  private outMat = pass(/* glsl */ `
    uniform sampler2D tScene, tAo, tBloom, tRays;
    uniform float uFull, uShafts, uNight, uExposure, uBloom; uniform vec3 uGlow;
    float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
    void main() {
      vec3 c = texture2D(tScene, vUv).rgb;
      if (uFull > 0.5) {
        vec4 ao = texture2D(tAo, vUv);
        // Corners lose the light of the sky, so what is left there is a little warmer.
        c *= mix(vec3(0.2, 0.17, 0.15), vec3(1.0), ao.x) * mix(0.5, 1.0, ao.y);
        c += texture2D(tBloom, vUv).rgb * 0.11 * uBloom;
        c += uGlow * texture2D(tRays, vUv).r * uShafts;
      }
      c *= uExposure;
      gl_FragColor = vec4(c, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      c = gl_FragColor.rgb;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      // Grade: shadows lean cool, lights warm. In the dark, eyes lose colour (but a fire keeps its own).
      c += (vec3(0.012, 0.004, -0.012) * smoothstep(0.35, 0.9, l) + vec3(-0.006, 0.0, 0.012) * (1.0 - smoothstep(0.0, 0.35, l))) * (1.0 - uNight);
      float warm = smoothstep(0.02, 0.2, c.r - c.b);
      c = mix(c, vec3(l) * vec3(0.8, 0.95, 1.25), uNight * 0.45 * (1.0 - warm));
      vec2 q = vUv - 0.5;
      c *= 1.0 - dot(q, q) * 0.42;
      c += (ign(gl_FragCoord.xy) - 0.5) / 255.0;
      gl_FragColor = vec4(c, 1.0);
    }`, {
    tScene: { value: null }, tAo: { value: null }, tBloom: { value: null }, tRays: { value: null },
    uFull: { value: 1 }, uShafts: { value: 0 }, uNight: { value: 0 }, uExposure: { value: 1 }, uBloom: { value: 1 }, uGlow: air.uGlow,
  }, { toneMapped: true });

  constructor(private renderer: THREE.WebGLRenderer) {
    renderer.info.autoReset = false; // one frame is many draws now; count them together
    // Three small floats in 32 bits: the same range as half floats for half the memory traffic, and nothing here needs alpha.
    const small = { format: THREE.RGBFormat, type: THREE.UnsignedInt101111Type } as const, hdr = { ...small, depthBuffer: false };
    this.scene = new THREE.WebGLRenderTarget(1, 1, { ...small, samples: 4, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) });
    // Half floats: the blur tells near from far by the depth kept beside the shading, and bytes would step it every 27 cm.
    this.ao = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.aoB = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.rays = new THREE.WebGLRenderTarget(1, 1, hdr);
    for (let i = 0; i < BLOOM_LEVELS; i++) this.bloom.push(new THREE.WebGLRenderTarget(1, 1, hdr));
    this.depthU.tDepth.value = this.scene.depthTexture;
  }

  /** Follow the renderer's size. Cheap when nothing changed. */
  private fit(): void {
    const s = this.renderer.getDrawingBufferSize(new THREE.Vector2()).multiplyScalar(this.scale).round();
    if (s.equals(this.size)) return;
    this.size.copy(s);
    // On a dense screen two samples a pixel already hide the steps.
    this.scene.samples = this.renderer.getPixelRatio() >= 1.5 ? 2 : 4;
    const set = (t: THREE.WebGLRenderTarget, k: number) => t.setSize(Math.max(1, Math.round(s.x / k)), Math.max(1, Math.round(s.y / k)));
    set(this.scene, 1); set(this.ao, 2); set(this.aoB, 2); set(this.rays, 4);
    this.bloom.forEach((b, i) => set(b, 2 ** (i + 1)));
  }

  private times: number[] = [];
  private calm = 0;
  private patience = 10;
  /** A cut in sharpness on trial: the median frame before it. If the next measure is not clearly faster, it is taken back. */
  private before = 0;
  /** Set once a cut did not help (a frame cap, or the slowness is not in the pixels): no more cuts this visit. */
  stuck = false;
  private lastCut = 0;

  /**
   * Keep it smooth: told how long each frame really took, it gives up a little sharpness when frames keep coming late,
   * and tries for it back after a while without trouble (waiting longer each time that turns out to be too soon).
   */
  pace(ms: number): void {
    if (ms > 120) { this.times.length = 0; return; } // a hidden tab, a load: says nothing about drawing
    this.times.push(ms);
    // Far behind (a new land coming into view at the end of the pass): half a second is long enough to be sure, and it gives up more at once.
    const far = this.times.length === 15 && this.times.filter((t) => t > 28).length >= 11;
    if (this.times.length < 45 && !far) return;
    const mid = this.times.sort((a, b) => a - b)[this.times.length >> 1];
    this.times.length = 0;
    if (this.before) {
      const before = this.before;
      this.before = 0;
      // Not at least 10% faster: the pixels were not the trouble (at a 30 fps cap nothing is). Put them back, and stop cutting.
      if (mid > before * 0.9) { this.scale = Math.min(1, Math.round((this.scale + this.lastCut) * 100) / 100); this.stuck = true; this.calm = 0; return; }
    }
    if (mid > 18.5 && this.scale > 0.6 && !this.stuck) {
      this.before = mid;
      this.lastCut = Math.min(far ? 0.2 : 0.1, this.scale - 0.6);
      this.scale = Math.max(0.6, this.scale - (far ? 0.2 : 0.1));
      if (this.calm < 4) this.patience = Math.min(120, this.patience * 2);
      this.calm = 0;
    } else if (mid <= 18.5 && this.scale < 1 && ++this.calm > this.patience) {
      this.scale = Math.min(1, this.scale + 0.1);
      this.calm = 0;
    }
  }

  private run(mat: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null): void {
    this.quad.material = mat;
    this.renderer.setRenderTarget(to);
    this.quad.render(this.renderer);
  }

  /** Build the shaders as they will be used: three.js makes different ones for a picture than for the screen. */
  compile(scene: THREE.Scene, camera: THREE.Camera): void {
    this.fit();
    this.renderer.setRenderTarget(this.scene);
    this.renderer.compile(scene, camera);
    this.renderer.setRenderTarget(null);
  }

  /** compile(), but the card links the shaders in the background: resolves once they can be drawn with without waiting. */
  compileAsync(scene: THREE.Object3D, camera: THREE.Camera, lights: THREE.Scene | null = null): Promise<unknown> {
    this.fit();
    this.renderer.setRenderTarget(this.scene);
    const done = this.renderer.compileAsync(scene, camera, lights);
    this.renderer.setRenderTarget(null);
    return done;
  }

  /** compile(), for `things` as they will be drawn under the lights of `lights`, a scene of lights only (Game.prepare). */
  compileFor(things: THREE.Object3D, camera: THREE.Camera, lights: THREE.Scene): void {
    this.renderer.setRenderTarget(this.scene);
    this.renderer.compile(things, camera, lights);
    this.renderer.setRenderTarget(null);
  }

  /**
   * Draw `thing` once into one pixel of the picture, under the lights of `lights` (Game.prepare), so that its buffers,
   * textures and the graphics card's own pipelines for it are made now, not in the first frame it is seen.
   * The pixel is drawn over by the next frame. Its matrices are taken as they are: no update, as `thing` is not a child of `lights`.
   */
  drawFor(thing: THREE.Object3D, camera: THREE.Camera, lights: THREE.Scene): void {
    const r = this.renderer, t = this.scene, auto = lights.matrixWorldAutoUpdate;
    t.scissor.set(0, 0, 1, 1); t.scissorTest = true;
    lights.matrixWorldAutoUpdate = false;
    lights.children.push(thing);
    try {
      r.setRenderTarget(t);
      r.render(lights, camera);
    } finally {
      lights.children.pop();
      lights.matrixWorldAutoUpdate = auto;
      t.scissorTest = false;
      r.setRenderTarget(null);
    }
  }

  dispose(): void {
    for (const t of [this.scene, this.ao, this.aoB, this.rays, ...this.bloom]) t.dispose();
    for (const m of [this.aoMat, this.blurMat, this.downMat, this.upMat, this.raysMat, this.outMat]) m.dispose();
    this.quad.dispose();
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    const r = this.renderer;
    this.fit();
    r.setRenderTarget(this.scene);
    r.clear();
    r.render(scene, camera);
    const auto = r.autoClear;
    r.autoClear = false;
    const o = this.outMat.uniforms;
    if (this.full) {
      this.depthU.uInv.value.copy(camera.projectionMatrixInverse);
      this.depthU.uNF.value.set(camera.near, camera.far);
      this.sunV.copy(air.uSunDir.value).transformDirection(camera.matrixWorldInverse);
      const a = this.aoMat.uniforms;
      a.uProj.value = camera.projectionMatrix;
      a.uPx.value.set(1 / this.size.x, 1 / this.size.y);
      a.uContact.value = this.look.contact;
      this.run(this.aoMat, this.ao);
      const b = this.blurMat.uniforms;
      b.tIn.value = this.ao.texture; b.uDir.value.set(1 / this.ao.width, 0);
      this.run(this.blurMat, this.aoB);
      b.tIn.value = this.aoB.texture; b.uDir.value.set(0, 1 / this.ao.height);
      this.run(this.blurMat, this.ao);

      const d = this.downMat.uniforms, u = this.upMat.uniforms;
      let src = this.scene;
      this.bloom.forEach((t, i) => {
        d.tIn.value = src.texture; d.uFirst.value = i ? 0 : 1; d.uPx.value.set(1 / src.width, 1 / src.height);
        this.run(this.downMat, t);
        src = t;
      });
      for (let i = BLOOM_LEVELS - 1; i > 0; i--) {
        u.tIn.value = this.bloom[i].texture; u.uPx.value.set(1 / this.bloom[i].width, 1 / this.bloom[i].height);
        this.run(this.upMat, this.bloom[i - 1]);
      }

      // Shafts only when the sun is ahead and near the frame.
      const p = this.sunP.set(this.sunV.x, this.sunV.y, this.sunV.z, 0).applyMatrix4(camera.projectionMatrix);
      let k = 0;
      if (p.w > 0.05) {
        const x = p.x / p.w, y = p.y / p.w;
        k = Math.max(0, 1 - Math.max(0, Math.max(Math.abs(x), Math.abs(y)) - 1) * 1.2) * Math.min(1, (p.w - 0.05) * 4) * this.look.shafts;
        this.raysMat.uniforms.uSun.value.set(x * 0.5 + 0.5, y * 0.5 + 0.5);
      }
      if (k > 0.01) this.run(this.raysMat, this.rays);
      o.uShafts.value = k > 0.01 ? k : 0;
      o.tAo.value = this.ao.texture; o.tBloom.value = this.bloom[0].texture; o.tRays.value = this.rays.texture;
    }
    o.tScene.value = this.scene.texture;
    o.uFull.value = this.full ? 1 : 0;
    o.uNight.value = this.look.night;
    o.uExposure.value = this.look.exposure;
    o.uBloom.value = this.look.bloom;
    this.run(this.outMat, null);
    r.autoClear = auto;
  }
}
