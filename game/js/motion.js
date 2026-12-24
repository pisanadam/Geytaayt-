// Hareketler: yürüyüş/koşu, insanda ölçülmüş adım çevrimine (topuk vuruşu, ayak yuvarlanması, parmak itişi, salınım; leğen
// ve omuz karşıt dönüşü, kol salınımı) göre üretilir. Basan ayak yere göre hiç kaymaz: bacak açıları ayağın yerinden çözülür.
import * as THREE from 'three';

const PI = Math.PI, TAU = PI * 2, D2R = PI / 180, sin = Math.sin, cos = Math.cos;
export const cl = (x, a, b) => Math.max(a, Math.min(b, x)), mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => { const t = cl((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion(), m1 = new THREE.Matrix4(), qh = new THREE.Quaternion(), qi = new THREE.Quaternion();

// ---------------------------------------------------------------- uzuv çözücüler (hedefler karakter uzayında: x sağ, y yukarı, -z ön)
/** Ayak bileğini (x,y,z) noktasına koyar. pitch: burun yukarı +, toe: parmak bükülmesi, yaw: ayak ucu dışa + */
export function leg(b, R, s, x, y, z, pitch = 0, toe = 0, yaw = 0, knee = 0) {
  const k = s === 'L' ? -1 : 1, H = b.hips, th = b['th' + s], sh = b['sh' + s], ft = b['ft' + s], ya = -yaw * k;
  qh.copy(H.quaternion); qi.copy(qh).invert(); v1.set(x, y, z).sub(H.position).applyQuaternion(qi).sub(R.L['th' + s]);
  const l1 = R.l1, l2 = R.l2, d = cl(v1.length(), 0.12, l1 + l2 - 0.0008); v1.normalize();
  const a = Math.acos(cl((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)), kn = PI - Math.acos(cl((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1));
  v2.set(sin(ya * 0.7 - knee * k) * -1, 0, -cos(ya * 0.7 - knee * k)).applyQuaternion(qi); v2.addScaledVector(v1, -v2.dot(v1)).normalize(); // diz yönü
  v3.copy(v1).negate(); v4.copy(v2).negate(); m1.makeBasis(v2.crossVectors(v3, v4), v3, v4); th.quaternion.setFromRotationMatrix(m1).multiply(q1.setFromAxisAngle(X, a)); sh.quaternion.setFromAxisAngle(X, -kn);
  q2.copy(qh).multiply(th.quaternion).multiply(sh.quaternion).invert(); q3.setFromAxisAngle(Y, ya).multiply(q1.setFromAxisAngle(X, pitch)); ft.quaternion.copy(q2).multiply(q3); b['to' + s].quaternion.setFromAxisAngle(X, toe);
}
/** Yere basan ayak: topuk ya da parmak kökü çevresinde döner. (x,z): düz basarkenki bilek yeri */
export function plant(b, R, s, x, z, pitch = 0, yaw = 0, gy = 0, knee = 0) {
  const f = R.foot, pv = pitch > 0 ? f.heel : f.ball, c = cos(pitch), n = sin(pitch), y = f.h * c + pv * n, dz = f.h * n - pv * c; // bilek − dönme noktası (0,-h,pv) çevresinde
  const k = s === 'L' ? -1 : 1, ya = -yaw * k, zz = pv + dz; leg(b, R, s, x + sin(ya) * zz, gy + y, z + cos(ya) * zz, pitch, pitch < 0 ? Math.min(-pitch, 0.85) : 0, yaw, knee);
}
const cq = new THREE.Quaternion(), cp = new THREE.Vector3();
function chestFrame(b) { cp.copy(b.chest.position); b.spine.updateMatrix(); cp.applyMatrix4(b.spine.matrix); b.hips.updateMatrix(); cp.applyMatrix4(b.hips.matrix); cq.copy(b.hips.quaternion).multiply(b.spine.quaternion).multiply(b.chest.quaternion); }
/** El bileğini (x,y,z) noktasına uzatır (1,78 m boya göre ölçü; gövdeyle birlikte döner: body 1, dünyada sabit: 0). pole: dirsek yönü */
export function arm(b, R, s, x, y, z, px = 0.35, py = -1, pz = 0.35, body = 1, wx = 0, wy = 0, wz = 0) {
  const k = s === 'L' ? -1 : 1, r = R.k, C = b['cl' + s], up = b['up' + s], lo = b['lo' + s], L = R.L; chestFrame(b);
  // hedef → göğüs uzayı
  if (body) { v1.set(x, y, z).multiplyScalar(r); v1.y -= L.hips.y + L.spine.y + L.chest.y; v1.z -= L.hips.z + L.spine.z + L.chest.z; } else v1.set(x, y, z).multiplyScalar(r).sub(cp).applyQuaternion(q1.copy(cq).invert());
  // omuz, uzağa ve yukarı uzanınca kürek kemiğiyle birlikte gelir
  const sy = L['cl' + s].y + L['up' + s].y, hi = ss(sy - 0.05, sy + 0.4, v1.y), fw = ss(0.12, 0.6, -v1.z); C.rotation.set(0, -k * 0.22 * fw * -1, k * 0.38 * hi);
  q1.copy(C.quaternion).invert(); v1.sub(L['cl' + s]).applyQuaternion(q1).sub(L['up' + s]);
  const l1 = R.a1, l2 = R.a2, d = cl(v1.length(), 0.1, l1 + l2 - 0.002); v1.normalize(); const a = Math.acos(cl((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)), el = PI - Math.acos(cl((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1));
  v2.set(px * k, py, pz); v2.addScaledVector(v1, -v2.dot(v1)).normalize(); // dirsek bu yöne çıkar; bükülme onun tersine
  v3.copy(v1).negate(); m1.makeBasis(v4.crossVectors(v3, v2), v3, v2); up.quaternion.setFromRotationMatrix(m1).multiply(q1.setFromAxisAngle(X, -a)); lo.quaternion.setFromAxisAngle(X, el); b['ha' + s].rotation.set(wx, wy * k, wz * k);
}
export const fist = (b, s, k) => { b['fi' + s].rotation.x = 0; b['fi' + s].rotation.z = (s === 'L' ? -1 : 1) * -1.2 * k; };

// ---------------------------------------------------------------- yürüyüş
export const STYLE = { sway: 1, arms: 1, width: 0.085, out: 0.12, stoop: 0, bounce: 1, lean: 0, drag: 0, elbow: 0 };
export const STYLES = { M: STYLE, W: { ...STYLE, sway: 1.45, arms: 0.95, width: 0.055, out: 0.07 }, E: { ...STYLE, sway: 0.8, arms: 0.6, width: 0.11, out: 0.2, stoop: 0.15, bounce: 0.7, drag: 0.6 }, G: { ...STYLE, sway: 1.2, arms: 0.5, width: 0.1, out: 0.16, stoop: 0.12, bounce: 0.7, drag: 0.6 }, K: { ...STYLE, sway: 0.9, arms: 1.25, bounce: 1.3 } };
// hız → adım: yürüyüş 0,4–2,4 m/s, koşu 2,4–7,5 m/s (bacak boyuna göre ölçeklenir)
export function stride(R, v, run) { const k = R.stand / 1.01, q = v / Math.sqrt(k); return k * (run ? 1.02 * Math.pow(Math.max(q, 1.5), 0.70) * 1.02 : 1.40 * Math.pow(Math.max(q, 0.12) / 1.32, 0.56)); }
// salınımdaki bilek: [evre 0..1, z (öne −, HS ve TO arasında oran), yükseklik]
const _o = { x: 0, y: 0, z: 0, pitch: 0, toe: 0 };
// Ayak çevriminin ölçüleri [yürüyüş, koşu]; kalça, diz ve bilek açıları yayımlanmış insan ölçümlerine tools/fit_gait.mjs ile oturtuldu.
export const GP = {
  D: [0.6205, 0.3955], dD: [-0.035, -0.045], roll: [0.2215, 0.1739], sk: [1.0184, 0.9026], hs: [21.6002, 14], to: [66.3095, 65.5859],
  tf: [0.09, 0.0474], th: [0.569, 0.358], pw: [2.8, 1.5764], zo: [-0.2267, 0.5661], zi: [0.0062, 0.008], ri: [0.3394, -0.453],
  la: [-0.0433, -0.0361], kick: [0.0265, 0.0896], kd: [0, 0.0522], ku: [0.45, 0.5611], kp: [1.0058, 1], late: [-0.0393, 0.1811],
  pm: [-5.55, -76.0652], um: [0.7, 0.3081], pc: [-0.0219, -0.0499], pd: [-0.004, -0.0072], pa: [0.016, 0.028], pp: [0.335, 0.8188],
  hz: [0.0165, 0.0109],
};
const Q0 = [1.35, 3.6], g_ = {};
function params(q, r) { for (const k in GP) g_[k] = mix(GP[k][0], GP[k][1], r); const dq = mix(cl(q - Q0[0], -1, 1.1), cl(q - Q0[1], -1.6, 3.4), r); g_.D = cl(g_.D + g_.dD * dq, 0.24, 0.68); g_.pc += g_.pd * dq; g_.kick += g_.kd * dq; return g_; }
/** Bir ayağın çevrimi. t: 0 = topuk vuruşu. S: bir çevrimde alınan yol (m) */
function foot(R, t, v, S, r, o, st, g) {
  const f = R.foot, k = R.stand / 1.01, q = v / Math.sqrt(k); g ??= params(q, r); const D = g.D, zHS = -((D * S - g.roll * k) / 2) * g.sk, w = mix(cl(q / 1.35, 0.3, 1.2), 1, r);
  const hs = g.hs * w * (1 - 0.55 * st.drag) * D2R, to = -g.to * mix(w, 1, 0.5) * (1 - 0.3 * st.drag) * D2R, tf = g.tf, th = g.th * D;
  const at = (z, p) => { const pv = p > 0 ? f.heel : f.ball, c = cos(p), n = sin(p); o.y = f.h * c + pv * n; o.z = z + pv + f.h * n - pv * c; o.pitch = p; }; // basış: topuk ya da parmak kökü çevresinde döner
  if (t < D) { const p = t < tf ? hs * (1 - t / tf) * (1 - t / tf) : t < th ? 0 : to * Math.pow((t - th) / (D - th), g.pw); at(zHS + S * t, p); o.toe = p < 0 ? -p * 0.92 : 0; return D; }
  // salınım: çıkış ve varış konumu ile hızı basışla birleşir
  const u = (t - D) / (1 - D), Ts = (1 - D) * S; at(zHS + S * D, to); const z0 = o.z, y0 = o.y; at(zHS, hs); const z1 = o.z, y1 = o.y, u2 = u * u, u3 = u2 * u, h = (a, ma, b1, mb) => (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * ma + (-2 * u3 + 3 * u2) * b1 + (u3 - u2) * mb;
  o.z = h(z0, Ts * g.zo, z1, Ts * g.zi); o.y = h(y0, g.ri * k * w, y1, -g.la * k * w) + g.kick * (1 - 0.5 * st.drag) * w * k * Math.pow(sin(PI * Math.pow(u, g.ku)), g.kp) + g.late * w * k * Math.pow(sin(PI * u), 2);
  const pm = g.pm * D2R, um = g.um; o.pitch = u < um ? mix(to, pm, ss(0, um, u)) : mix(pm, hs, ss(um, 1, u)); o.toe = -to * 0.92 * (1 - ss(0, 0.22, u)); return D;
}
/** Yürüme/koşma duruşu. ph: 0..1 (0 = sol topuk vuruşu), v: m/s, r: 0 yürüyüş … 1 koşu, w: 0 duruş … 1 tam hareket */
export function gait(b, R, ph, v, r, st = STYLE, w = 1, ground = null) {
  const k = R.stand / 1.01, q = v / Math.sqrt(k), S = r <= 0 ? stride(R, v, 0) : r >= 1 ? stride(R, v, 1) : mix(stride(R, v, 0), stride(R, v, 1), r), W = cl(q / 1.3, 0, 1.6), rr = cl((q - 2.5) / 4.5, 0, 1), C1 = cos(TAU * ph);
  // leğen: destek ortasında en yüksek (yürüyüş), uçuşta en yüksek (koşu)
  const g = params(q, r), py = g.pc * mix(cl(W, 0.35, 1.25), 1, r) + g.pa * mix(cl(W, 0.35, 1.25), 1, r) * cos(2 * TAU * (ph - g.pp)), H = b.hips;
  H.position.set(-0.021 * sin(TAU * (ph - 0.05)) * mix(1, 0.35, r) * st.sway, R.stand - 0.002 + py * k * st.bounce * w - 0.012 * st.drag - (st.stoop ? 0.02 : 0) + (ground ? ground.d : 0), R.L.hips.z + g.hz);
  const yaw = -(mix(5.5 * W, 8 + 4 * rr, r)) * D2R * cos(TAU * (ph - 0.02)) * mix(1, st.sway, 0.6) * w, list = -(mix(4.2, 3, r)) * D2R * sin(TAU * (ph + 0.03)) * st.sway * w, lean = mix(0.045 * W, 0.12 + 0.13 * rr, r) * w + st.lean;
  H.rotation.set(-lean * 0.42 - 0.02 * w * cos(2 * TAU * (ph - 0.1)), yaw, list, 'YXZ');
  // gövde leğenin tersine döner; omuzlar yatay, baş ileri bakar kalır
  const cy = mix(5 * W, 11 + 3 * rr, r) * D2R * C1 * w * st.arms; b.spine.rotation.set(-lean * 0.3 - st.stoop * 0.55, (cy - yaw) * 0.45, -list * 0.62, 'YXZ'); b.chest.rotation.set(-lean * 0.28 - st.stoop * 0.5, (cy - yaw) * 0.55, -list * 0.42, 'YXZ');
  const bob = 0.022 * w * cos(2 * TAU * (ph - 0.05)); b.neck.rotation.set((lean * 0.45 + st.stoop * 0.42) + bob, -cy * 0.5, -list * 0.1, 'YXZ'); b.head.rotation.set((lean * 0.45 + st.stoop * 0.42) - bob * 0.4, -cy * 0.5, 0, 'YXZ');
  for (const s of ['L', 'R']) {
    const t = s === 'L' ? ph : ph + 0.5, tt = t - Math.floor(t), sg = s === 'L' ? -1 : 1; foot(R, tt, v, S, r, _o, st, g); const x = sg * mix(st.width, 0.045, r) * k + (tt > 0.6 ? sg * 0.012 * sin((tt - 0.6) / 0.4 * PI) : 0), yo = st.out * mix(1, 0.4, r); let gy = 0, gp = 0;
    if (w < 1) { const f = R.foot; _o.y = mix(f.h, _o.y, w); _o.z = mix(R.L.hips.z + 0.01, _o.z, w); _o.pitch *= w; _o.toe *= w; }
    if (ground) { const e = ground.at(s, x, _o.z); gy = e.y; gp = e.p; } // ayağın bastığı yerin yüksekliği ve eğimi
    leg(b, R, s, mix(sg * 0.1 * k, x, w), _o.y + gy, _o.z, _o.pitch + gp, _o.toe, yo, mix(0.05, 0, r));
    // kol: karşı bacakla birlikte öne; dirsek önde daha çok bükülür
    const c = -cos(TAU * (tt - 0.03)), cL = -cos(TAU * (tt - 0.07)), A = mix(cl(17 * W, 5, 30), 30 + 20 * rr, r) * D2R * st.arms * w, el = mix((10 + 5 * W + 15 * W * (0.5 + 0.5 * cL)) * w + 11 * (1 - w), 88 + 10 * rr + 14 * cL, r) * D2R + st.elbow, off = mix(-6, -9, r) * D2R * w;
    b['cl' + s].rotation.set(0, sg * c * 0.07 * mix(1, 1.6, r) * w, sg * mix(0, 0.05, r)); b['up' + s].rotation.set(A * c + off + st.stoop * 0.6 + lean * 0.4, sg * mix(0.1, 0.42, r) + sg * 0.12 * r * c, sg * (mix(0.105, 0.2, r) + 0.02 * W), 'YXZ'); b['lo' + s].rotation.set(el, sg * mix(0.15, 0.35, r) * w, 0, 'YXZ'); b['ha' + s].rotation.set(0.08 - 0.1 * cL * w, 0, sg * 0.06); b['fi' + s].rotation.set(0, 0, -sg * mix(0.12, 0.75, r));
  }
  return S;
}

// ---------------------------------------------------------------- ayakta duruş
/** o: { sh: ağırlık (−1 sol, +1 sağ), tw: gövde dönüşü, lean, w: ayak arası, fz: bir ayak önde, y: çökme, out } */
export function stand(b, R, o = {}) {
  const k = R.stand / 1.01, sh = o.sh || 0, wd = (o.w ?? 0.105) * k, H = b.hips, tw = o.tw || 0, fz = (o.fz || 0) * k, st = o.stoop || 0, lean = o.lean || 0;
  H.position.set(sh * 0.036 * k + (o.x || 0), R.stand - 0.003 * k - Math.abs(sh) * 0.004 - (o.y || 0) * k - (st ? 0.015 : 0), R.L.hips.z + (o.z || 0)); H.rotation.set(-lean * 0.4, tw * 0.35, sh * 0.062, 'YXZ');
  b.spine.rotation.set(-lean * 0.3 - st * 0.55, tw * 0.3, -sh * 0.055, 'YXZ'); b.chest.rotation.set(-lean * 0.3 - st * 0.5 - (o.br || 0) * 0.018, tw * 0.35, -sh * 0.03, 'YXZ'); b.neck.rotation.set(lean * 0.4 + st * 0.42, -tw * 0.4, sh * 0.012, 'YXZ'); b.head.rotation.set(lean * 0.4 + st * 0.42 + (o.br || 0) * 0.006, -tw * 0.4, sh * 0.012, 'YXZ');
  const gy = o.gy, out = o.out ?? 0.2; for (const s of ['L', 'R']) { const g = s === 'L' ? -1 : 1, f = s === 'L' ? fz : -fz, free = Math.max(0, -sh * g); plant(b, R, s, g * (wd + free * 0.02), R.L.hips.z + 0.008 - f - free * 0.035, o.heel?.[s] || 0, out + free * 0.12, gy ? gy[s].y : 0, 0.06 + free * 0.1); }
  const br = (o.br || 0) * 0.01; for (const s of ['L', 'R']) { const g = s === 'L' ? -1 : 1; b['cl' + s].rotation.set(0, 0, g * br); b['up' + s].rotation.set(0.02 + st * 0.6 + lean * 0.5, g * 0.05, g * (0.1 + 0.01 * (o.br || 0)), 'YXZ'); b['lo' + s].rotation.set(0.17, g * 0.06, 0, 'YXZ'); b['ha' + s].rotation.set(0.1, 0, g * 0.05); b['fi' + s].rotation.set(0, 0, -g * 0.12); }
}
export const look = (b, yaw, pitch = 0, roll = 0) => { b.neck.rotation.y += yaw * 0.45; b.head.rotation.y += yaw * 0.55; b.neck.rotation.x += pitch * 0.4; b.head.rotation.x += pitch * 0.6; b.head.rotation.z += roll * 0.7; b.neck.rotation.z += roll * 0.3; b.chest.rotation.y += yaw * 0.12; };
/** Oturma: h = oturulan yerin yüksekliği */
export function sit(b, R, o = {}) {
  const k = R.stand / 1.01, h = (o.h ?? 0.45), H = b.hips, sp = o.sp ?? 0.13, lean = o.lean || 0; H.position.set((o.x || 0), h + 0.105 * k, 0.05 * k); H.rotation.set(0.10 - lean * 0.35, 0, 0, 'YXZ'); b.spine.rotation.set(-0.10 - lean * 0.35, (o.tw || 0) * 0.5, 0, 'YXZ'); b.chest.rotation.set(-0.05 - lean * 0.3 - (o.br || 0) * 0.018, (o.tw || 0) * 0.5, 0, 'YXZ'); b.neck.rotation.set(0.02 + lean * 0.5, 0, 0, 'YXZ'); b.head.rotation.set(0.03 + lean * 0.4, 0, 0, 'YXZ');
  const f = Math.min(R.l1 * 0.97, 0.5 * k); for (const s of ['L', 'R']) { const g = s === 'L' ? -1 : 1, d = s === 'L' ? (o.fl || 0) : (o.fr || 0); plant(b, R, s, g * sp * k, 0.05 * k - f - d, Math.min(0, -(R.foot.h + R.l2 - h - 0.13 * k) * 0), 0.16, 0, 0.12); b['cl' + s].rotation.set(0, 0, 0); b['fi' + s].rotation.set(0, 0, -g * 0.15); }
}
export const zero = (b, R) => { for (const n in b) { b[n].position.copy(R.L[n]); b[n].rotation.set(0, 0, 0, 'XYZ'); } };
/** motosiklet sürüşü; s: gidon dönüşü */
export function rideBike(b, R, s = 0, up = 0) {
  zero(b, R); const k = R.stand / 1.01; sit(b, R, { h: 0.74 + up, lean: 0.42, sp: 0.16 }); b.hips.position.z += 0.17; for (const q of ['L', 'R']) { const g = q === 'L' ? -1 : 1; leg(b, R, q, g * 0.2 * k, 0.33 + up, 0.12, 0.1, 0, 0.25, 0.5); arm(b, R, q, g * 0.31, 1.03 + up, -0.44 - g * s * 0.14, 0.8, -0.5, 0.2, 0); fist(b, q, 0.9); } look(b, -s * 0.4, 0.22);
}
export { _o as footOut, foot as footAt, D2R, TAU };
