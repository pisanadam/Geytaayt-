// Oynanabilir üç karakter (özgün) ve dolap: hangi parça hangi adla satılır.
export const CAST = {
  kadir: { t: 'Kadir', s: 'Eski dolmuş şoförü', c: '#6db7ff', act: 'kadir', voice: { p: 118, f: 1 }, ab: 'Usta direksiyon', abs: 'Arabada zaman ağırlaşır, lastikler daha iyi tutar', skill: { surus: 0.35, nefes: 0.15 },
    look: { rig: 'M', parts: ['t_mont', 'b_kot', 'h_0', 's_short01'], face: 0, beard: 0.3, stache: 0.3, skin: '#d9a77f', hair: '#1c1410', top: '#4c4a3f', bottom: '#3d4c68', shoe: '#dcdcd8', acc: '#33353c', height: 1.78 } },
  sule: { t: 'Şule', s: 'Bilgisayarcı, eski atıcılık şampiyonu', c: '#ffb0e0', act: 'sule', voice: { p: 205, f: 1.16 }, ab: 'Tam isabet', abs: 'Zaman ağırlaşır, mermiler hiç sapmaz', skill: { nisan: 0.45, ucus: 0.2 },
    look: { rig: 'W', parts: ['t_wtisort', 'b_kot', 'h_1', 's_ponytail01'], face: 5, beard: 0, stache: 0, skin: '#dcae86', hair: '#2a1f18', top: '#8c2a32', bottom: '#2a3148', shoe: '#d0d0cc', acc: '#33456a', height: 1.7 } },
  rifat: { t: 'Rıfat Abi', s: 'Emekli demirci ustası', c: '#ffd07a', act: 'rifat', voice: { p: 98, f: 0.98 }, ab: 'Damarı tuttu', abs: 'Az yara alır, çok sert vurur', skill: { guc: 0.5 },
    look: { rig: 'M', parts: ['t_kazak', 'b_kumas', 'h_1', 's_alt', 'x_kasket'], face: 3, beard: 0.12, stache: 1, skin: '#c99470', hair: '#8a8a8a', top: '#56604e', bottom: '#3a3a3e', shoe: '#2a2622', acc: '#4a4038', height: 1.8, wide: 1.1 } },
};
// satılan giysiler: [parça, ad, fiyat]
export const WEAR = {
  M: { t: [['t_tisort', 'Tişört', 180], ['t_uzun', 'Uzun kollu', 240], ['t_cizgili', 'Çizgili gömlek', 290], ['t_polo', 'Polo yaka', 320], ['t_kazak', 'Kazak', 380], ['t_tulum', 'Usta tulumu', 420], ['t_kot', 'Kot ceket', 650], ['t_mont', 'Kışlık mont', 900], ['t_takim', 'Takım elbise', 2400]], b: [['b_kot', 'Kot pantolon', 260], ['b_kumas', 'Kumaş pantolon', 340]], k: [['', 'Başı açık', 0], ['x_kasket', 'Kasket', 220]], h: [['s_short01', 'Dalgalı', 120], ['s_short02', 'Klasik', 120], ['s_short04', 'Yandan kısa', 140], ['s_alt', 'Üç numara', 90]] },
  W: { t: [['t_wtisort', 'Tişört', 180], ['t_gomlek', 'Gömlek', 320], ['t_kazak', 'Kazak', 380], ['t_pardosu', 'Pardösü', 950]], b: [['b_kot', 'Kot pantolon', 260], ['b_etek', 'Uzun etek', 300]], k: [['', 'Başı açık', 0], ['x_ortu', 'Başörtüsü', 180]], h: [['s_ponytail01', 'At kuyruğu', 140], ['s_long01', 'Uzun açık', 160], ['s_braid01', 'Örgü', 160]] },
};
export const DYE = [['#26262a', 'Siyah'], ['#e6e0d4', 'Krem'], ['#d8d4ca', 'Beyaz'], ['#7d8187', 'Gri'], ['#33456a', 'Lacivert'], ['#5a7ea8', 'Mavi'], ['#8c2a32', 'Bordo'], ['#a8482f', 'Kiremit'], ['#b8944a', 'Hardal'], ['#55663f', 'Haki'], ['#2f6b5a', 'Yeşil'], ['#8a7a5e', 'Bej'], ['#5a4632', 'Kahve'], ['#6a4a6a', 'Mor']];
export const HAIRC = [['#15110e', 'Siyah'], ['#2a1f18', 'Koyu kahve'], ['#4a3526', 'Kahve'], ['#6b4a2e', 'Kumral'], ['#a8814f', 'Sarı'], ['#7a2f1a', 'Kızıl'], ['#8a8a8a', 'Kır'], ['#c9c7c3', 'Beyaz']];
const isHair = (p) => p.startsWith('s_') || p === 'x_ortu';
// parça değiştirir; birbirine uymayan parçaları da düzeltir
export function wear(look, slot, piece) {
  const W = look.rig === 'W', L = { ...look, parts: [...look.parts] }, rep = (f, p) => { L.parts = L.parts.filter((q) => !f(q)); if (p) L.parts.push(p); }, full = (p) => p === 't_tulum' || p === 't_pardosu';
  if (slot === 't') { rep((q) => q.startsWith('t_'), piece); if (full(piece)) rep((q) => q.startsWith('b_'), 'b_yok'); else if (L.parts.includes('b_yok')) rep((q) => q === 'b_yok', 'b_kot'); if (piece === 't_takim') { rep((q) => q.startsWith('b_'), 'b_kumas'); L.bottom = L.top; } }
  else if (slot === 'b') { rep((q) => q.startsWith('b_'), piece); if (L.parts.some(full)) rep((q) => q.startsWith('t_'), W ? 't_wtisort' : 't_tisort'); }
  else if (slot === 'k') {
    if (W) { if (piece) { if (!L.parts.includes('x_ortu')) L.hairKeep = L.parts.find((q) => q.startsWith('s_')); rep((q) => isHair(q) || q.startsWith('h_'), 'h_2'); L.parts.push('x_ortu'); } else if (L.parts.includes('x_ortu')) { rep((q) => isHair(q) || q.startsWith('h_'), 'h_1'); L.parts.push(L.hairKeep || 's_ponytail01'); } }
    else if (piece) { if (!L.parts.includes('x_kasket')) L.hairKeep = L.parts.find((q) => q.startsWith('s_')); rep((q) => isHair(q) || q === 'x_kasket', 's_alt'); L.parts.push('x_kasket'); } else { rep((q) => q === 'x_kasket'); rep(isHair, L.hairKeep || 's_alt'); }
  } else if (slot === 'g') { const on = L.parts.includes('x_gozluk'); rep((q) => q === 'x_gozluk', on ? '' : 'x_gozluk'); }
  else if (slot === 'h') { L.hairKeep = piece; if (L.parts.includes(W ? 'x_ortu' : 'x_kasket')) return L; rep(isHair, piece); }
  return L;
}
// kayıttan gelen görünüş bozuksa asıl görünüşe dön
export function safeLook(id, l) { const d = CAST[id].look, W = WEAR[d.rig]; if (!l || !Array.isArray(l.parts)) return { ...d }; const ok = new Set(['h_0', 'h_1', 'h_2', 'b_yok', 'x_gozluk', 's_alt', ...['t', 'b', 'k', 'h'].flatMap((k) => W[k].map((q) => q[0]))]), p = l.parts.filter((q) => ok.has(q)), hex = (k) => (/^#[0-9a-f]{6}$/i.test(l[k]) ? l[k] : d[k]), has = (c) => p.some((q) => q.startsWith(c)); if (!has('t_') || !has('b_') || !has('h_')) return { ...d }; return { ...d, parts: p, beard: +l.beard || 0, stache: +l.stache || 0, hair: hex('hair'), top: hex('top'), bottom: hex('bottom'), shoe: hex('shoe'), acc: hex('acc'), hairKeep: ok.has(l.hairKeep) ? l.hairKeep : undefined }; }
