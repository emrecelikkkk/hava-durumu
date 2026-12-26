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

Saatlik yağış olasılığı (1 gün önceden, görülmeyen istasyonlar): Brier beceri puanı 0,31; modellerin ham oy oranı 0,16. "%18" denince %24, "%40" denince %36, "%61" denince %53, "%76" denince %72 yağış görüldü.
İstasyonun o anki yağış bilgisi eklenince 1 saat sonrası için 0,48.

## Sınırlar
- Yalnızca sonbahar verisi. Kış ve yaz ölçülmedi; uygulama her yer için son 45 günden kendi ölçümünü yapıp gösterir.
- İstasyondan uzaklaştıkça ya da yükseklik farkı büyüdükçe düzeltme bilerek zayıflatılır; o noktadaki hata daha yüksek olabilir.
- Rüzgâr, bulut, kar ve 5 günden ötesi bu çalışmada sınanmadı.
