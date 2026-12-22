// Görüntü sonrası: GTAO, bloom, renk düzenleme, ton eşleme, SMAA.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uSat: { value: 1.08 }, uContrast: { value: 1.06 }, uVig: { value: 0.32 }, uTint: { value: new THREE.Vector3(1.02, 1.0, 0.97) }, uSpeed: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime, uSat, uContrast, uVig, uSpeed; uniform vec3 uTint; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
    void main(){
      vec2 uv = vUv;
      // hız bulanıklığı (kenarlarda radyal)
      vec3 c = vec3(0.);
      if (uSpeed > 0.01) { vec2 d = (uv - .5) * uSpeed * .02; for (int i = 0; i < 6; i++) c += texture2D(tDiffuse, uv - d * float(i)).rgb; c /= 6.; }
      else c = texture2D(tDiffuse, uv).rgb;
      float l = dot(c, vec3(.2126,.7152,.0722));
      c = mix(vec3(l), c, uSat);
      c = .18 * pow(max(c, 0.) / .18, vec3(uContrast));
      c *= uTint;
      float v = length(uv - .5) * 1.25; c *= 1. - uVig * v * v;
      c *= 1. + (h(uv * 731. + uTime) - .5) * .025;
      gl_FragColor = vec4(c, 1.);
    }`,
};

export function makePost(renderer, scene, camera, Q) {
  if (!Q.post) return null;
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: Q.msaa ? 4 : 0 });
  const composer = new EffectComposer(renderer, rt);
  const rp = new RenderPass(scene, camera); composer.addPass(rp);
  let ao = null;
  if (Q.ao) {
    // AO yarım çözünürlükte (normal geçişi + AO + gürültü temizleme 4 kat daha az piksel); harmanlama tam çözünürlükte
    ao = new GTAOPass(scene, camera, Math.ceil(size.x / 2), Math.ceil(size.y / 2));
    const aoSize = ao.setSize.bind(ao); ao.setSize = (w, h) => aoSize(Math.ceil(w / 2), Math.ceil(h / 2));
    ao.output = GTAOPass.OUTPUT.Default;
    ao.updateGtaoMaterial({ radius: 1.6, distanceExponent: 1.4, thickness: 0.8, scale: 1.2, samples: 12, distanceFallOff: 1, screenSpaceRadius: false });
    ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 4, rings: 2, samples: 8 });
    ao.blendIntensity = 0.8; // kalınlık fazla olunca yolun hafif kıvrımlarında koyu şeritler çıkıyordu
    // kalabalık kemikleri kendi gölgelendiricisinde döner; normal geçişi onu ham duruşta çizerdi, o yüzden AO'da gizle
    const hide = ao._overrideVisibility.bind(ao); ao._overrideVisibility = () => { hide(); for (const m of scene.children) if (m.userData.crowd && m.visible) { m.visible = false; ao._visibilityCache.push(m); } };
    composer.addPass(ao);
  }
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.1, 0.35, 2.0);
  // güneş diski gibi çok parlak noktalar bütün ekranı beyaz pusa boğmasın
  const hp = bloom.materialHighPassFilter; hp.fragmentShader = hp.fragmentShader.replace('texture2D( tDiffuse, vUv )', 'min( texture2D( tDiffuse, vUv ), vec4( 5.0 ) )');
  composer.addPass(bloom);
  const grade = new ShaderPass(GradeShader);
  composer.addPass(grade);
  composer.addPass(new OutputPass());
  const smaa = Q.smaa ? new SMAAPass() : null;
  if (smaa) composer.addPass(smaa);
  return {
    composer, bloom, grade, ao, smaa, noBloom: false, noAO: false,
    // yer altı ayrı sahne: ortam gölgesi yalnız şehirde
    use(s) { rp.scene = s; if (ao) ao.enabled = s === scene && !this.noAO; },
    setSize(w, h) { composer.setSize(w, h); },
    render(dt, env) {
      grade.uniforms.uTime.value += dt;
      // gündüz parlama neredeyse görünmez: geçişi atla (açıkken bütün gökyüzü taşıp pus yapıyordu)
      bloom.enabled = !this.noBloom && env.night > 0.06;
      bloom.strength = 0.08 + env.night * 0.2;
      bloom.threshold = 2.2 - env.night * 1.2;
      grade.uniforms.uTint.value.set(1.02 + env.warm * 0.04, 1.0, 0.97 - env.warm * 0.04 + env.night * 0.06);
      composer.render(dt);
    },
  };
}
