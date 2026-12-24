// Efektler: duman, ateş, kıvılcım, mermi izi, patlama, mermi deliği, yağmur ve kar.
// Bütün parçacıklar tek çizim çağrısıdır; duman (örten) ile ateş (parlayan) aynı tamponda, önceden çarpılmış saydamlıkla karışır.
import * as THREE from 'three';

const rnd = (a, b) => a + Math.random() * (b - a), TAU = Math.PI * 2;
const VS = `attribute vec4 iPos; attribute vec4 iCol; attribute vec4 iDir; attribute float iAdd; varying vec2 vU; varying vec4 vC; varying float vA; varying float vS; uniform float uFog;
void main(){ vU = uv; vC = iCol; vA = iAdd; vec4 m = viewMatrix * vec4(iPos.xyz, 1.); float L = dot(iDir.xyz, iDir.xyz); vS = L > 0. ? 1. : 0.;
if (L > 0.) { vec3 d = (viewMatrix * vec4(iDir.xyz, 0.)).xyz; vec3 s = cross(d, m.xyz); s /= max(length(s), 1e-4); m.xyz += d * position.y + s * position.x * iPos.w; }
else { float c = cos(iDir.w), n = sin(iDir.w); m.xy += vec2(position.x * c - position.y * n, position.x * n + position.y * c) * iPos.w; }
float z = -m.z; vC.a *= smoothstep(.15, 1.1, z) * exp(-uFog * uFog * z * z); gl_Position = projectionMatrix * m; }`;
const FS = `uniform sampler2D tex; uniform float uLit; varying vec2 vU; varying vec4 vC; varying float vA; varying float vS;
void main(){ float r = length(vU - .5) * 2.; float a = vS > .5 ? (1. - abs(vU.x - .5) * 2.) * smoothstep(0., .5, vU.y) : vA > .9 ? pow(max(0., 1. - r), 1.6) : vA > .5 ? smoothstep(0., .55, texture2D(tex, vU).a * (1.15 - r * .75)) : texture2D(tex, vU).a; a *= vC.a; if (a < .004) discard;
vec3 col = vC.rgb * (vA > .5 ? 1. : uLit); if (vA > .5 && vA < .9) col *= mix(vec3(.55, .2, .1), vec3(1.25, 1.35, 1.6), clamp(a * 1.5 - r * .6, 0., 1.)); // alev: kenarı kızıl, ortası sarı
gl_FragColor = vec4(col, a);
#include <tonemapping_fragment>
#include <colorspace_fragment>
gl_FragColor = vec4(gl_FragColor.rgb * a, a * (vA > .5 ? 2. - vA * 2. : 1.)); }`;
function puffTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  for (let i = 0; i < 26; i++) { const a = Math.random() * TAU, d = Math.random() * 15, x = 32 + Math.cos(a) * d, y = 32 + Math.sin(a) * d, r = rnd(8, 17), q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, 'rgba(255,255,255,.3)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); }
  return new THREE.CanvasTexture(c);
}
export class FX {
  constructor(world, scene, Q) {
    this.w = world; this.scene = scene; this.max = Q.lq ? 260 : 620; this.k = Q.lq ? 0.55 : 1; this.p = []; this.n = 0;
    const q = new THREE.PlaneGeometry(1, 1), g = this.g = new THREE.InstancedBufferGeometry(); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
    const A = (n, s) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(this.max * s), s); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a.array; }; this.aP = A('iPos', 4); this.aC = A('iCol', 4); this.aD = A('iDir', 4); this.aA = A('iAdd', 1); g.instanceCount = 0;
    this.u = { tex: { value: puffTex() }, uLit: { value: 1 }, uFog: { value: 0 } };
    this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide }));
    this.m.frustumCulled = false; this.m.renderOrder = 5; scene.add(this.m);
    // mermi delikleri: halka tampon
    this.nh = Q.lq ? 24 : 64; this.hi = 0; this.holes = new THREE.InstancedMesh(new THREE.CircleGeometry(0.045, 7), new THREE.MeshBasicMaterial({ color: '#15120f', polygonOffset: true, polygonOffsetFactor: -3 }), this.nh); this.holes.count = 0; this.holes.frustumCulled = false; scene.add(this.holes);
    this.scorch = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 18).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#0c0a09', transparent: true, opacity: 0.55, depthWrite: false, map: this.u.tex.value, polygonOffset: true, polygonOffsetFactor: -4 }), 10); this.scorch.count = 0; this.si = 0; this.scorch.frustumCulled = false; scene.add(this.scorch);
    this.makeRain(Q);
  }
  /** o: x,y,z, vx,vy,vz, life, s0→s1 (boy), c:[r,g,b], a, add (1: parlar), g (yerçekimi), drag, len (çizgi: hız yönünde uzar) */
  emit(o) {
    if (this.p.length >= this.max) { if (!o.keep) return; this.p.shift(); }
    o.t = 0; o.vx ||= 0; o.vy ||= 0; o.vz ||= 0; o.rot = Math.random() * TAU; o.spin = rnd(-0.6, 0.6); o.a ??= 1; o.s1 ??= o.s0; o.add ||= 0; this.p.push(o);
  }
  smoke(x, y, z, k = 1, dark = 0.5, up = 1.4) { this.emit({ x: x + rnd(-0.2, 0.2) * k, y, z: z + rnd(-0.2, 0.2) * k, vx: rnd(-0.3, 0.3), vy: up * rnd(0.7, 1.2), vz: rnd(-0.3, 0.3), life: rnd(1.1, 2.1), s0: 0.4 * k, s1: 2 * k, c: [dark, dark, dark * 1.03], a: 0.42, drag: 0.4 }); }
  fire(x, y, z, k = 1) { const h = Math.random(); this.emit({ x: x + rnd(-0.35, 0.35) * k, y, z: z + rnd(-0.35, 0.35) * k, vx: rnd(-0.2, 0.2), vy: rnd(1.1, 2.3), vz: rnd(-0.2, 0.2), life: rnd(0.35, 0.7), s0: 1.05 * k, s1: 0.25 * k, c: [2.1, 0.62 + h * 0.3, 0.09], a: 0.9, add: 0.6 }); if (Math.random() < 0.4) this.smoke(x, y + 0.7 * k, z, k * 0.9, 0.09, 2.3); }
  sparks(x, y, z, n = 6, sp = 5, nx = 0, ny = 0.4, nz = 0) { n = Math.ceil(n * this.k); for (let i = 0; i < n; i++) this.emit({ x, y, z, vx: nx * sp * 0.6 + rnd(-1, 1) * sp * 0.6, vy: ny * sp * 0.6 + rnd(-0.2, 1) * sp * 0.6, vz: nz * sp * 0.6 + rnd(-1, 1) * sp * 0.6, life: rnd(0.15, 0.45), s0: 0.03, c: [3.2, 1.9, 0.7], a: 1, add: 1, g: 9, len: 0.035 }); }
  dust(x, y, z, n = 3, k = 0.5, c = [0.55, 0.5, 0.43]) { for (let i = 0; i < n; i++) this.emit({ x, y, z, vx: rnd(-0.8, 0.8), vy: rnd(0.2, 1), vz: rnd(-0.8, 0.8), life: rnd(0.4, 0.9), s0: 0.12 * k * 2, s1: 1.1 * k * 2, c, a: 0.34, drag: 2 }); }
  tracer(ax, ay, az, bx, by, bz, hot = 1) { const dx = bx - ax, dy = by - ay, dz = bz - az, l = Math.hypot(dx, dy, dz) || 1, L = Math.min(l, 7), sp = Math.min(260, l / 0.045); this.emit({ x: ax + dx / l * L / 2, y: ay + dy / l * L / 2, z: az + dz / l * L / 2, vx: dx / l * sp, vy: dy / l * sp, vz: dz / l * sp, life: Math.max(0.02, (l - L) / sp), s0: 0.035, c: [2.6 * hot, 1.9 * hot, 0.9 * hot], a: 0.8, add: 1, len: L / sp, keep: true }); }
  flash(x, y, z, k = 1) { this.emit({ x, y, z, life: 0.05, s0: 0.55 * k, s1: 0.3 * k, c: [4, 2.6, 1], a: 1, add: 1, keep: true }); }
  glass(x, y, z) { const n = Math.ceil(9 * this.k); for (let i = 0; i < n; i++) this.emit({ x: x + rnd(-0.4, 0.4), y, z: z + rnd(-0.4, 0.4), vx: rnd(-2, 2), vy: rnd(0, 2.4), vz: rnd(-2, 2), life: rnd(0.4, 0.8), s0: 0.05, c: [0.75, 0.88, 0.92], a: 0.9, g: 9.8, len: 0.025 }); }
  hole(x, y, z, nx, ny, nz) { const m = _m.makeBasis(..._basis(nx, ny, nz)); m.setPosition(x + nx * 0.02, y + ny * 0.02, z + nz * 0.02); this.holes.setMatrixAt(this.hi, m); this.hi = (this.hi + 1) % this.nh; this.holes.count = Math.max(this.holes.count, this.hi || this.nh); this.holes.instanceMatrix.needsUpdate = true; }
  explosion(x, y, z, R = 5) {
    const q = this.k; this.emit({ x, y: y + 1, z, life: 0.16, s0: R * 2.4, s1: R * 1.2, c: [3.4, 2, 0.8], a: 0.9, add: 1, keep: true });
    for (let i = 0; i < 20 * q; i++) { const a = Math.random() * TAU, u = Math.random(), sp = R * rnd(0.6, 1.5); this.emit({ x, y: y + 0.6, z, vx: Math.cos(a) * sp * (1 - u * 0.6), vy: sp * (0.3 + u), vz: Math.sin(a) * sp * (1 - u * 0.6), life: rnd(0.4, 0.95), s0: R * 0.5, s1: R * 0.85, c: [2.3, 0.6 + Math.random() * 0.35, 0.08], a: 0.95, add: 0.6, drag: 2.6, keep: true }); }
    for (let i = 0; i < 16 * q; i++) { const a = Math.random() * TAU; this.emit({ x: x + Math.cos(a) * R * 0.2, y: y + rnd(0.5, 2), z: z + Math.sin(a) * R * 0.2, vx: Math.cos(a) * rnd(0.4, 2.4), vy: rnd(1.6, 4), vz: Math.sin(a) * rnd(0.4, 2.4), life: rnd(1.6, 3.2), s0: R * 0.35, s1: R * 1.1, c: [0.09, 0.08, 0.08], a: 0.75, drag: 0.9, delay: 0.22, keep: true }); }
    this.sparks(x, y + 0.8, z, 26, R * 2.6); const g = this.w.ground(x, z, y + 1.5); if (y - g < 2.5) { _m.makeScale(R * 0.75, 1, R * 0.75); _m.setPosition(x, g + 0.07, z); this.scorch.setMatrixAt(this.si, _m); this.si = (this.si + 1) % 10; this.scorch.count = Math.max(this.scorch.count, this.si || 10); this.scorch.instanceMatrix.needsUpdate = true; }
  }
  update(dt, env, fog) {
    this.u.uLit.value = 0.22 + (env?.day ?? 1) * 0.95; this.u.uFog.value = fog || 0; const P = this.p; let n = 0;
    for (let i = P.length - 1; i >= 0; i--) { const o = P[i]; if (o.delay > 0) { o.delay -= dt; continue; } o.t += dt; if (o.t >= o.life) { P[i] = P[P.length - 1]; P.pop(); continue; } o.vy -= (o.g || 0) * dt; if (o.drag) { const k = Math.exp(-o.drag * dt); o.vx *= k; o.vy *= k; o.vz *= k; } o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt; o.rot += o.spin * dt; }
    for (const o of P) { if (o.delay > 0 || n >= this.max) continue; const u = o.t / o.life, f = o.add ? 1 - u * u : Math.min(1, u * 6) * (1 - u), i = n * 4; this.aP[i] = o.x; this.aP[i + 1] = o.y; this.aP[i + 2] = o.z; this.aP[i + 3] = o.s0 + (o.s1 - o.s0) * Math.sqrt(u); this.aC[i] = o.c[0]; this.aC[i + 1] = o.c[1]; this.aC[i + 2] = o.c[2]; this.aC[i + 3] = o.a * f; const L = o.len || 0; this.aD[i] = o.vx * L; this.aD[i + 1] = o.vy * L; this.aD[i + 2] = o.vz * L; this.aD[i + 3] = o.rot; this.aA[n] = o.add; n++; }
    this.g.instanceCount = n; this.m.visible = n > 0; if (n) for (const k of ['iPos', 'iCol', 'iDir', 'iAdd']) { const a = this.g.attributes[k]; a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
  }
  // ---------------------------------------------------------------- yağış
  // damlalar kameranın çevresindeki bir kutuda, tamamı ekran kartında hareket eder
  makeRain(Q) {
    const N = Q.lq ? 900 : 2600, box = [34, 22, 34], p = new Float32Array(N * 6), e = new Float32Array(N * 2); for (let i = 0; i < N; i++) { const x = Math.random(), y = Math.random(), z = Math.random(); p.set([x, y, z, x, y, z], i * 6); e[i * 2 + 1] = 1; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('e', new THREE.BufferAttribute(e, 1));
    const U = this.rU = { uT: { value: 0 }, uC: { value: new THREE.Vector3() }, uB: { value: new THREE.Vector3(...box) }, uV: { value: new THREE.Vector3(1.6, -13, 0.7) }, uA: { value: 0 }, uCol: { value: new THREE.Color() } };
    const wrap = 'vec3 q = mod(position * uB + uV * uT - uC, uB) - uB * .5;';
    this.rain = new THREE.LineSegments(g, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, vertexShader: `attribute float e; uniform vec3 uC, uB, uV; uniform float uT; varying float vA; void main(){ ${wrap} vA = 1. - smoothstep(9., 16., length(q.xz)); q += uC - uV * e * .028; gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.); }`, fragmentShader: 'uniform float uA; uniform vec3 uCol; varying float vA; void main(){ gl_FragColor = vec4(uCol, uA * vA); }' }));
    const sg = new THREE.BufferGeometry(), M = Q.lq ? 1100 : 3600, sp = new Float32Array(M * 3); for (let i = 0; i < M * 3; i++) sp[i] = Math.random(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); const S = this.sU = { uT: { value: 0 }, uC: U.uC, uB: { value: new THREE.Vector3(30, 18, 30) }, uV: { value: new THREE.Vector3(0.7, -1.5, 0.4) }, uA: { value: 0 }, uCol: { value: new THREE.Color() }, uH: { value: 800 } };
    this.snow = new THREE.Points(sg, new THREE.ShaderMaterial({ uniforms: S, transparent: true, depthWrite: false, vertexShader: `uniform vec3 uC, uB, uV; uniform float uT, uH; varying float vA; void main(){ ${wrap} q.x += sin(uT * .9 + position.y * 40.) * .35; q.z += cos(uT * .8 + position.x * 40.) * .35; vA = 1. - smoothstep(9., 15., length(q.xz)); vec4 m = viewMatrix * vec4(q + uC, 1.); gl_Position = projectionMatrix * m; gl_PointSize = clamp(uH * .028 / -m.z, 1.5, 14.); }`, fragmentShader: 'uniform float uA; uniform vec3 uCol; varying float vA; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(uCol, uA * vA * smoothstep(1., .3, r)); }' }));
    for (const m of [this.rain, this.snow]) { m.frustumCulled = false; m.renderOrder = 6; m.visible = false; this.scene.add(m); }
  }
  weather(dt, cam, rain, snow, env, under) {
    const U = this.rU, S = this.sU, l = 0.12 + (env?.day ?? 1) * 0.62; U.uT.value = (U.uT.value + dt) % 1000; S.uT.value = (S.uT.value + dt) % 1000; U.uC.value.copy(cam.position); U.uA.value = rain * 0.36; U.uCol.value.setRGB(l * 0.9, l * 0.95, l); S.uA.value = Math.min(1, snow * 1.3) * 0.9; S.uCol.value.setRGB(l * 1.25, l * 1.27, l * 1.3); S.uH.value = innerHeight * Math.min(devicePixelRatio, 1.5); this.rain.visible = !under && rain > 0.02; this.snow.visible = !under && snow > 0.02;
    if (rain > 0.2 && !under) for (let i = 0; i < 3 * this.k; i++) { const a = Math.random() * TAU, d = rnd(1, 11), x = cam.position.x + Math.cos(a) * d, z = cam.position.z + Math.sin(a) * d; if (this.w.insideBuilding(x, z)) continue; const y = this.w.ground(x, z, cam.position.y); this.emit({ x, y: y + 0.03, z, vy: 0.6, life: 0.16, s0: 0.05, s1: 0.16, c: [l, l, l * 1.05], a: 0.3 * rain }); }
  }
}
const _m = new THREE.Matrix4(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
function _basis(x, y, z) { _c.set(x, y, z).normalize(); _a.set(Math.abs(y) > 0.9 ? 1 : 0, Math.abs(y) > 0.9 ? 0 : 1, 0).cross(_c).normalize(); _b.crossVectors(_c, _a); return [_a, _b, _c]; }
