<h1 align="center">Rustfront</h1>

<p align="center"><b>Bayrakları kap. Fabrikaları çalıştır. Karargâhı bas.</b><br>
Tarayıcında çalışan hızlı ve eğlenceli bir robot strateji oyunu.</p>

<h3 align="center"><a href="https://rustfront.monkeysteam.com">▶ Tarayıcında hemen oyna</a></h3>

<p align="center"><a href="README.md">English</a> · <b>Türkçe</b></p>

<p align="center">
<a href="LICENSE"><img alt="Lisans: MIT" src="https://img.shields.io/badge/lisans-MIT-ffb13b"></a>
<img alt="three.js ile yapıldı" src="https://img.shields.io/badge/three.js-WebGPU%20%2B%20WebGL%202-2f7ff0">
<img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.9-3178c6">
<a href="#katkıda-bulunma"><img alt="PR'lara açık" src="https://img.shields.io/badge/PR-bekliyoruz-3fb950"></a>
</p>

![Cobalt robotları ve bir Anvil tankı Crimson'a karşı hattı tutuyor](docs/hero.jpg)

Altın yok, odun yok, maden yok. İki robot ordusu on üç bölge için savaşıyor ve her bölge önemli:
bir robotu bayrağa gönder, fabrikasıyla birlikte bütün bölge senin olsun. Ne kadar çok toprağın varsa fabrikaların o kadar hızlı çalışır.
Savaş saniyeler içinde başlar, genellikle birkaç dakikada biter.

Rustfront, *Z* (1996) oyununun temposuna ve mizahına bir saygı duruşu. Karakterleri, modelleri, haritası, müziği ve kodu ise özgün.

**Geliştirmesi tamamen yapay zekâ ile yapıldı.** Kodu, 3B modelleri, haritayı, müziği ve Albay'ın repliklerini bir insanın yönlendirmesiyle yapay zekâ hazırladı.

## Öne çıkanlar

- **Ekonomi, toprağın kendisi.** Bölge alınca üretim hızlanır, kaybedince yavaşlar; bazen tam da savaşın ortasında.
- **Tekeri olan her şeyi çalabilirsin.** Boş araçlar kapanın elinde kalır. Sürücüyü vur, tank sahipsiz kalsın.
- **Albay Piston.** Konuşan, dudakları sesine uyan, paniğe kapılan ve 84 repliklik işe yaramaz öğüt dağarcığı olan 3B robot komutan.
- **Hile yapmayan rakip.** Yapay zekâ seninle aynı komutları kullanır. Boş bölgelere baskın yapar, geri çekilir, araç kaçırır, karargâh basar. Üç zorluk düzeyi var.
- **Tarayıcının sınırlarını zorlayan grafikler.** WebGPU ile ortam gölgelemesi, yumuşak gölgeler, ışık parlaması, kodla üretilen makineler, enkazlar ve çöken köprüler.
- **Bilgisayarda ve dokunmatikte.** Fare, klavye ve telefon düzenleri.

<table>
<tr>
<td width="74%"><img src="docs/hud.jpg" alt="Savaş ekranı: adayı koruyan bir Hopper, fabrika süreleri ve radar"></td>
<td width="26%"><img src="docs/phone.jpg" alt="Aynı savaş telefonda"></td>
</tr>
</table>

## Hızlı başlangıç

[Node.js](https://nodejs.org) 20 veya üstü gerekli.

```sh
npm install
npm run dev
```

Tarayıcıda <http://localhost:5178> adresini aç. Oyun Chrome'da denendi; güncel Edge, Safari ve Firefox'ta da çalışması beklenir. WebGPU desteği olmayan tarayıcılarda oyun WebGL 2 ile çalışır.

| Komut | Ne yapar |
| --- | --- |
| `npm run dev` | Geliştirme sunucusunu açar |
| `npm run build` | Tipleri denetler, statik siteyi `dist/` klasörüne derler |
| `npm run preview` | Derlenen siteyi yerelde sunar |
| `npm test` | Kural ve belirlenimcilik testlerini çalıştırır |

Grafik düzeyini elle seçmek için adresin sonuna `?q=low`, `medium`, `high` veya `ultra`, WebGL 2'yi zorlamak için `?gl` ekle.

## Nasıl oynanır

Düşman karargâhını yık ya da canını yarının altına indirip içeri piyade sok. Oyunun arayüzü ve seslendirmesi İngilizce.

| Fare ve klavye | İşlev |
| --- | --- |
| Sürükle | Grup seç |
| Çift tıkla | Aynı türdeki herkesi seç |
| Sağ tıkla | Hedefe göre git, saldır, ele geçir, bin veya onar |
| `Shift` + sağ tık | Emri sıraya ekle |
| `A` / `M` | Saldırarak ilerle / git |
| `D` / `R` / `S` | Savun / onarıma çekil / dur |
| `G` | Araçtan in |
| `Q` / `Tab` | Bütün ordu / sıradaki boşta birlik |
| `Ctrl` + `1`-`9` | Kontrol grubu kaydet. Yalnız rakama basmak grubu geri çağırır. |
| Ok tuşları, ekran kenarı, sağ tuşla sürükleme | Kamerayı taşı |
| Tekerlek, `[` ve `]` | Yakınlaş, döndür |
| `Space` / `H` | Son olaya git / karargâha dön |

| Dokunmatik | İşlev |
| --- | --- |
| Dokun | Robotu seç, sonra hedefe dokunup emir ver |
| Basılı tutup sürükle | Grup seç |
| Sürükle | Kamerayı taşı |
| İki parmakla kıstır ve çevir | Yakınlaş ve döndür |

## Ordu

| | Birlik | Görev | Fabrika | |
| :-: | --- | --- | --- | --- |
| <img src="docs/units/flea.png" width="56" alt=""> | **Flea** | Keşif | Karargâh, Robot | Hızlı, meraklı, folyodan yapılma. Kimse fark etmeden bayrağı kapar. |
| <img src="docs/units/bolt.png" width="56" alt=""> | **Bolt** | Hafif piyade | Karargâh, Robot | Ucuz, neşeli ve üçlü paket hâlinde gelir. |
| <img src="docs/units/sledge.png" width="56" alt=""> | **Sledge** | Ağır hücum | Karargâh, Robot | Döner namlulu, yürüyen kazan. Merdiven çıkmaz. |
| <img src="docs/units/scorch.png" width="56" alt=""> | **Scorch** | Alev makineli | Robot | Mangala herkes davetli. Kimse geri dönmez. |
| <img src="docs/units/fuse.png" width="56" alt=""> | **Fuse** | Roketçi | Robot | Tank derdin mi var? Çaresi Fuse. Geri çekil. |
| <img src="docs/units/needle.png" width="56" alt=""> | **Needle** | Keskin nişancı | Robot | Sürücüleri araçlarından tahliye eder. Hem de çok kibarca. |
| <img src="docs/units/spanner.png" width="56" alt=""> | **Spanner** | Mühendis | Karargâh, Robot | Tankları, köprüleri ve başkalarının hatalarını onarır. |
| <img src="docs/units/hopper.png" width="56" alt=""> | **Hopper** | Hafif zırhlı | Araç | Dört teker, bir silah, sıfır fren. |
| <img src="docs/units/bruiser.png" width="56" alt=""> | **Bruiser** | Muharebe tankı | Araç | Çoğu sorunun 90 milimetrelik cevabı. |
| <img src="docs/units/anvil.png" width="56" alt=""> | **Anvil** | Ağır tank | Araç, Ağır silah | Çift namlulu. Bina gibi döner, bina gibi vurur. |
| <img src="docs/units/thumper.png" width="56" alt=""> | **Thumper** | Topçu | Ağır silah | Yandaki vadinin dekorasyonunu yeniler. |
| <img src="docs/units/stinger.png" width="56" alt=""> | **Stinger** | Gatling taret | Ağır silah | Yere cıvatalı ve buna çok öfkeli. |
| <img src="docs/units/howler.png" width="56" alt=""> | **Howler** | Top tareti | Ağır silah | Tek kelime eder. O da çok gürültülüdür. |

## Albay

![Albay Piston'ın yedi hâli ve Crimson'daki meslektaşı](docs/commander.jpg)

> "Purom aslında bir buji. Nedenini sorabilirsin. Cevap vermeyeceğim."

## Kodun düzeni

| Klasör | İçerik |
| --- | --- |
| `src/sim` | Saniyede 20 adımlık belirlenimci simülasyon, yol bulma ve yapay zekâ. Çizimden habersizdir. |
| `src/data` | Birlikler, harita ve replikler |
| `src/render` | three.js sahnesi, kodla üretilen modeller, TSL malzemeleri, efektler, son işleme |
| `src/audio` | Sentezlenen efektler ve müzik, konuşma oynatma |
| `src/game` | Girdi, emirler ve komutanın mantığı |
| `src/ui` | Oyun içi arayüz ve radar |
| `tools` | Denge raporları, ses denetimi, seslendirme aracı |

Kurcalamaya başlamak için iyi yerler: birlik değerleri [`src/data/units.ts`](src/data/units.ts), harita [`src/data/map.ts`](src/data/map.ts), Albay'ın replikleri [`src/data/voice-lines.json`](src/data/voice-lines.json).
Değerleri değiştirdikten sonra dengeyi görmek için yapay zekâyı kendisiyle oynat:

```sh
npx vite-node tools/arena.ts 8 hard normal 1 -q   # 8 yapay zekâ maçı
npx vite-node tools/pressure.ts                   # her zorluk, duran bir oyuncuyu ne kadar sürede yener
python tools/voice.py <Piper seslerinin klasörü>  # ses dosyalarını yeniden üret
```

## Durum

Baştan sona oynanabilir: tek harita, yapay zekâya karşı tek kişilik. Hikâye modu, çevrimiçi oyun ve harita editörü yok.

## Katkıda bulunma

Bütün pull request'lere açığız: hata düzeltmesi, denge ayarı, yeni birlik, harita, Albay'a yeni espri, çeviri, ne olursa.

1. Depoyu fork'la ve bir dal aç.
2. Değişikliğini yap, sonra `npm test` ve `npm run build` çalıştır.
3. Pull request aç ve neyin değiştiğini yaz. Değişiklik oyunda görünüyorsa ekran görüntüsü eklemen işimizi kolaylaştırır.

Kaplama, ses veya yazı tipi ekliyorsan yalnızca açık lisanslı olanları kullan (CC0, kamu malı, OFL veya MIT) ve [CREDITS.md](CREDITS.md) dosyasına yaz. *Z* oyununun kendisinden alınmış hiçbir şey ekleme lütfen.

## Lisans

Kod ve özgün içerik [MIT Lisansı](LICENSE) ile yayımlanır. Üçüncü taraf kaplamalar, sesler ve yazı tipleri kendi açık lisanslarını korur; listesi [CREDITS.md](CREDITS.md) dosyasında.

Rustfront bağımsız bir hayran projesidir. *Z* oyununun hak sahipleriyle bağlantısı yoktur ve onlar tarafından onaylanmamıştır.
