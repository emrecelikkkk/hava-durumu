# İsabet ölçümü

Veri: 44 havalimanı istasyonu (28'i Türkiye'de), Eylül sonu - Kasım 2026. Her gün 00 UTC'de yayımlanmış gerçek model tahminleri (Open-Meteo AWS arşivi) ile METAR ölçümleri. Motor her günü, yalnızca o tahmin yayımlandığında bilinen ölçümlerle hesapladı. Model yükseklikleri istasyona göre düzeltildi.

Ortalama mutlak sıcaklık hatası (°C, saatlik):

| Kaç gün önceden | Bu uygulama | Yedi modelin düz ortalaması | ICON | ECMWF | GFS | Her tek modelden iyi olduğu istasyon |
|---|---|---|---|---|---|---|
| 1 | 1,05 | 1,26 | 1,27 | 1,47 | 1,87 | 43 / 44 |
| 2 | 1,15 | 1,32 | 1,37 | 1,54 | 1,94 | 42 / 44 |
| 3 | 1,27 | 1,41 | 1,51 | 1,62 | 2,06 | 41 / 44 |
| 5 | 1,60 | 1,69 | 1,89 | 1,88 | 2,42 | 40 / 44 |

Ayarlar istasyonların yarısında seçildi. Hiç görülmeyen öteki yarıda sonuç: 1 gün önceden 1,03 (ICON 1,28), 22 istasyonun 21'inde en iyi.
Türkiye'deki 28 istasyonda: 1 gün 1,12, 3 gün 1,30, 5 gün 1,58.

## Kış (1-27 Aralık 2026)

43 istasyon (27'si Türkiye'de), 27.457 saat, son 45 günden öğrenerek. Ortalama sıcaklık hatası (°C):

| Kaç gün önceden | Bu uygulama | ICON | ECMWF | GFS | Her tek modelden iyi olduğu istasyon |
|---|---|---|---|---|---|
| 1 | 1,20 | 1,43 | 1,77 | 1,90 | 34 / 43 |
| 2 | 1,28 | 1,48 | 1,83 | 1,98 | 33 / 43 |
| 3 | 1,37 | 1,60 | 1,88 | 2,05 | 33 / 43 |
| 5 | 1,73 | 2,00 | 2,14 | 2,40 | 31 / 43 |

Türkiye'de 1 gün önceden 1,35. On farklı ayar denendi, hiçbiri belirgin iyileştirmedi; sıcaklık ayarları aynı kaldı.
Son istasyon ölçümü eklenince 1 saat sonrasının hatası 1,20'den 0,55'e iniyor.

## Yağış ve kar

Formül, istasyonların yarısında (Eylül sonu - Aralık) uyduruldu, öteki yarısında sınandı. Brier beceri puanı, 1 gün önceden, saatlik (yüksek iyi):

| | Aralık | Sonbahar |
|---|---|---|
| Eski formül | 0,38 | 0,31 |
| Sıcaklığı da kullanan yeni formül | 0,44 | 0,34 |

Aralıkta "%18" denince %25 (eskisinde %37), "%40" denince %45 (eskisinde %56), "%60" denince %61 (eskisinde %73) yağış görüldü.
Kar mı yağmur mu: 9 derecenin altındaki 1.919 yağışlı saatte yakalanan karlı saat 519'dan 623'e çıktı, kaçan 170'ten 66'ya indi; yanlış kar 72'den 116'ya çıktı. Bu sınama modellerin kar suyu alanıyla yapıldı; uygulama aynı oyu hava durumu kodundan alır.
Yayımlanan katsayılar bütün istasyonlarla yeniden uyduruldu.

## Yolda buzlanma ve kar sınırı (Aralık 2026)

Buzlanma: son 6 saatte yağış (olasılık en az %40) ve sıcaklık en çok 1,5 derece. Karşılığı: istasyonda 0,5 derece ya da altı ve son 6 saatte yağış. Yolun kendisi ölçülmez; yağışsız kırağı ve gizli buzlanma bu sınamaya girmez.

| Kaç gün önceden | Yakalanan gün | Kaçan gün | Boşa uyarı | Yakalama | Doğru çıkan uyarı |
|---|---|---|---|---|---|
| 1 | 130 | 41 | 42 | %76 | %76 |
| 2 | 120 | 51 | 41 | %70 | %75 |

Kar sınırı: bir istasyonun tahmininden, en az 300 m yükseklik farkı olan komşusundaki yağışın türü çıkarıldı. Yalnızca 6 istasyon çifti ve 425 yağışlı saat vardı; doğruluk %87. Sınırın 300-600 m altında kar %2, 300-600 m üstünde %75 görüldü. Uygulama bu yüzden 600 m'lik aralık gösterir.

## Görüş, sis ve bulut (Kasım-Aralık 2026)

43 istasyon. Görüş formülü 58.744 saatlik ölçümle kuruldu. Uygulamanın eski ve yeni hâli aynı 8.194 saatte çalıştırıldı, istasyonun bir saat önceki ölçümü biliniyordu:

| | Eski | Yeni |
|---|---|---|
| 5 km altı görüşü yakalama, 1 saat sonrası | %13 | %87 |
| 5 km altı için boşa söyleme | %63 | %23 |
| 1 km altı sisi yakalama | %4 | %77 |
| 1 km altı için boşa söyleme | %91 | %42 |
| 5 km altı görüşü yakalama, 6 saat sonrası | %13 | %66 |
| Görüş hatası, 1 saat sonrası | 1,32 km | 0,43 km |
| Bulutlu/açık isabeti, 1 / 3 / 6 saat sonrası | %71 | %89 / %82 / %77 |

Bu tablo formülün kurulduğu istasyonları da içerir. Yalnızca formülün görmediği istasyonlarda, 1 saat sonrası için 5 km altında yakalama %78, boşa söyleme %26; 1 km altında %67 ve %31.
Ölçüm olmadan, bir gün önceden sis hâlâ zor: görülmeyen istasyonlarda 1 km altının yaklaşık %18'i, 5 km altının %38'i doğru saatte yakalandı.
Sis yereldir: 11-60 km arasındaki istasyon çiftlerinde birinin ölçümü ötekinin görüşünü az açıkladı. Bu yüzden ölçümün payı uzaklıkla hızla azaltılır (15 km'de yaklaşık üçte bir) ve ölçüm ekranda uzaklığıyla ayrıca yazılır.
Bulut karşılaştırması METAR'a göredir; yüksek ince bulutlar orada çoğu kez bildirilmez.

## Sınırlar
- Ocak-Ağustos arası ölçülmedi; uygulama her yer için son 45 günden kendi ölçümünü yapıp gösterir.
- İstasyondan uzaklaştıkça ya da yükseklik farkı büyüdükçe düzeltme bilerek zayıflatılır; o noktadaki hata daha yüksek olabilir.
- Rüzgâr, kar kalınlığı ve 5 günden ötesi bu çalışmada sınanmadı.

## Şu an yağıyor mu

Kasım–Aralık 2026 arşivinde art arda gelen istasyon raporları eşleştirildi: bir önceki rapor ve bir gün önceki tahmin bilinirken, sonraki raporda yağış var mı? Kural değişmeden önce ve sonra, istasyonun yanında:

| Raporun yaşı | | Yakalanan yağış | Yazılan yağışın yanlış çıkanı | Doğru an |
|---|---|---|---|---|
| 15–45 dk | önce | %82 | %25 | %93,5 |
| 15–45 dk | sonra | %79 | %20 | %94,1 |
| 45–110 dk | önce | %70 | %32 | %92,0 |
| 45–110 dk | sonra | %68 | %29 | %92,4 |

Taze rapor "kuru" derken eski kuralın yazdığı yağışın %69'u yanlıştı; artık yazılmıyor. Bedeli: rapordan sonra yeni başlayan yağış, sonraki rapora kadar "şu an" satırında görünmez. Sonraki saatlerin tahmini değişmedi. Katsayılar bütün istasyonlarla bulundu; istasyonlar ikiye bölünerek yapılan sınamada sonuç neredeyse aynıydı.

Saat başı rapor veren istasyonlar için sınır sonradan 75 dakikaya çıkarıldı: 60–75 dakikalık raporda ölçüme uymak yağışın %72'sini, formül %69'unu yakaladı; yanlış çıkan pay ikisinde de %28. Yukarıdaki ikinci satır 45 dakikalık sınırla ölçülmüştür.

## Günlük değerler, 1–3 gün önceden (Aralık 2026)

43'e yakın istasyon, her satırda 1.069 gün. En yüksek ve en düşük, istasyonun o günkü bütün raporlarıyla karşılaştırıldı. Saat başı değerler günün uçlarını kaçırdığı için en yüksek 0,5° düşük, en düşük 0,9° yüksek çıkıyordu; sabit bir payla düzeltildi.

| Kaç gün önceden | En yüksek hatası, önce → sonra | En düşük hatası, önce → sonra | ICON (yüksek / düşük) | Yağışlı/kuru günü doğru bilme | Yağışlı günü yakalama | Yağışlı denip kuru geçen |
|---|---|---|---|---|---|---|
| 1 | 1,18° → 1,08° | 1,50° → 1,31° | 1,34° / 1,81° | %87 | %83 | %11 |
| 2 | 1,26° → 1,16° | 1,58° → 1,39° | 1,40° / 1,85° | %86 | %82 | %13 |
| 3 | 1,33° → 1,25° | 1,64° → 1,43° | 1,53° / 1,92° | %85 | %83 | %15 |

Pay bütün istasyonlarla bulundu; istasyonlar ikiye bölünüp görülmeyen yarıda sınandığında sonuç neredeyse aynıydı (1 gün: 1,09° ve 1,32°). Don günü yakalama %86–87'den %94–95'e çıktı, boşa söyleme %8–10'dan %14–15'e. Yağışın saati daha zordur: bir gün önceden yağışlı saatlerin %63'ü, üç gün önceden %58'i tam saatinde yakalandı. Yalnızca aralıkta ölçüldü; yazın pay farklı olabilir.
