// Oyun içi arayüz: liste paneli (dükkân, menü, ayar), silah çarkı, cephane göstergesi, nişangâh, altyazı ve ilerleme çubuğu.
import { WEAPONS, ORDER, weaponIcon } from './weapons.js';

const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
export class UI {
  // G: ortak oyun nesnesi; hud: #hud, touch: #touch
  constructor(G, hud) {
    this.G = G; this.on = null; this.sel = 0;
    this.cross = el('div', '', '<i></i><i></i><i></i><i></i><b></b>'); this.cross.id = 'cross'; this.scope = el('div'); this.scope.id = 'scope'; this.hit = el('div', '', '<i></i><i></i>'); this.hit.id = 'hitm'; this.ammo = el('button'); this.ammo.id = 'ammo'; this.ammo.type = 'button'; this.subs = el('div'); this.subs.id = 'subs'; this.bar = el('div', '', '<span></span><i><b></b></i>'); this.bar.id = 'pbar'; this.radio = el('div'); this.radio.id = 'radio'; this.meters = el('div', '', '<i id="mSta"><b></b></i><i id="mAbl"><b></b></i>'); this.meters.id = 'meters';
    for (const e of [this.cross, this.scope, this.hit, this.subs, this.bar, this.radio, this.meters]) { e.hidden = true; hud.append(e); } hud.querySelector(matchMedia('(pointer: coarse)').matches ? '#info' : '#stats').append(this.ammo); // telefonda sağ üstte düğmeler var: silah kutusu görev panelinin altında
    this.meters.hidden = false;
    this.p = el('div'); this.p.id = 'panel'; this.p.hidden = true; this.p.setAttribute('role', 'dialog'); this.w = el('div'); this.w.id = 'wheel'; this.w.hidden = true; document.body.append(this.p, this.w);
    this.p.addEventListener('pointerdown', (e) => { if (e.target === this.p) this.close(); });
    this.ammo.addEventListener('click', (e) => { e.stopPropagation(); this.wheel(true); }); this.subQ = []; this.last = '';
  }
  // ---------------------------------------------------------------- liste paneli
  // spec: { title, sub, tabs: [[ad, fn]], tab, items: [{ t, s, p: sağdaki yazı, off, on, stay, head }], foot, onClose, wide, body: düğüm }
  open(spec) {
    if (this.w && !this.w.hidden) this.wheel(false); const was = !!this.on; this.on = spec; const p = this.p; p.hidden = false; p.classList.toggle('side', !!spec.side); const box = el('div', 'box' + (spec.wide ? ' wide' : '')), h = el('header', '', `<div><b>${spec.title}</b>${spec.sub ? `<small>${spec.sub}</small>` : ''}</div>`), x = el('button', 'px', '✕'); x.type = 'button'; x.setAttribute('aria-label', 'Kapat'); x.onclick = () => this.close(); h.append(x); box.append(h);
    if (spec.tabs) { const t = el('nav'); spec.tabs.forEach(([n, fn], i) => { const b = el('button', i === spec.tab ? 'on' : '', n); b.type = 'button'; b.onclick = () => fn(); t.append(b); }); box.append(t); }
    const L = el('div', 'list'); this.btns = []; for (const it of spec.items || []) { if (it.head) { L.append(el('h3', '', it.t)); continue; } const b = el('button', 'row' + (it.on ? '' : ' txt') + (it.sel ? ' cur' : ''), `<span>${it.i || ''}<span><b>${it.t}</b>${it.s ? `<small>${it.s}</small>` : ''}</span></span>${it.p ? `<em>${it.p}</em>` : ''}`); b.type = 'button'; if (it.c) { const s = el('i', 'sw'); s.style.background = it.c; b.firstChild.prepend(s); } b.disabled = !!it.off || !it.on; if (it.on) b.onclick = () => { it.on(); }; L.append(b); if (!b.disabled) this.btns.push(b); }
    if (spec.body) L.append(spec.body); box.append(L); if (spec.foot) box.append(el('footer', '', spec.foot)); const old = p.querySelector('.list'), sc = was && old && spec.key && spec.key === this.key ? old.scrollTop : 0; this.key = spec.key; p.replaceChildren(box); L.scrollTop = sc; if (!was) { this.sel = 0; this.G.pause(true); } this.mark(this.G.touch ? -1 : Math.min(this.sel, this.btns.length - 1), sc > 0);
  }
  mark(i, keep) { this.btns.forEach((b, k) => b.classList.toggle('foc', k === i)); if (i >= 0) { this.sel = i; if (!keep) this.btns[i]?.scrollIntoView({ block: 'nearest' }); } }
  // spec.back varsa ✕ ve Esc bir önceki ekrana döner
  close() { if (!this.on) return; const s = this.on; if (s.back) return s.back(); this.on = null; this.p.hidden = true; this.p.replaceChildren(); this.G.pause(false); s.onClose?.(); }
  // tuş panele gittiyse true
  keydown(e) {
    if (!this.on) return false; const n = this.btns.length, c = e.code; if (c === 'Escape' || c === 'Backspace') { this.close(); return true; } if (this.on.press && (c === 'Space' || c === 'Enter')) { e.preventDefault(); if (!e.repeat) this.on.press(); return true; }
    if (c === 'ArrowDown' || c === 'KeyS') this.mark(n ? (this.sel + 1) % n : -1); else if (c === 'ArrowUp' || c === 'KeyW') this.mark(n ? (this.sel - 1 + n) % n : -1); else if (c === 'Enter' || c === 'Space' || c === 'KeyF') { e.preventDefault(); this.btns[this.sel]?.click(); } else if ((c === 'ArrowRight' || c === 'ArrowLeft' || c === 'KeyA' || c === 'KeyD') && this.on.tabs) { const k = this.on.tabs.length, d = c === 'ArrowRight' || c === 'KeyD' ? 1 : -1; this.on.tabs[(this.on.tab + d + k) % k][1](); } return true;
  }
  // ---------------------------------------------------------------- silah çarkı (açıkken zaman yavaşlar)
  wheel(on, pick0) {
    const G = this.G, g = G.guns; if (on === !this.w.hidden) return; if (!on && pick0 && this.hov) g.equip(this.hov); this.hov = null; if (on && (this.on || !G.canWheel())) return; this.w.hidden = !on; G.slow('cark', on ? 0.12 : 0); if (!on) { G.relock(); return; } G.unlockPointer(); const box = el('div', 'ring'), L = ORDER.filter((k) => g.own[k]);
    ORDER.forEach((k, i) => { const a = i / ORDER.length * Math.PI * 2 - Math.PI / 2, o = g.own[k], W = WEAPONS[k], b = el('button', (o ? '' : 'no') + (k === g.id ? ' on' : ''), `${weaponIcon(k)}<span>${o && !W.melee ? o.mag + o.amm : ''}</span>`); b.type = 'button'; b.disabled = !o; b.style.left = 50 + Math.cos(a) * 38 + '%'; b.style.top = 50 + Math.sin(a) * 38 + '%'; b.setAttribute('aria-label', W.t); const pick = () => { mid.firstChild.textContent = W.t; if (o) this.hov = k; }; b.onmouseenter = pick; b.onclick = () => { g.equip(k); this.wheel(false); }; box.append(b); });
    const mid = el('div', 'mid', `<b>${g.W.t}</b>`), s = el('button', 'slow', 'AĞIR ÇEKİM'); s.type = 'button'; s.onclick = () => { this.wheel(false); G.ability(); }; mid.append(s); box.append(mid); this.w.replaceChildren(box); this.wl = L;
  }
  // ---------------------------------------------------------------- göstergeler
  hud() { const g = this.G.guns, W = g.W, o = g.own[g.id], k = `${g.id}|${o?.mag}|${o?.amm}|${g.rel > 0}`; if (k === this.last) return; this.last = k; this.ammo.innerHTML = `${weaponIcon(g.id)}${W.melee ? '' : `<span><b>${g.rel > 0 ? '…' : W.stack ? o.mag + o.amm : o.mag}</b>${W.stack ? '' : `<small>${o.amm}</small>`}</span>`}`; this.ammo.setAttribute('aria-label', 'Silah: ' + W.t); }
  frame(dt, G) {
    const g = G.guns, show = !this.on && this.w.hidden && !G.photo && (g.aiming || (G.player.vehicle && g.gun && g.W.one && G.free())), sc = show && g.W.scope && g.aim && !G.player.vehicle; if (this.cross.hidden === (show && !sc)) this.cross.hidden = !(show && !sc); if (this.scope.hidden === !!sc) this.scope.hidden = !sc;
    if (show) { this.ct = (this.ct || 0) - dt; if (this.ct <= 0) { this.ct = 0.1; const t = g.target(); this.cross.className = t === 2 ? 'foe' : t === 1 ? 'man' : ''; } const s = Math.round(7 + g.heat * 14 + (g.aim ? 0 : 5) + (g.W.pel ? 12 : 0)); if (s !== this.cs) { this.cs = s; this.cross.style.setProperty('--g', s + 'px'); } }
    if (this.hm > 0) { this.hm -= dt; if (this.hm <= 0) this.hit.hidden = true; } if (this.rt > 0) { this.rt -= dt; if (this.rt <= 0) this.radio.hidden = true; }
    if (this.subT > 0) { this.subT -= dt; if (this.subT <= 0) { const n = this.subQ.shift(); if (n) this.show(...n); else this.subs.hidden = true; } }
    const st = Math.round(G.player.sta * 50), ab = Math.round(G.abl() * 50); if (st !== this.st) { this.st = st; const m = this.meters.children[0]; m.firstChild.style.width = st * 2 + '%'; m.classList.toggle('full', st >= 50); } if (ab !== this.ab) { this.ab = ab; const m = this.meters.children[1]; m.firstChild.style.width = ab * 2 + '%'; m.classList.toggle('full', ab >= 50); }
  }
  hitmark(out, head) { this.hit.hidden = false; this.hit.className = (out ? 'out' : '') + (head ? ' head' : ''); this.hm = 0.16; }
  // altyazı: kuyruğa girer. who: konuşanın adı, v: ses ({ act, x, z }; kaydı varsa yazıyla birlikte çalar ve süreyi o belirler)
  say(who, text, v = null) { if (this.subT > 0) this.subQ.push([who, text, v]); else this.show(who, text, v); }
  show(who, text, v) { const len = (v && this.onVoice?.(text, v)) || 0, dur = len ? len + 0.45 : 1.4 + text.length * 0.055; this.now = v; if (v && 'say' in v) v.say = len ? len + 0.1 : dur; v?.on?.(len || dur - 0.2); this.subs.hidden = false; this.subs.replaceChildren(); if (who) { const b = el('b'); b.textContent = who + ': '; this.subs.append(b); } this.subs.append(text); this.subT = dur; }
  clearSubs() { if (this.now) this.onHush?.(this.now); this.now = null; this.subQ = []; this.subT = 0; this.subs.hidden = true; }
  get talking() { return this.subT > 0; }
  progress(t, k) { this.bar.hidden = t === null; if (t !== null) { this.bar.firstChild.textContent = t; this.bar.children[1].firstChild.style.width = Math.round(k * 100) + '%'; } }
  station(name, song) { this.radio.hidden = false; this.radio.innerHTML = `<b>${name}</b>${song ? `<small>${song}</small>` : ''}`; this.rt = 3; }
}
