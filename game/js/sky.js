// Gökyüzü: fiziksel atmosfer, güneş/ay, bulutlar, yıldızlar, ortam (IBL) haritası, sis, gün döngüsü.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';

const _duskSky = new THREE.Color('#f0d6d2'), _nightSky = new THREE.Color('#5d74aa'), _nightGround = new THREE.Color('#2e2c30');
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class SkySystem {
  constructor(renderer, scene, Q) {
    this.r = renderer; this.scene = scene; this.Q = Q;
    this.sky = new Sky(); this.sky.scale.setScalar(30000); this.sky.frustumCulled = false;
    const u = this.sky.material.uniforms;
    u.turbidity.value = 5.5; u.rayleigh.value = 1.4; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.86;
    u.cloudCoverage.value = 0; // Sky'ın kendi bulutları kapalı: bulutları ayrı katman çiziyor (iki kez hesaplanmasın)
    scene.add(this.sky);
    // IBL için ayrı sahne
    this.envScene = new THREE.Scene();
    this.envSky = new Sky(); this.envSky.scale.setScalar(1000);
    for (const k of Object.keys(u)) this.envSky.material.uniforms[k] = u[k];
    this.envScene.add(this.envSky);
    this.envGround = new THREE.Mesh(new THREE.CircleGeometry(900, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#6d6458' }));
    this.envGround.position.y = -20; this.envScene.add(this.envGround);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envRT = null;

    this.sun = new THREE.DirectionalLight('#fff4e0', 3);
    this.sun.castShadow = Q.shadows;
    if (Q.shadows) {
      this.sun.shadow.mapSize.set(Q.shadowMap, Q.shadowMap);
      // ışık odaktan 500 m uzakta; odaktan 2*s ötesindeki alıcılar zaten görünür gölge alanının dışında
      const s = Q.shadowRange; Object.assign(this.sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 600 + s * 2 });
      this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.5;
    }
    scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight('#bcd4ff', '#5a5040', 0.3); scene.add(this.hemi);
    scene.fog = new THREE.FogExp2('#c4ccd4', Q.fog);
    this.sunDir = new THREE.Vector3();
    this.lastEnv = -1e9; this.lastEnvDir = new THREE.Vector3();
    this.night = 0;
    // ışık dengesi: gökyüzü (ortam) ışığı fazla olursa her yer mavileşir, güneş ve gölgeler kaybolur
    this.K = { env: 0.13, hemi: 1.1, sun: 3.9, exp: 1, dusk: 1 };
    this.makeStars(); this.makeClouds(); this.makeNightDome();
  }

  // Gece gökyüzü: fiziksel gökyüzü gece simsiyah kalıyor. Üstüne eklenen (additive) koyu lacivert kubbe ve
  // ufukta şehir ışıklarının turuncumsu parıltısı geceyi okunur kılar.
  makeNightDome() {
    this.domeU = { uNight: { value: 0 }, uDusk: { value: 0 } };
    const m = new THREE.ShaderMaterial({
      uniforms: this.domeU, side: THREE.BackSide, depthWrite: false, fog: false, transparent: true, blending: THREE.AdditiveBlending, // derinlik uzak düzlemde: yalnız gökyüzü piksellerine düşer
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position = p.xyww; }',
      fragmentShader: `uniform float uNight, uDusk; varying vec3 vD;
        void main(){
          float y = max(vD.y, 0.);
          vec3 zen = vec3(.012, .02, .055), hor = vec3(.085, .07, .085), glow = vec3(.11, .06, .03);
          vec3 c = mix(hor, zen, pow(y, .45)) + glow * exp(-y * 14.);
          // alacakaranlık: fiziksel gökyüzü güneşin tersinde koyu yeşile dönüyor; morumsu mavi ile dengele
          vec3 d = mix(vec3(.34, .22, .24), vec3(.07, .09, .22), pow(y, .4));
          gl_FragColor = vec4(c * uNight + d * uDusk, 1.);
        }`,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), m);
    this.dome.scale.setScalar(20000); this.dome.frustumCulled = false; this.dome.renderOrder = -2; this.dome.visible = false;
    this.scene.add(this.dome);
    // aynı parıltı ortam (yansıma) haritasına da girsin: yoksa gece araç boyaları simsiyah görünür
    this.envDome = new THREE.Mesh(this.dome.geometry, m); this.envDome.scale.setScalar(900); this.envDome.frustumCulled = false; this.envDome.visible = false;
    this.envScene.add(this.envDome);
  }

  makeStars() {
    const n = 2500, p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u); p[i * 3] = r * Math.cos(a) * 20000; p[i * 3 + 1] = Math.abs(u) * 20000; p[i * 3 + 2] = r * Math.sin(a) * 20000; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.stars = new THREE.Points(g, new THREE.PointsMaterial({ color: '#ffffff', size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    this.stars.frustumCulled = false; this.scene.add(this.stars);
  }
  makeClouds() {
    this.cloudU = { time: { value: 0 }, sunCol: { value: new THREE.Color() }, ambCol: { value: new THREE.Color() }, cover: { value: 0.5 }, sunDir: { value: new THREE.Vector3() } };
    const m = new THREE.ShaderMaterial({
      defines: { OCT: this.Q.shadows ? (this.Q.ao ? 6 : 5) : 4 },
      uniforms: this.cloudU, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
      fragmentShader: `uniform float time, cover; uniform vec3 sunCol, ambCol, sunDir; varying vec3 vW;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
        float fbm(vec2 p){ float s=0., a=.5; for(int i=0;i<OCT;i++){ s+=a*n(p); p*=2.03; a*=.5; } return s; }
        void main(){
          vec2 p = vW.xz / 2600. + vec2(time*.004, time*.0016);
          float d = fbm(p), d2 = fbm(p + sunDir.xz * .02);
          float a = smoothstep(1. - cover, 1. - cover + .35, d);
          float edge = length(vW.xz - cameraPosition.xz);
          a *= 1. - smoothstep(9000., 15000., edge);
          float lit = clamp(.55 + (d - d2) * 6., 0., 1.);
          vec3 c = mix(ambCol, sunCol, lit);
          gl_FragColor = vec4(c, a * .92);
        }`,
    });
    this.clouds = new THREE.Mesh(new THREE.PlaneGeometry(32000, 32000).rotateX(-Math.PI / 2), m);
    this.clouds.frustumCulled = false; this.clouds.renderOrder = -1; this.scene.add(this.clouds);
  }

  // dakika (0..1440)
  update(minutes, cam, focus, dt, weather) {
    const t = minutes / 60;
    // Ankara, aralık-haziran arası ortalama: doğuş ~6, batış ~19
    const dayT = (t - 6) / 13;
    const el = Math.sin(dayT * Math.PI) * 62 * Math.PI / 180; // ufkun altında da sürekli: akşam geceye ~40 dakikada döner
    const az = (100 + dayT * 160) * Math.PI / 180;
    this.sunDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
    const u = this.sky.material.uniforms;
    u.sunPosition.value.copy(this.sunDir);
    u.turbidity.value = 4.5 + weather * 6; u.rayleigh.value = 1.3 + (1 - Math.max(0, this.sunDir.y)) * 0.9;
    const day = sstep(-0.12, 0.18, this.sunDir.y);
    this.night = 1 - sstep(-0.18, 0.05, this.sunDir.y);
    // ışık
    const warm = 1 - sstep(0.05, 0.5, this.sunDir.y);
    // alacakaranlık (0..1): güneş ufka yaklaşırken en yüksek; doğrudan ışık çekilirken ortalık kararmasın
    const dusk = (1 - sstep(0.1, 0.45, this.sunDir.y)) * (1 - this.night) * this.K.dusk;
    if (this.sunDir.y > -0.05) {
      this.sun.position.copy(this.sunDir);
      this.sun.color.setRGB(1, 0.93 - warm * 0.35, 0.84 - warm * 0.55);
      this.sun.intensity = sstep(-0.05, 0.12, this.sunDir.y) * (this.K.sun - weather * 2.4);
    } else { // ay ışığı
      this.sun.position.set(-0.4, 0.8, 0.45).normalize();
      this.sun.color.set('#a9bde6'); this.sun.intensity = 0.8 * sstep(0.4, 1, this.night);
    }
    // gölgede kalan yerler ve gece için dolgu ışığı (önceden 0.12–0.47: gölgeler ve gece fazla karanlıktı)
    this.hemi.intensity = this.K.hemi * (1 - this.night) + this.night * 1.23 + dusk * 1.5;
    this.hemi.color.setRGB(0.86, 0.91, 1).lerp(_duskSky, dusk).lerp(_nightSky, this.night);
    this.hemi.groundColor.setRGB(0.5, 0.46, 0.4).lerp(_nightGround, this.night);
    // gölge kamerası odak etrafında, texel'e kilitli
    const sp = this.sun.position.clone().normalize();
    const S = this.Q.shadowRange || 100, texel = (S * 2) / (this.Q.shadowMap || 2048);
    const fx = Math.round(focus.x / texel) * texel, fz = Math.round(focus.z / texel) * texel;
    this.sun.target.position.set(fx, focus.y, fz);
    this.sun.position.set(fx + sp.x * 500, focus.y + sp.y * 500, fz + sp.z * 500);
    this.sun.target.updateMatrixWorld();
    // sis
    const fogDay = new THREE.Color().setHSL(0.58, 0.18 + 0.1 * (1 - weather), 0.78 - weather * 0.1);
    const fogSet = new THREE.Color('#e0b48e'), fogNight = new THREE.Color('#1f2232');
    const fc = fogDay.clone().lerp(fogSet, warm * day * 0.75).lerp(fogNight, this.night);
    this.scene.fog.color.copy(fc).convertSRGBToLinear();
    this.scene.fog.density = this.Q.fog * (1 + weather * 1.6) * (1 + this.night * 0.4);
    this.stars.material.opacity = this.night * (1 - weather) * 0.9;
    this.stars.visible = this.stars.material.opacity > 0.01; // gündüz çizilmesin
    this.stars.position.copy(cam.position);
    this.domeU.uNight.value = this.night * (1 - weather * 0.4); this.domeU.uDusk.value = dusk * (1 - weather * 0.5); this.dome.visible = this.envDome.visible = this.night > 0.01 || dusk > 0.01; this.dome.position.copy(cam.position);
    this.clouds.position.set(cam.position.x, cam.position.y + 1900, cam.position.z);
    this.cloudU.time.value += dt; this.cloudU.cover.value = 0.38 + weather * 0.55;
    this.cloudU.sunDir.value.copy(this.sunDir);
    this.cloudU.sunCol.value.setRGB(1.0, 0.95 - warm * 0.3, 0.9 - warm * 0.5).multiplyScalar(0.25 + day * 0.85).lerp(new THREE.Color(0.06, 0.07, 0.1), this.night);
    this.cloudU.ambCol.value.setRGB(0.55, 0.6, 0.68).multiplyScalar(0.2 + day * 0.6).lerp(new THREE.Color(0.02, 0.025, 0.04), this.night);
    // ortam haritası
    const now = performance.now();
    // PMREM her seferinde yeni hedef ayırır: seyrek güncelle
    if (now - this.lastEnv > 8000 && (this.lastEnvDir.angleTo(this.sunDir) > 0.03 || this.lastEnv < 0)) {
      this.lastEnv = now; this.lastEnvDir.copy(this.sunDir);
      this.envGround.material.color.setRGB(0.32, 0.29, 0.25).multiplyScalar(0.1 + day * 0.9);
      const rt = this.pmrem.fromScene(this.envScene, 0, 1, 2000);
      this.scene.environment = rt.texture;
      if (this.envRT) this.envRT.dispose(); this.envRT = rt;
      this.scene.environmentIntensity = (1 - this.night) * this.K.env * (0.35 + day * 0.65) + this.night * 1.3;
    }
    this.r.toneMappingExposure = this.K.exp * (1 - this.night) + this.night * 1.3 + dusk * 0.2;
    return { night: this.night, day, warm };
  }
}
