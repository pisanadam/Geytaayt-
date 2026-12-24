# GEÇİÖREN

**Keçiören ilçesinin tamamı** (Etlik'ten Bağlum'a, Kalaba'dan Ovacık'a ~14 × 27 km) gerçek harita ve yükseklik verisiyle kurulmuş, özgün bir 3D açık dünya oyunu. Tarayıcıda çalışır (Three.js, kurulum gerektirmez).

## Dünya
- **Tüm ilçe:** 25.500+ bina, 8.200+ cadde/sokak, parklar, dereler, 62 mahallenin sınırı ve adı → OpenStreetMap
- **Gerçek yükseklik:** SRTM, 15 m ızgara (839–1492 m). Yokuşlar yerli yerinde; arabalar yokuşta yavaşlar, inişte hızlanır
- **Akışlı yükleme:** 2 km'lik veri karoları, 250 m'lik görüntü parçaları, yakın/uzak ayrıntı seviyeleri (LOD)
- **Mahalleler:** Şenlik Mahallesi başta olmak üzere hepsi haritada çizili; sokaklarda "ŞENLİK MAH." gibi tabelalar, mahalleye girince ekranda adı, büyük haritada arama ve "Buraya git"
- **M4 metrosu:** Meteoroloji, Belediye, Mecidiye, Kuyubaşı, Dutluk, Şehitler; gerçek hat ve girişler
- **Yer işaretleri:** Şenlik / Dutluk metrosu ve FTZ AVM (açılışta seçilir), diğer AVM'ler, camiler (kubbe + minare + şerefe), okullar, hastaneler
- **Parodi mağazalar:** BİM → **BİN**, A101 → **A102**, Şok → **ŞAK**, Migros → Migroz, CarrefourSA → KarfurSA, Starbucks → Yıldızbaks, Domino's → Dominoz …
- Bina yükseklikleri OSM kat bilgisinden, yoksa bina türü/alanı/ana yola yakınlıktan tahmin edilir

## Grafik
- Fiziksel gökyüzü, gün/gece döngüsü (gündüz 2 sn = 1 oyun dakikası, gece 4 kat hızlı geçer; oyun 13:00'te başlar), okunur geceler: ay ışığı, şehir ışığı parıltılı gökyüzü, güneş/ay, yıldızlar, bulutlar, hava durumu
- Gökyüzünden ortam aydınlatması (IBL), yumuşak gölgeler, bloom, GTAO ortam kapatma (Yüksek/Ultra), SMAA, renk düzenleme, hız bulanıklığı
- Asfalt / Ankara kilit taşı / çim / bozkır toprağı dokuları, ıslak zemin, gerçek geometri şerit çizgileri ve yaya geçitleri
- Cephe atlası: pencereler (perde), balkon kapıları, dükkân vitrinleri, kepenkler, apartman girişleri; gece yanan pencereler
- Balkonlar (demir korkuluk, dolu, cam balkon), klimalar, kiremit kırma çatılar, çatıda güneş enerjili su ısıtıcıları, su depoları, çanak antenler
- Sokak lambaları (gece sodyum ışığı), ağaçlar, bordürler, köprüler
- Kaporta parlaklığı olan araçlar (sedan, hatchback, SUV, minibüs, otobüs, taksi)
- İnsanlar gerçek beden ölçülü MakeHuman ağlarıdır: 5 beden (erkek, kadın, dede, nine, çocuk), 8 yüz, saç, sakal, bıyık, gözlük, kasket, başörtüsü ve 15'ten çok kıyafet birleşip herkesi farklı yapar
- Kalite seçenekleri: Düşük / Orta / Yüksek / Ultra

## İnsanlar ve hayvanlar
- Kaldırımda yürüyenler, ayakta sohbet edenler, telefonla konuşanlar; kahvehane önünde çay içenler, simitçi, pazar tezgâhı, durakta/kuyrukta bekleyenler, bankta oturan yaşlılar, top oynayan çocuklar, kediler ve köpekler. Sahneler gerçek yerlere (kafe, dükkân, park, okul, metro girişi) göre kurulur ve saate göre değişir
- **Hareketler:** yürüyüş ve koşu, yayımlanmış insan adımı ölçümlerine (kalça, diz, bilek açıları) oturtuldu; topuk basar, ayak yuvarlanır, basan ayak kaymaz. Dururken ağırlık değiştirir, elini cebine koyar, kol kavuşturur; konuşurken el kol ve ağız oynar, göz kırparlar, yaklaşınca başlarını çevirip bakarlar
- **Karakterin** yürüyerek kalkar, basılı tutunca hafif koşuya geçer, Shift ile koşar; ayakları yokuşa göre basar, virajda yana yatar, zıplayınca dizlerini toplar, inince çöker
- **E** (telefonda KONUŞ) ile konuşulur: selam verir, yol tarif eder, en yakın metroyu söyler. Simitçiden ₺15'e simit alınır, 60 sn daha hızlı koşulur
- Korna ve tehlikeli sürüşten kaçarlar, üstlerine gelen arabanın önünden atlarlar
- Kızınca Türkçe söverler: çarpınca, korna çalınca, ezilme tehlikesi atlatınca, arabası çalınınca. Üstelersen cesur olanlar kavgaya girer, ötekiler kaçar; çarptığın arabanın sürücüsü inip üstüne yürür. Çocuklar küfretmez, zarar görmez. Başlangıç ekranındaki **Sokak ağzı** ayarı küfürleri kapatır

## Hikâye ve karakterler
- **Üç oynanabilir kişi:** Kadir (direksiyonda zamanı ağırlaştırır), Şule (nişanda ağır çekim, mermisi dağılmaz), Rıfat Abi (kısa süre daha dayanıklı ve sert). **K** ile geçilir; her birinin evi, kılığı ve yeteneği (**B**) ayrıdır
- **9 görevlik özgün hikâye:** kovalamaca, takip, çatı, depo baskını, keskin nişancı koruması, büyük kaçış; ara sahneler, altyazı, iki sonlu final. Haritada **K** işaretiyle başlar

## Silahlar ve araçlar
- Sopa, tabanca, hafif makineli, pompalı, tüfek, dürbünlü, el bombası, molotof, roket; omuz üstü nişan, silah çarkı, siper gibi eğilme. Kan yoktur; vurulan yere düşer, çocuklar hedef alınamaz
- Araçlar ezilir, camı çatlar, lastiği patlar, duman çıkarıp yanar. Motosiklet, spor araba, ambulans, kamyonet, helikopter ve paraşüt vardır
- 12 rampa, 40 mavi boncuk, birinci şahıs ve sinematik kamera, ağır çekim atlayış

## Para ve şehir hayatı
- **Dükkânlar:** haritadaki gerçek yerlerin kapısından **E** ile girilir: market, eczane, banka, giyim, kuaför, av bayisi, galeri, tamirhane (boya, motor, zırh, neon), sinema, spor salonu, kahve (zar, bilek güreşi)
- Dükkân ve banka soyulabilir; ev, garaj ve gelir getiren iş yeri satın alınır
- **Yan işler (J):** taksi, ambulans, polis devriyesi, minibüs ve motosikletle kurye. Yolda kapkaç, silahlı soygun, akü bitmesi gibi olaylar çıkar
- **Telefon (P):** rehber (taksi, usta, avukat), kamera ve özçekim, galeri, borsa, hava, yetenekler, başarımlar, ayarlar, hileler
- **Radyo:** müziği oyun içinde üretilen 6 özgün istasyon ve bir sohbet istasyonu
- **Hava:** açık, bulutlu, yağmur, fırtına (şimşek), kar; yağışta yol kayganlaşır

## Polis
- Suç işledikçe sağ üstte 1–5 **aranma yıldızı** çıkar: yumruk, yayaya çarpma, araba çalma, polise saldırma…
- Sirenli arabalar yol ağından gelir, yaya kalınca polisler inip kovalar. 3 yıldızda barikat ve çivi (lastik patlatır), 4 yıldızda helikopter (gece projektörlü) gelir. Silah kullanırsan onlar da ateş eder
- Polis seni bir süre göremezse yıldızlar yanıp söner ve arama biter; sokak aralarına kaçmak ya da metroya inmek işe yarar
- Yakalanınca en yakın gerçek karakola götürülür, ceza ödersin. Can (haritanın altındaki yay) biterse en yakın hastaneye kaldırılırsın

## Ses
- Efektler oyunda sentezlenir, hazır efekt dosyası yoktur: devir ve vitese göre değişen motor (benzinli/dizel), lastik, rüzgâr, korna, çarpma, kapı, marş, zemine göre ayak sesi, şehir/gece ortamı, kuş, cırcır böceği, metro (ray, fren, kapı, anons)
- **Konuşmalar kayıtlıdır:** 965 söz, 15 ayrı ses (Kadir, Şule, Rıfat Abi, Nejat; iki adam, iki kadın, dede, nine, iki çocuk, iki polis, metro anonsu). Hikâyenin bütün konuşmaları seslidir: altyazı söz bitene kadar kalır, Boşluk geçer, yanında olmayan arkadaş telefondan duyulur, konuşurken radyo kısılır. Kişi kendi sesiyle konuşur; ağzı kayda göre açılır, baloncuk söz bitince kapanır, yanındaki karşılık verir. Polis arabası ve helikopter megafondan seslenir, görev verenler işi kendi sesleriyle anlatır, uğultu da bu kayıtlardan karıştırılmıştır
- Kayıtlar oyun başladıktan sonra arka planda yüklenir (~4,5 MB, ses kapalıysa hiç yüklenmez); yalnız çalınacak söz çözülür. Yüklenene kadar sözleri sentez ses okur. Sesler yöne ve uzaklığa göre duyulur
- **N** ya da hoparlör düğmesiyle kapatılır; seçim hatırlanır

## Performans
- **Uyarlanır kalite:** kare süresi izlenir; ekran kartı yetişemezse önce çözünürlük düşer, yetmezse gölge güncellemesi, parlama/SMAA, ortam gölgesi, görüş mesafesi ve gölgeler sırayla kısılır. Bir sonraki açılış için uygun seviye hatırlanır (elle seçilen seviye korunur). Kapatmak için `?auto=0`
- **Kasmasız akış:** bina, arazi ve donatı parçaları kare başına birkaç ms'lik dilimlerle üretilir
- Araç/yaya ayrıntı seviyeleri (uzaktaki araçta tekerlek, far, plaka, gölge yok); bütün insanlar tek, hayvanlar birkaç çağrıda topluca çizilir (kalabalığın işlemci yükü kare başına ~0,1 ms)
- Yazılımsal çizimde (donanım hızlandırma kapalı) ve dokunmatik cihazlarda otomatik olarak Düşük ile başlar
- **Dayanıklılık:** bir hata oyunu dondurmaz (güncelleme/yükleme/çizim ayrı korunur), bozuk konum son geçerli noktaya döner, grafik sürücüsü sıfırlanırsa oyun toparlanır ya da daha düşük ayarla yeniden başlatma önerir
- `?q=low|medium|high|ultra` kaliteyi zorlar, `?debug` gölgelendirici hata denetimini açar

## Oynanış
Trafik ve yayalar, araca binme (sahibi pek sevinmez), GPS rotası, mini harita, büyük harita (tıkla → GPS ya da oraya git), sokak adı + mahalle + rakım göstergesi, farlar, korna, dokunmatik kontroller.

- **Görevler:** haritada ve sokakta simgeyle görünen kişilerden alınır: teslimat, taksi, yarış, toplama, metro işi. Hedefin üstünde ışık sütunu, ekranda yön oku ve uzaklık, haritada rota vardır. Para ve biten görev sayısı tarayıcıda saklanır
- **Metro:** mavi **M** girişinden inilir (₺20), peronda beklenir, açık kapıdan yürüyerek ya da F ile binilir. Trendeyken Boşluk / ATLA sonraki durağa geçer; peronun ucundaki merdivenden yeryüzüne çıkılır
- **Telefon:** harita solda üstte, joystick solda altta; düğmeler duruma göre değişir (yaya, araç, peron, tren)

**WASD** yürü/sür · **Fare** bak · **Shift** koş · **Boşluk** zıpla/el freni · **Z** eğil · **F** araca/metroya bin, in, görev al · **E** konuş, dükkâna gir · **Sol tık** ateş/yumruk · **Sağ tık** nişan · **Tab** silah çarkı · **R** doldur, arabada radyo · **B** yetenek · **K** karakter · **J** yan iş · **P** telefon · **Esc** menü · **N** ses aç/kapat · **X** görevi iptal et · **M** harita · **H** korna (polis arabasında siren) · **L** farlar · **C** kamera · **T** saati ilerlet · **Y** hava · **O** tam ekran (sağ üstteki düğme de var)

## Çalıştırmak
```
cd game && python3 -m http.server 8000
# tarayıcıda http://localhost:8000
```

## Tek HTML dosyası
`node tools/build_single.mjs` → `dist/gecioren.html` (~14 MB). Tüm kod ve gzip'li harita verisi içine gömülüdür; sunucu gerekmez, çift tıklayınca tarayıcıda açılır. (Node 18+ ve ilk seferde esbuild'i indirmek için npm erişimi gerekir.)

## Haritayı yeniden üretmek
`tools/build_world.py <osm_karoları_klasörü> <dem_klasörü> <sınır.geojson>` OSM karolarını (api.openstreetmap.org `map?bbox=`), Terrarium yükseklik karolarını (`elevation-tiles-prod`, zoom 13) ve Keçiören sınırını (Nominatim, ilişki 1811393) okuyup `game/data/` klasörünü üretir (bina karoları, yollar, alanlar, yükseklik; `meta.json` içinde mahalle sınırları ve metro hattı).

## İnsanları yeniden üretmek
`tools/build_people.py <makehuman/data> <sistem_paketi_klasörü> <ek_paketler_klasörü>` MakeHuman'ın bedenini, yüz/yaş hedeflerini, kıyafet, saç ve derilerini okuyup parçalı, üç ayrıntı seviyeli `game/data/insan.txt` ile `insan.webp` dosyalarını üretir. `tools/fit_gait.mjs` yürüyüş ölçülerini (`game/js/motion.js` içindeki `GP`) insan verisine oturtur.

## Konuşmaları yeniden kaydetmek
Sokaktaki bütün sözler `game/js/lines.js`, hikâyeninkiler `game/js/story.js` içindedir; plan ikisini de okur.
1. `node tools/voices_plan.mjs plan.json` hangi sesin hangi sözleri hangi tonda okuyacağını yazar (60 parti, ~25 bin harf)
2. Her parti [Speko](https://speko.com) üzerinden `google-tts:gemini-3.8-flash-lite-tts` modeline okutulur (1000 harf $0,011; tamamı ~$0,30) ve `<klasör>/<parti>.wav` olarak kaydedilir
3. `python3 tools/build_voices.py plan.json <klasör>` sözleri yerel Whisper'ın kelime zamanlarıyla keser, düzeyini eşitler, `game/data/sesler.mp3` ve `sesler.json` dosyalarını üretir (`--rapor` yalnız denetler)

Oyun çalışırken hiçbir konuşma hizmetine bağlanmaz.

İnsan bedeni, kıyafet, saç ve deriler: MakeHuman topluluğu (CC0). Hareketler bu proje için yazıldı. Harita verisi © OpenStreetMap katkıcıları (ODbL). Yükseklik: AWS Terrain Tiles / SRTM. Three.js MIT lisanslıdır.
Konuşmalar yapay zekâ ile seslendirildi, gerçek kişilerin sesi değildir. Mağaza adları parodidir; gerçek markalarla bağlantısı yoktur.
