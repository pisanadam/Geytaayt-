// Oyundaki bütün konuşmalar ve kimin hangi sesle söylediği. Kayıtlar (data/sesler.mp3) bu dosyadan üretilir: tools/voices_plan.mjs + tools/build_voices.py.
// Bir söz değişirse kaydı yeniden alınmalı; kaydı olmayan söz eski sentez sesiyle (voice.js) okunur.

// ---------------------------------------------------------------- sözler
export const L = {
  chat: ['Bu sene kış sert geçecek diyorlar.', 'Bizim oğlan askerden geldi, elhamdülillah.', 'Dün akşam maçı izledin mi?', 'Domates yine zamlanmış.', 'Asansör bir haftadır bozuk, dördüncü kata yürüyoruz.', 'Akşama bize gelin, çay demleriz.', 'Kombi yine su akıtıyor.', 'Yokuşu çıkana kadar nefesim kesildi.', 'Düğün ne zaman, düğün?', 'Doktor yürüyüş yap dedi, işte yürüyoruz.', 'Bizim apartmanın yöneticisi yine toplantı istiyor.', 'Şu ağacı gördün mü, nasıl açmış.', 'Kızım üniversiteyi kazandı!', 'Aidatı ödedin mi sen?', 'Pazara erken gitmek lazım.', 'Vallahi ben de aynısını dedim.', 'Yok canım, olur mu öyle şey!', 'Eskiden buralar hep bağdı.'],
  tea: ['Bir çay daha söyle.', 'Okey dönelim mi?', 'Çay tavşan kanı olmuş.', 'Eskiden Ankara’nın kışı bir başkaydı.', 'Şekeri az koy, doktor kızıyor.', 'Emekli maaşı yattı mı?', 'Hesaplar benden bugün.', 'Bu yokuşta araba mı dayanır.', 'Dört kişi olduk, tamamız.', 'Demli olsun demli!'],
  phone: ['Alo? Metrodan çıktım, geliyorum.', 'Ekmek alayım mı gelirken?', 'Beş dakikaya oradayım.', 'Sesin gelmiyor, alo?', 'Tamam anne, tamam.', 'Dutluk’tayım şu an.', 'Akşam ne pişirdin?', 'Toplantı uzadı, kusura bakma.'],
  kid: ['Pas at, pas!', 'Gooool!', 'Bana bana!', 'Ofsayttı o!', 'Kaleye geç!', 'Annem çağırıyor!', 'Son gol kazanır!'],
  simit: ['Taze simiiit!', 'Simitçiii! Çıtır çıtır!', 'Sıcak simit var!', 'Gevrek bunlar gevrek!'],
  market: ['Gel abla gel, taze bunlar!', 'Domatesin iyisi burada!', 'Seç al, seç al!', 'Üç kilosu elli!'],
  queue: ['Sıra bende miydi?', 'Kart makinesi bozuk galiba.', 'Buyurun siz geçin.', 'Çok mu bekledik ya.'],
  elder: ['Vakit de yaklaştı.', 'Dizler tutmuyor artık evlat.', 'Allah sağlık versin.', 'Güneş iyi geldi.', 'Bizim torun da çok yaramaz.'],
  bump: ['Önüne baksana!', 'Yavaş kardeşim!', 'Hoop, dikkat!', 'Pardon ya.', 'Ne bu acele?', 'Ayağıma bastın!'],
  honk: ['Ne basıyorsun kornaya!', 'Duyduk, duyduk!', 'Sağır mıyız biz?', 'Bekle iki dakika!', 'Tatile mi yetişiyorsun?'],
  scare: ['Aman dikkat!', 'Kaçın!', 'Eyvah!', 'Deli misin sen!', 'Oha!', 'Yavaş gitsene!'],
  hit: ['Plakanı aldım!', 'Belediyeye şikâyet edeceğim!', 'Gözün kör mü senin?', 'Ayy, belim!'],
  eject: ['Hayırdır kardeşim?!', 'Arabam! Dur, nereye!', 'Taksitleri bitmedi daha!'],
  hello: ['Merhaba, hayırdır?', 'Buyur kardeşim.', 'Selam, kolay gelsin.', 'Efendim?', 'Hoş geldin.'],
  kidHello: ['Abi sen bu mahalleden misin?', 'Bizimle top oynar mısın?', 'Annem yabancılarla konuşma dedi.', 'Arabayı sen mi sürüyorsun abi?'],
  night: ['Bu saatte dışarıda ne yapıyorsun?', 'Hava da serinledi iyice.', 'Son metroya yetişeceğim.'],
  bye: ['Hadi bana müsaade.', 'Kendine dikkat et.', 'Kolay gelsin.', 'Selametle.'],
};
// kızınca söylenenler: sert (küfürlü) ve yumuşak. Başlangıç ekranındaki "Küfür" ayarı hangisinin kullanılacağını seçer
export const SW = {
  bump: ['Önüne baksana lan!', 'Kör müsün be?!', 'Yavaş ulan, hayvan gibi çarptın!', 'Hassiktir, omzum!', 'Ne itiyorsun lan öküz?', 'Çekil git be!', 'Yolun ortasında koşma lan, manyak!'],
  honk: ['Ne basıyorsun lan kornaya!', 'O kornanı sokarım bir tarafına!', 'Siktir git, bekle iki dakika!', 'Sağır mıyız ulan!', 'Bas bas, bir bok değişmiyor!', 'Kornan batsın, hıyar!'],
  near: ['Hassiktir! Ezecektin lan!', 'Ehliyeti kasaptan mı aldın ulan?!', 'Manyak mısın lan sen?!', 'Yavaş git şerefsiz!', 'Allah belanı versin!', 'Öküz gibi sürüyorsun be!', 'Babanın yolu mu lan burası?!'],
  hit: ['Belim lan, belim! Şerefsiz!', 'Ulan beni ezdin, it herif!', 'Hassiktir, bacağım!', 'Bittin oğlum sen, plakanı aldım!', 'Gözün kör mü, hayvan herif!', 'Ağzına sıçayım senin sürüşünün!'],
  punch: ['Ne vuruyorsun lan?!', 'Sen kime vuruyorsun şerefsiz!', 'Şimdi sıçtın işte!', 'Vay it oğlu it!', 'Ulan ben seni var ya!', 'Hassiktir, dişim!'],
  fight: ['Gel gel, kaçma lan!', 'Bir tane daha ister misin?', 'Ağzını burnunu kırarım!', 'Nereye kaçıyorsun lan korkak!', 'Dişlerini yerden toplarsın!', 'Gel lan buraya, gel!'],
  car: ['İn lan aşağı!', 'İn o arabadan, in!', 'Sıkıyorsa in de konuşalım lan!', 'Arabadan inmeye götün yemiyor mu?'],
  win: ['Siktir git şimdi!', 'Bir daha görmeyeyim seni buralarda!', 'Hadi yallah, yürü git!', 'Aklın başına gelsin, hıyar!'],
  steal: ['Arabam! İn lan aşağı, hırsız!', 'Siktir, arabamı çaldı! Polis!', 'Dur ulan! Taksidi bitmedi daha!', 'Hırsız var! Şerefsiz herif!'],
  crash: ['Kör müsün lan, koskoca arabayı görmüyor musun?!', 'Bu tamponu kim ödeyecek ulan?!', 'Boyası daha yeniydi, hayvan herif!', 'O ehliyeti sana verenin ben…!', 'Ne yaptın lan arabaya, öküz!'],
  talk: ['Yeter be, başımın etini yedin!', 'Siktir git, işim gücüm var!', 'Ne konuşup duruyorsun lan?', 'Bas git, hıyar!'],
  flee: ['İmdat! Manyak var!', 'Polis çağırın, polis!', 'Bırak lan beni!', 'Vuruyor lan bu!'],
  old: ['Elin kırılsın inşallah!', 'Terbiyesiz! Utanmıyor musun?', 'Eşek sıpası seni!', 'Allah belanı versin senin!', 'Bacak kadar boyunla kime artistlik yapıyorsun!', 'Boyun posun devrilsin!'],
}, SOFT = {
  bump: L.bump, honk: L.honk, near: L.scare, hit: L.hit, punch: ['Ne vuruyorsun ya?!', 'Sen kime vuruyorsun!', 'Ayıp ayıp!', 'Dişim!'], fight: ['Gel gel, kaçma!', 'Bir tane daha ister misin?', 'Nereye kaçıyorsun?'], car: ['İn aşağı!', 'İn o arabadan, in!', 'İn de konuşalım!'], win: ['Bir daha görmeyeyim seni buralarda!', 'Hadi yürü git!'],
  steal: L.eject, crash: ['Kör müsün kardeşim!', 'Sigortan var mı senin?', 'Ehliyeti nereden aldın?', 'Allah’ım sen sabır ver!'], talk: ['Yeter artık, işim gücüm var!', 'Ne çok konuştun ya!'], flee: ['İmdat!', 'Polis çağırın, polis!'], old: ['Elin kırılsın inşallah!', 'Terbiyesiz! Utanmıyor musun?', 'Eşek sıpası seni!'],
};
export const KIDS = ['Anneee!', 'Abi ne yapıyorsun ya!', 'Seni babama söyleyeceğim!', 'Kaçın kaçın!'];
export const COPL = ['Buyur vatandaş, bir sorun mu var?', 'Rutin kontrol, devam edin.', 'Kimliğin yanında mı senin?', 'Buralarda hırsızlık arttı, arabanı kilitle.', 'Dağılalım arkadaşlar, dağılalım.'];
// sohbette karşılık: sözün ardından yanındaki kişi bunlardan birini söyler
const R = { iyi: ['Maşallah, maşallah!', 'Ne güzel, hayırlı olsun.'], dert: ['Sorma, bizde de aynı.', 'Ne yapacaksın, idare edeceğiz.', 'Vallahi haklısın.'], soru: ['Yok be, vakit olmadı.', 'Sorma hiç!'], bak: ['Bakarız bakalım.', 'Sorma hiç!'], onay: ['Aynen öyle.', 'Hadi ya!', 'Doğru diyorsun.'], olur: ['Olur, neden olmasın.', 'Bakarız bakalım.'], eski: ['Hey gidi günler.', 'Doğru diyorsun.'], sag: ['Eyvallah, sağ ol.'] };
export const REPLIES = [...new Set(Object.values(R).flat())];
const RT = { chat: 'onay iyi soru dert dert olur dert dert bak onay dert iyi iyi soru onay onay onay eski'.split(' '), tea: 'olur olur onay eski dert soru sag onay olur onay'.split(' ') };
export const REPLY = new Map(['chat', 'tea'].flatMap((k) => L[k].map((t, i) => [t, R[RT[k][i]]])));
// yol tarifi: uzaklık yuvarlanır ("yüz metre sağ tarafta")
const DIST = [[35, 'hemen şurada'], [75, 'elli metre'], [150, 'yüz metre'], [250, 'iki yüz metre'], [400, 'üç yüz metre'], [750, 'beş yüz metre'], [1e9, 'bir kilometre']], DIRS = ['ileride', 'arka tarafta', 'sol tarafta', 'sağ tarafta'];
export const where = (d, dir) => `${DIST.find((q) => d < q[0])[1]} ${dir}.`;
export const WHERES = DIST.flatMap((d) => DIRS.map((r) => `${d[1]} ${r}.`));
export const metroLine = (n) => `Metro mu? ${n} durağı,`, giverLine = (n) => `${n} seni arıyordu,`, hoodLine = (n) => `Burası ${n}, bizim mahalle.`, CLOUDY = 'Hava kapandı, çamaşırları toplasam iyi olacak.';
export const nextStop = (n) => `Gelecek istasyon, ${n}.`, trainLine = (n) => `${n} yönüne gidecek tren, istasyona geliyor. Lütfen sarı çizgiyi geçmeyin.`;
export const SIMIT = { buy: ['Buyur, çıtır çıtır. On beş lira.', 'Al bakalım sıcak simidi, afiyet olsun!'], poor: 'Paran yetmiyor ama… al hadi, benden olsun.' };
export const PAIN = ['Ahh!', 'Ayy!'];
// görev verenlerin sözü: [ses, söz]
export const GIVERS = {
  'Simitçi Cemal': ['m2', 'Eyvallah kardeşim, simitler sana emanet!'], 'Nermin Teyze': ['g', 'Allah razı olsun yavrum, unutmuşum poşetleri.'], 'Kargocu Volkan': ['m1', 'Koliyi yanlış yere bırakmışlar, sana güveniyorum.'], 'Kuzen Burak': ['m2', 'Kuzen, davetiyeler sende, düğün yaklaştı!'],
  'Bakkal Rıza': ['o', 'Müşteri bekliyor, sipariş soğumasın ha!'], 'Muhtar Şükrü': ['o', 'Bu evrak bugün yetişecek, göreyim seni.'], 'Hasan Amca': ['o', 'Sağ ol evladım, yavaş sür ama.'], 'Öğrenci Elif': ['f2', 'Derse geç kaldım, acele edebilir miyiz?'], 'Doktor Selin': ['f1', 'Nöbete yetişmem lazım, gaza basar mısın?'], 'Gelin Ayşe': ['f2', 'Düğünüme geç kalacağım, hadi hadi!'],
  'Tolga': ['m1', 'Hadi bakalım, görelim direksiyonunu!'], 'Modifiyeli Serkan': ['m2', 'Beni geçene çay ısmarlarım!'], 'Drift Emre': ['m1', 'Virajda tozumu yutarsın, hadi başla!'], 'Fırıncı Şaban Usta': ['o', 'Tepsi devrildi, simitler yola saçıldı, yetiş!'], 'Dayıoğlu Kerem': ['m2', 'Metroyla gidiver işte, trafik berbat.'], 'Öğrenci Mert': ['m1', 'Abi metroyla gitsen daha hızlı olur.'], 'Hatice Teyze': ['g', 'Metroya binemiyorum yavrum, benim yerime gidiver.'],
};

// arabası olmayana görev verenin, arabası alınan şoförün sözü
export const ASK = { taksi: 'Araban varsa beni götürür müsün?', yaris: 'Arabanla gel de yarışalım!' }, DRIVER = { taxi: 'Abi taksimetre açık ama!', bus: 'Bu hat Etlik’e gitmiyor!' };

// ---------------------------------------------------------------- polis
export const SAY = {
  stop: ['Dur, polis!', 'Polis! Olduğun yerde kal!', 'Kaçma, dur!', 'Dur dedim sana!'],
  chase: ['Nereye kaçıyorsun lan?', 'Teslim ol, etrafın sarıldı!', 'Merkez, şüpheli yaya kaçıyor!', 'Kaçamazsın!', 'Şu tarafa döndü!'],
  car: ['Sağa çek! Sağa çek!', '{A}, sağa çek!', 'Aracı durdur, motoru kapat!', 'Merkez, takipteyiz, destek gönderin!', '{A}, son uyarı!'],
  lost: ['Nereye kayboldu bu?', 'Sokağın arkasına bakın!', 'İzini kaybettik merkez.', 'Buralarda bir yerde olmalı.'],
  bust: ['Yakaladım seni!', 'Kımıldama, ellerini kaldır!', 'Oyun bitti, yürü bakalım karakola!'],
  hit: ['Polise vurmak ha?! Bittin sen!', 'Ulan sen kime vurdun!', 'Destek gönderin, şüpheli saldırgan!'],
  air: ['Şüpheliyi gördük, takipteyiz!', 'Havadan görüyoruz, kaçacak yerin yok!'],
};
export const COLN = { '#f2f2f2': 'Beyaz', '#e9e9e9': 'Beyaz', '#141518': 'Siyah', '#1d1e22': 'Siyah', '#7d8187': 'Gri', '#a9adb2': 'Gri', '#c3c6c9': 'Gümüş', '#6b1218': 'Bordo', '#7a1018': 'Bordo', '#1c3a6e': 'Lacivert', '#2f4a3c': 'Yeşil', '#b9a27a': 'Bej', '#4a2a3a': 'Mor', '#2a5d7a': 'Mavi', '#8a8f6a': 'Haki', '#b5341f': 'Kırmızı', '#f3c316': 'Sarı', '#2d5fa8': 'Mavi' };
export const TYPEN = { sedan: 'araba', hatch: 'araba', suv: 'cip', van: 'minibüs', bus: 'otobüs', taxi: 'taksi', police: 'polis arabası', sport: 'araba', pickup: 'kamyonet', moto: 'motor', ambulans: 'ambulans', heli: 'helikopter' };
// "Beyaz araba," gibi seslenme; polis arabasıysa rengi söylenmez
export const carCall = (color, type) => (type === 'police' ? 'Polis arabası,' : `${COLN[color] || 'Hey'} ${TYPEN[type] || 'araba'},`);
export const CALLS = ['Hey sen,', 'Polis arabası,', 'Mavi otobüs,', 'Sarı taksi,', 'Beyaz minibüs,', 'Sarı minibüs,', ...['Beyaz', 'Siyah', 'Gri', 'Gümüş', 'Bordo', 'Lacivert', 'Yeşil', 'Bej', 'Mor', 'Mavi', 'Haki', 'Kırmızı'].flatMap((c) => [c + ' araba,', c + ' cip,'])];

// ---------------------------------------------------------------- hikâye, dükkân ve sokak olayları
// altyazıdaki ad → ses. Hikâyenin sözleri story.js'de durur; kayıt planı onları oradan okur ([ad, söz] ya da [ad, söz, ses]).
export const WHO = { Kadir: 'kadir', Şule: 'sule', 'Rıfat Abi': 'rifat', Nejat: 'nejat', Yolcu: 'f1', Adam: 'm1', Bekçi: 'm2' };
// [ad, söz, ses]
export const CASH = [['Kasiyer', 'Tamam tamam, sakin ol!', 'f2'], ['Dükkâncı', 'Al, hepsini al!', 'm2'], ['Dükkâncı', 'Yapma evladım…', 'o'], ['Kasiyer', 'Bir dakika, kasa sıkıştı!', 'f2']];
export const EVENT = { hirsiz: ['Bir ses', 'Hırsız! Çantamı aldı, tutun şunu!', 'f1'], canta: ['Teyze', 'Allah razı olsun evladım, ne iyi insanlar var!', 'f1'], kablo: ['Sürücü', 'Hah, tut şu kabloyu… Marşa basıyorum!', 'm1'], calisti: ['Sürücü', 'Çalıştı! Eline sağlık kardeşim.', 'm1'], soygun: ['Dükkâncı', 'Soyuluyorum! Polis yok mu?', 'm2'], avukat: ['Avukat Nuri', 'Hallettim. Ama bir daha yapma, tamam mı?', 'm2'] };

// ---------------------------------------------------------------- sesler
// Bir sözü ilgili seslerden hangilerinin kaydettiği: 4 ve daha çok sözlük kümeler iki ses arasında bölüşülür; kişi yalnız kendi sesinin sözlerini seçer.
export const ALT = { m1: 'm2', m2: 'm1', f1: 'f2', f2: 'f1', o: 'm1', g: 'f1', c1: 'c2', c2: 'c1', k1: 'k2', k2: 'k1', a: 'f1', kadir: 'm1', sule: 'f2', rifat: 'm2', nejat: 'm2' };
export const castOf = (look, kind, seed) => { const h = Math.floor(seed * 1e6) % 2; return look.kid ? (look.fem ? 'k2' : 'k1') : kind === 'cop' ? (h ? 'c1' : 'c2') : look.old ? (look.fem ? 'g' : 'o') : (look.fem ? 'f' : 'm') + (h + 1); };
