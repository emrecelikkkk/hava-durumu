# Hava Durumu

**Uygulama:** https://emrecelikkkk.github.io/hava-durumu/

Telefona eklemek için adresi açın, tarayıcı menüsünden "Ana ekrana ekle"yi seçin.
`docs/index.html` dosyası tek başına da çalışır: indirip çift tıklayın. Kurulum, hesap ya da anahtar gerekmez.

## Nasıl çalışır
1. Yedi merkezin tahmini alınır: ECMWF, ICON, UKMO, Météo-France, GFS, GEM, JMA (Open-Meteo üzerinden).
2. En yakın METAR istasyonunun son 45 günü, o günler için verilmiş tahminlerle karşılaştırılır. Her modelin saat saat sapması çıkarılır, birlikte yanılan modellerin payı düşürülür.
3. İstasyonun son ölçümü ilk saatleri düzeltir (sıcaklık ve yağış).
4. Yağış olasılığı, gözlenen yağışa göre kalibre edilmiş formülden gelir.

Kaynak çökerse sıra: yedi model, üç model, MET Norway, cihazda saklı son tahmin (yaşı yazılarak).

Ölçülen isabet: [OLCUM.md](OLCUM.md)

## Geliştirme
Kaynak `src/` içindedir; `docs/` derleme çıktısıdır ve GitHub Pages tarafından yayımlanır.

    npm test                                       # hesap sınamaları
    npm run build && node test/browser.cjs         # tarayıcı sınamaları (Playwright gerekir)

Open-Meteo'nun ücretsiz API'si ticari olmayan kullanım içindir ve IP başına günlük kotası vardır.
