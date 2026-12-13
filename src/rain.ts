import * as THREE from 'three';

/** Rain round the camera: streaks in a box that wraps as you move, so it never runs out and never has to follow you. */
export class Rain {
  private mesh: THREE.LineSegments;
  private u = { uT: { value: 0 }, uEye: { value: new THREE.Vector3() }, uA: { value: 0 }, uTint: { value: new THREE.Color() } };
  private static N = 2600;

  constructor(parent: THREE.Object3D) {
    const { N } = Rain, seed = new Float32Array(N * 2 * 4);
    for (let i = 0; i < N; i++) {
      const x = Math.random(), y = Math.random(), z = Math.random();
      for (let k = 0; k < 2; k++) seed.set([x, y, z, k], (i * 2 + k) * 4);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 2 * 3), 3));
    geo.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
    const mat = new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false,
      vertexShader: /* glsl */ `
        attribute vec4 seed; uniform float uT; uniform vec3 uEye; varying float vA;
        void main() {
          vec3 box = vec3(34.0, 20.0, 34.0);
          float v = 15.0 + fract(seed.x * 91.7) * 5.0;
          vec3 p = seed.xyz * box + vec3(uT * 1.6, -uT * v, 0.0);
          p = mod(p - uEye, box) - box * 0.5;             // where it is in the box you carry with you
          vA = smoothstep(17.0, 9.0, length(p.xz)) * smoothstep(0.6, 2.5, length(p)) * (1.0 - seed.w * 0.7);
          p += uEye + seed.w * vec3(-0.045, 0.5, 0.0);    // the tail
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uA; uniform vec3 uTint; varying float vA;
        void main() { gl_FragColor = vec4(uTint, vA * uA); }`,
    });
    this.mesh = new THREE.LineSegments(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    parent.add(this.mesh);
  }

  update(dt: number, amount: number, eye: THREE.Vector3, sky: THREE.Color): void {
    this.mesh.visible = amount > 0.02;
    if (!this.mesh.visible) return;
    this.u.uT.value += dt;
    this.u.uEye.value.copy(eye);
    this.u.uA.value = 0.42 * amount;
    this.u.uTint.value.copy(sky).multiplyScalar(1.15);
  }
}
