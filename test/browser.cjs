// Tarayıcı sınaması. Ağ taklit edilir; kaynaklar tek tek bozulur. Kullanım: node test/browser.cjs [ekran görüntüsü klasörü]
const { chromium } = require('playwright'), path = require('path'), assert = require('assert');
const shots = process.argv[2], file = 'file://' + path.resolve(__dirname, '../docs/index.html'), H = 3600;
const truth = ts => 11 + 5 * Math.sin((ts / H % 24 - 6) / 24 * 6.283) + 3 * Math.sin(ts / 86400 / 2.3);
const off = { ecmwf_ifs025: .8, icon_seamless: -1, ukmo_seamless: .5, meteofrance_seamless: 1.4, gfs_seamless: -2, gem_seamless: 2.2, jma_seamless: -1.6 };
const noise = (ts, k) => { const x = Math.sin(ts / 3600 * 12.9 + k * 78.2) * 43758.5; return (x - Math.floor(x) - .5) * 2; };
function om(u, prev) {
  const ids = u.searchParams.get('models').split(','), vars = u.searchParams.get('hourly').split(','), pd = +u.searchParams.get('past_days'), fd = +u.searchParams.get('forecast_days');
  const t0 = Math.floor(Date.now() / 864e5) * 86400 - pd * 86400, time = [...Array((pd + fd) * 24)].map((_, i) => t0 + i * H), hourly = { time };
  ids.forEach((id, k) => vars.forEach(v => { hourly[v + '_' + id] = time.map(ts => {
    const wet = Math.sin(ts / 86400 * 2.1 + 1) > .55, o = off[id] ?? 0;
    if (v.startsWith('temperature')) return truth(ts) + o + noise(ts, k) * (1 + k * .15); if (v.startsWith('wind_speed')) return 14 + 8 * Math.sin(ts / 40000) + o;
    return { relative_humidity_2m: 70, precipitation: wet ? 1.2 + noise(ts, 1) : 0, snowfall: 0, cloud_cover: wet ? 95 : 50 + 45 * Math.sin(ts / 30000), wind_gusts_10m: 70, wind_direction_10m: 220, pressure_msl: 1012, visibility: 24000, uv_index: 3, precipitation_probability: wet ? 80 : 5, weather_code: wet ? 61 : 2 }[v];
  }); })); return { elevation: 80, hourly };
}
function csv(foggy) { const n = Date.now() / 1000, l = ['station,valid,tmpc,relh,sknt,gust,drct,mslp,wxcodes,vsby,skyc1,skyc2,skyc3,skyc4']; for (let ts = Math.floor(n / 1800) * 1800 - 45 * 86400; ts < n; ts += 1800) l.push(`X,${new Date(ts * 1000).toISOString().slice(0, 16).replace('T', ' ')},${truth(ts).toFixed(1)},${foggy ? 98 : 70},8,M,220,1012,${foggy ? 'BR' : 'M'},${foggy ? 1.43 : 6.21},${foggy ? 'OVC' : 'FEW'},M,M,M`); return l.join('\n'); }
function met() { const t0 = Math.floor(Date.now() / 36e5) * 36e5; return { geometry: { coordinates: [29, 41, 60] }, properties: { timeseries: [...Array(90)].map((_, i) => ({ time: new Date(t0 + i * 36e5).toISOString(), data: { instant: { details: { air_temperature: truth(t0 / 1000 + i * H), relative_humidity: 60, wind_speed: 4, wind_from_direction: 90, cloud_area_fraction: 40, air_pressure_at_sea_level: 1011 } }, next_1_hours: { summary: { symbol_code: 'cloudy' }, details: { precipitation_amount: 0 } } } })) } }; }
async function open(b, broken = [], opt = {}) {
  const c = await b.newContext({ viewport: { width: 1280, height: 860 }, locale: 'tr-TR', timezoneId: 'Europe/Istanbul', ...opt }), p = await c.newPage(); p.errors = []; p.broken = broken; p.foggy = opt.foggy;
  p.on('pageerror', e => p.errors.push(e.message));
  await p.route(/^https?:/, r => {
    const u = new URL(r.request().url()), host = u.hostname, name = { 'api.open-meteo.com': 'om', 'previous-runs-api.open-meteo.com': 'prev', 'geocoding-api.open-meteo.com': 'geo', 'air-quality-api.open-meteo.com': 'air', 'api.met.no': 'met', 'iem.weather.im': 'obs', 'mesonet.agron.iastate.edu': 'obs' }[host];
    if (p.broken.includes(name) || p.broken.includes(host) || !name) return r.abort(); if (p.broken.includes(name + ':hang')) return;
    if (p.broken.includes(name + ':junk')) return r.fulfill({ json: { reason: 'x' }, headers: { 'access-control-allow-origin': '*' } });
    const h = { 'access-control-allow-origin': '*' };
    if (u.pathname.endsWith('currents.json')) { const at = m => new Date(Date.now() - m * 6e4).toISOString(), o = (station, c, m = 10, x = {}) => ({ station, tmpf: c * 1.8 + 32, utc_valid: at(m), sknt: 10, gust: null, wxcodes: null, ...x });
      return r.fulfill({ headers: h, json: { data: [o('LTBA', 9, 10, { vsby: 1.43, wxcodes: 'BR', skyc1: 'OVC', skyc2: null, skyc3: null, skyc4: null }), o('LTFM', 8, 10, { wxcodes: '-SHRA' }), o('LTFJ', 7), o('LTAC', 2, 10, { wxcodes: '-SN' }), o('LTAI', 15), o('LTBJ', 12, 10, { gust: 40 }), o('LTCE', -30, 200), o('LTBR', 49)] } }); }
    if (name === 'obs' && p.broken.includes('arsiv')) return r.fulfill({ status: 429, headers: h, body: '' });
    if (name === 'obs') return r.fulfill({ body: csv(p.foggy), headers: h });
    r.fulfill({ headers: h, json: name === 'om' || name === 'prev' ? om(u) : name === 'met' ? met() : name === 'air' ? { current: { european_aqi: 38, pm2_5: 14 } } : { results: [{ name: 'Bodrum', country_code: 'TR', population: 35795, admin1: 'Muğla', country: 'Türkiye', latitude: 37.03, longitude: 27.43, timezone: 'Europe/Istanbul' }, { name: '<img src=x onerror=boom()>', country: 'X', latitude: 1, longitude: 1, timezone: 'UTC' }] } });
  });
  await p.goto(file); return p;
}
(async () => {
  const b = await chromium.launch(), jobs = [], T = (n, f) => { jobs.push((async () => { try { await f(); console.log('ok', n); } catch (e) { console.log('HATA', n, e.message); process.exitCode = 1; } })()); };
  const has = (p, s, t = 30000) => p.waitForFunction(s => document.body.innerText.includes(s), s, { timeout: t });
  T('normal akış', async () => {
    const p = await open(b); await has(p, 'Tahmin geçmişte ne kadar tuttu?'); await has(p, 'Hava kalitesi');
    assert.equal(await p.locator('#live, #work').count(), 0); { const a = await p.locator('#ahead p').allInnerTexts(); assert.equal(a.length, 3); assert.match(a[0], /^Yarın/); for (const x of a) assert.match(x, /° \/ [\s\S]*(%\d+|Yağış beklenmiyor)/); }
    assert.equal(await p.locator('#daylist details').count(), 10); assert.equal(await p.locator('.hour').count() >= 49, true); assert.deepEqual(p.errors, []);
    if (shots) await p.screenshot({ path: shots + '/genis.png', fullPage: true });
    await p.locator('#scrub').focus(); for (let i = 0; i < 6; i++) await p.keyboard.press('ArrowRight'); assert.notEqual(await p.innerText('#when'), 'Şu an');
    await p.fill('#q', 'bodr'); await has(p, 'Muğla'); assert.equal(await p.locator('#found img').count(), 0); await p.keyboard.press('Enter'); await p.waitForFunction(() => document.querySelector('h1').textContent === 'Bodrum' && document.querySelector('#temp').textContent !== '–');
    await p.click('#save'); await p.click('#unit'); await p.reload(); await p.waitForFunction(() => document.querySelector('h1').textContent === 'Bodrum' && document.querySelector('#temp').textContent !== '–'); assert.equal(await p.innerText('#unit'), '°F'); assert.equal(await p.locator('#saved button').count(), 1); assert.deepEqual(p.errors, []);
  });
  for (const [w, scheme] of [[390, 'light'], [360, 'dark']]) T(`telefon ${w}px ${scheme}`, async () => {
    const p = await open(b, [], { viewport: { width: w, height: 844 }, colorScheme: scheme, hasTouch: true }); await has(p, 'Tahmin geçmişte ne kadar tuttu?'); await p.locator('summary').nth(1).click();
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false); if (shots) await p.screenshot({ path: `${shots}/tel${w}.png`, fullPage: true }); assert.deepEqual(p.errors, []);
  });
  T('istasyon ve hava kalitesi yok: tahmin yine gelir', async () => { const p = await open(b, ['obs', 'prev', 'air']); await has(p, 'isabet ölçülemedi'); assert.deepEqual(p.errors, []); });
  for (const h of ['iem.weather.im', 'mesonet.agron.iastate.edu']) T(`istasyon adresi kapalı (${h}): öbüründen alınır`, async () => { const p = await open(b, [h]); await has(p, 'Tahmin geçmişte ne kadar tuttu?'); await has(p, 'ölçümü:'); assert.deepEqual(p.errors, []); });
  T('geçmiş tahmin kotası dolu: istasyon ölçümü yine kullanılır', async () => { const p = await open(b, ['prev']); await has(p, 'istasyonu '); await has(p, 'isabet ölçülemedi'); assert.deepEqual(p.errors, []); });
  T('ana kaynak bozuk: Norveç yedeği', async () => { const p = await open(b, ['om:junk']); await has(p, 'yedek kaynak'); assert.match(await p.innerText('#alerts'), /hamlesi verisi eksik/); assert.deepEqual(p.errors, []); });
  T('hepsi çöker: son tahmin, sonra kendiliğinden toparlanma', async () => {
    const p = await open(b); await has(p, 'güncellendi'); p.broken = ['om', 'met', 'obs', 'prev', 'air']; await p.click('#again'); await has(p, 'Bağlantı kurulamadı'); assert.match(await p.innerText('#alerts'), /güncel değil/); assert.doesNotMatch(await p.innerText('#alerts'), /görünmüyor/); assert.notEqual(await p.innerText('#temp'), '–');
    p.broken = []; await p.evaluate(() => dispatchEvent(new Event('online'))); await p.waitForFunction(() => /güncellendi/.test(document.querySelector('#status').innerText)); assert.deepEqual(p.errors, []);
  });
  T('ana kaynak takılı: 7 saniyede yedek görünür', async () => { const p = await open(b, ['om:hang']); await p.waitForFunction(() => /^[−\d]+°$/.test(document.querySelector('#temp').textContent), null, { timeout: 7000 }); assert.match(await p.innerText('#daylist'), /Bugün/);
    p.broken = ['om', 'met', 'obs', 'prev', 'air']; await p.reload(); await has(p, 'güncellendi', 7000); assert.match(await p.innerText('#temp'), /\d+°/); // geçici tahmin de saklanır
    assert.deepEqual(p.errors, []); });
  T('istasyon 2,3 km pus ölçüyor: ekran çelişmez', async () => {
    const p = await open(b, [], { foggy: true }); await has(p, 'Tahmin geçmişte ne kadar tuttu?'); const t = await p.innerText('#facts');
    assert.match(t, /Görüş mesafesi[\s\S]*ölçümü: 2,3 km/); if (/10 km üstü\s/.test(t.split('Görüş mesafesi')[1].slice(0, 20))) assert.doesNotMatch(await p.innerText('#cond'), /Sis|pus/); assert.deepEqual(p.errors, []);
  });
  T('istasyon arşivi dolu: anlık ölçüm yine kullanılır', async () => { const p = await open(b, ['arsiv']); await has(p, 'ölçümü: 2,3 km'); assert.deepEqual(p.errors, []); });
  T('konum izlenir: açılışta yenilenir, alınamazsa söylenir', async () => {
    const p = await open(b, [], { permissions: ['geolocation'], geolocation: { latitude: 36.99, longitude: 35.33 } }); await has(p, 'güncellendi'); await p.click('#locate'); await p.waitForFunction(() => document.querySelector('h1').textContent === 'Konumum, Adana'); await has(p, 'güncellendi');
    await p.context().setGeolocation({ latitude: 40.6, longitude: 43.1 }); await p.reload(); await p.waitForFunction(() => document.querySelector('h1').textContent === 'Konumum, Kars'); await has(p, 'güncellendi');
    await p.context().clearPermissions(); await p.reload(); await has(p, 'Konumunuz şu an alınamadı'); assert.equal(await p.innerText('h1'), 'Konumum, Kars');
    await p.fill('#q', 'ankara'); await p.waitForTimeout(400); await p.keyboard.press('Enter'); await p.waitForFunction(() => document.querySelector('h1').textContent === 'Ankara'); await p.reload(); await has(p, 'güncellendi'); assert.equal(await p.innerText('h1'), 'Ankara'); assert.deepEqual(p.errors, []);
  });
  T('hiç veri yok: açık hata iletisi', async () => { const p = await open(b, ['om', 'met', 'obs', 'prev', 'air']); await has(p, 'ulaşılamadı'); assert.match(await p.innerText('#official'), /MeteoUyarı/); await p.click('#unit'); assert.deepEqual(p.errors, []); });
  T('arka planda uyuyup internetsiz açılır: ekran o anki saate geçer', async () => {
    const p = await open(b); await has(p, 'Hava kalitesi'); await p.locator('#scrub').focus(); await p.keyboard.press('ArrowRight'); const first = () => p.innerText('.hour >> nth=1'), old = await first();
    p.broken = ['om:hang', 'met:hang', 'obs:hang', 'prev:hang', 'air:hang']; await p.clock.setSystemTime(Date.now() + 20 * 36e5); await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForTimeout(200);
    assert.notEqual(await first(), old); assert.equal(await p.innerText('#when'), 'Şu an'); assert.match(await p.locator('#ahead b').first().innerText(), /Yarın/); assert.deepEqual(p.errors, []);
  });
  T('yolda çekmeyen yer: yakındaki son tahmin görünür', async () => {
    const all = ['om', 'met', 'obs', 'prev', 'air'], p = await open(b, [], { permissions: ['geolocation'], geolocation: { latitude: 41.02, longitude: 28.68 } }); await p.click('#locate'); await has(p, 'Konumum'); await has(p, 'Hava kalitesi');
    await p.context().setGeolocation({ latitude: 41.05, longitude: 28.70 }); p.broken = all.map(x => x + ':hang'); await p.reload(); await p.waitForFunction(() => /\d°/.test(document.querySelector('#temp').textContent), null, { timeout: 4000 }); await has(p, 'Yenileniyor'); // hiç yanıt gelmiyor
    p.broken = all; await p.reload(); await has(p, 'Bağlantı kurulamadı'); assert.match(await p.innerText('#temp'), /\d°/);
    await p.context().setGeolocation({ latitude: 40.6, longitude: 43.1 }); await p.reload(); await has(p, 'ulaşılamadı'); assert.equal(await p.innerText('#temp'), '–'); assert.deepEqual(p.errors, []); // uzaktaki yere başka yerin tahmini verilmez
  });
  await Promise.all(jobs); await b.close();
})();
