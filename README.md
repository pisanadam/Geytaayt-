# GEÇİÖREN

Gerçek **Keçiören** haritası üzerinde geçen, özgün bir 3D açık dünya oyunu. Tarayıcıda çalışır (Three.js).

- **Gerçek harita:** 7.500+ bina, tüm caddeler/sokaklar, parklar → OpenStreetMap verisi
- **Gerçek yükseklik:** SRTM yükseklik verisi, yokuşlar yerli yerinde (851–1059 m arası). Arabalar yokuşta yavaşlar, inişte hızlanır.
- **Yer işaretleri:** FTZ AVM, Vega AVM, camiler (kubbe + minare), okullar, hastaneler
- **Parodi mağazalar:** BİM → **BİN**, A101 → **A102**, Şok → **ŞAK**, Migros → Migroz, Starbucks → Yıldızbaks …
- Trafik, yayalar, arabaya binme, görevler, mini harita, sokak adı + rakım göstergesi, dokunmatik kontroller

## Oynamak
```
cd game && python3 -m http.server 8000
# tarayıcıda http://localhost:8000
```
**WASD** yürü/sür · **Fare** bak · **Shift** koş · **Boşluk** zıpla/el freni · **F** arabaya bin/in · **H** korna · **M** harita · **C** kamera

## Haritayı yeniden üretmek
`tools/build_data.py` OSM karolarını (api.openstreetmap.org `map?bbox=`) ve Terrarium yükseklik karolarını (`elevation-tiles-prod`, zoom 13) okuyup `game/data.json` üretir.

Harita verisi © OpenStreetMap katkıcıları (ODbL). Yükseklik: AWS Terrain Tiles / SRTM. Three.js MIT lisanslıdır.
Mağaza adları parodidir; gerçek markalarla bağlantısı yoktur.
