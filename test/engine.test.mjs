import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/engine.js';
import * as A from '../src/api.js';
const H = 3600, T0 = Math.floor(Date.UTC(2026, 5, 1) / 1000);
let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(6.283 * rnd());
function world(days, bias, sd) {
  const time = [], obs = new Map(), models = {};
  for (let i = 0; i < days * 24; i++) { const ts = T0 + i * H; time.push(ts); obs.set(ts, { t: 20 + 6 * Math.sin((i % 24 - 9) / 24 * 6.283), wind: 10 }); }
  for (const id in bias) { models[id] = {}; for (const L of E.LEADS) models[id]['t' + L] = time.map(ts => obs.get(ts).t + bias[id](ts / H % 24) + gauss() * sd[id]); }
  return { prev: { time, models }, obs, now: time.at(-1) };
}
const w = world(45, { ecmwf_ifs025: () => 2, icon_seamless: h => h > 12 ? -3 : 1, gfs_seamless: () => 0 }, { ecmwf_ifs025: .8, icon_seamless: 1, gfs_seamless: 2.5 });

test('sapma öğrenilir ve ağırlık iyi modele kayar', () => {
  const s = E.learn(w.prev, w.obs, w.now).t[1];
  assert.ok(Math.abs(s.ecmwf_ifs025.bias[6] - 2) < .5); assert.ok(s.icon_seamless.bias[18] < -2);
  assert.ok(s.gfs_seamless.mse > 3 * s.ecmwf_ifs025.mse);
});
test('geriye dönük sınama her tek modelden iyi', () => { const b = E.backtest(w.prev, w.obs, 1); assert.ok(b.mae < Math.min(...Object.values(b.models)), JSON.stringify(b)); });
test('geriye dönük sınama geleceği görmez', () => {
  const pairs = E.pairUp(w.prev, w.obs, 1).ecmwf_ifs025, cut = T0 + 20 * 86400, a = E.fitModel(pairs, cut), b = E.fitModel(pairs.map(p => p.ts > cut ? { ...p, e: 99 } : p), cut);
  assert.deepEqual(a, b);
});
test('bozuk model harmandan atılır, eksik model sorun çıkarmaz', () => {
  const b = E.blend({ ecmwf_ifs025: 20, icon_seamless: 20.5, gfs_seamless: 19.5, gem_seamless: 45, jma_seamless: null }, null, 0, 0);
  assert.ok(Math.abs(b.v - 20) < .6); assert.equal(b.w.gem_seamless, undefined); assert.equal(E.blend({ a: null }, null, 0), null);
});
test('gün doğumu: İstanbul 21 Haziran 05:32, 20:39', () => {
  const d = Date.UTC(2026, 5, 20, 21) / 1000, s = E.sunTimes(d, d + 86400, 41.01, 28.98), m = t => (t - d) / 60;
  assert.ok(Math.abs(m(s.rise) - 332) < 4, m(s.rise)); assert.ok(Math.abs(m(s.set) - 1239) < 4, m(s.set));
});
const mk = (over = {}) => { const time = [...Array(72)].map((_, i) => T0 + i * H), f = v => time.map(() => v); return { time, elev: 0, models: { ecmwf_ifs025: { t: f(20), rh: f(50), mm: f(0), cloud: f(10), wind: f(10), dir: f(350), code: f(0), ...over }, icon_seamless: { t: f(22), rh: f(50), mm: f(0), cloud: f(10), wind: f(10), dir: f(10), code: f(0) } } }; };
test('rüzgâr yönü 350 ve 10 derecenin ortası kuzeydir', () => { const r = E.buildHourly(mk(), { lat: 41, lon: 29, now: T0 })[0]; assert.ok(Math.min(r.dir, 360 - r.dir) < 5); assert.ok(r.pop < 5); assert.equal(r.kind, 'clear'); });
test('menzili biten model basamak yapmaz', () => {
  const fc = mk(); fc.models.icon_seamless.t = fc.models.icon_seamless.t.map((v, i) => i < 48 ? 28 : null);
  const r = E.buildHourly(fc, { lat: 41, lon: 29, now: T0 }); for (let i = 1; i < r.length; i++) assert.ok(Math.abs(r[i].t - r[i - 1].t) < .8, i);
});
test('anlık ölçüm düzeltmesi söner', () => { const r = E.buildHourly(mk(), { lat: 41, lon: 29, now: T0 + H }), n = E.nudge(r, { ts: T0 + H, t: r[1].t + 3 }, T0 + H, 1); assert.ok(Math.abs(n[1].t - r[1].t - 3) < .01); assert.ok(n[40].t - r[40].t < .01); });
test('METAR: eksik değer, 20/50 raporları saat başına çevrilir', () => {
  const l = A.parseObs('station,valid,tmpc,relh,sknt,gust,drct,mslp,wxcodes\nLTFM,2026-06-01 00:50,10.00,M,10,M,350,1015,-RA\nLTFM,2026-06-01 01:20,13.00,80,M,M,M,M,M\n');
  assert.equal(l.length, 2); assert.equal(l[0].rh, null); assert.ok(Math.abs(l[0].wind - 18.52) < .01); assert.ok(Math.abs(A.hourlyObs(l).get(T0 + H).t - 11) < 1e-9);
});
test('MET Norway yanıtı saatlik diziye çevrilir', () => {
  const e = (h, x) => ({ time: new Date((T0 + h * H) * 1000).toISOString(), data: { instant: { details: { air_temperature: 10 + h, relative_humidity: 50, wind_speed: 5, wind_from_direction: 90, cloud_area_fraction: 50, air_pressure_at_sea_level: 1010 } }, ...x } });
  const p = A.parseMetNo({ geometry: { coordinates: [29, 41, 30] }, properties: { timeseries: [e(0, { next_1_hours: { summary: { symbol_code: 'rain' }, details: { precipitation_amount: 1 } } }), e(1, { next_6_hours: { summary: { symbol_code: 'rain' }, details: { precipitation_amount: 6 } } }), e(7, {})] } });
  assert.equal(p.time.length, 8); assert.equal(p.models.metno.t[4], 14); assert.deepEqual(p.models.metno.mm.slice(1), [1, 1, 1, 1, 1, 1, 1]);
});
test('sunucu hatasında yeniden dener, 400 hatasında denemez', async () => {
  let n = 0; globalThis.fetch = async () => ++n < 3 ? { ok: false, status: 503 } : { ok: true, json: async () => 1 }; assert.equal(await A.request('x'), 1); assert.equal(n, 3);
  n = 0; globalThis.fetch = async () => (n++, { ok: false, status: 400 }); await assert.rejects(A.request('x')); assert.equal(n, 1);
});
test('yağış olasılığı oy sayısıyla artar, geçmiş yağmur bugüne yazılmaz', () => {
  const fc = mk(), rain = fc.time.map((_, i) => i < 7 ? 3 : 0); fc.models.gfs_seamless = structuredClone(fc.models.icon_seamless);
  fc.models.icon_seamless.mm = rain; const one = E.buildHourly(fc, { lat: 41, lon: 29, now: T0 })[3].pop; fc.models.ecmwf_ifs025.mm = fc.models.gfs_seamless.mm = rain;
  const all = E.buildHourly(fc, { lat: 41, lon: 29, now: T0 })[3]; assert.ok(all.pop > 75 && all.pop > one + 30); assert.equal(all.kind, 'rain');
  const key = ts => new Date(ts * 1000).toISOString().slice(0, 10), rows = E.buildHourly(fc, { lat: 41, lon: 29, now: T0 + 12 * H });
  assert.ok(E.buildDaily(rows, fc, key, T0)[0].pop > 90); assert.ok(E.buildDaily(rows, fc, key, T0 + 12 * H)[0].pop < 20);
});
test('ortak hatalı modeller birlikte tek model kadar sayılır, ağırlıklar toplamı 1', () => {
  const c = { a: { a: 1, b: 1, c: 0 }, b: { a: 1, b: 1, c: 0 }, c: { a: 0, b: 0, c: 1 } }, f = Object.fromEntries('abc'.split('').map(i => [i, { mse: 1, cov: c[i], bias: [] }])), w = E.weights(f, ['a', 'b', 'c']);
  assert.ok(w.c > w.a); assert.ok(Math.abs(w.a + w.b + w.c - 1) < 1e-9); assert.ok(Object.values(w).every(x => x >= 0));
});
test('istasyonda yağmur varsa ilk saatlerin olasılığı artar, sonra etkisi biter', () => {
  const r = E.buildHourly(mk(), { lat: 41, lon: 29, now: T0 + H }), wet = E.nudge(r, { ts: T0 + H, t: r[1].t, rain: true, snow: false }, T0 + H, 1), dry = E.nudge(r, { ts: T0 + H, t: r[1].t, rain: false }, T0 + H, 1);
  assert.ok(wet[2].pop > r[2].pop + 10 && dry[2].pop <= r[2].pop); assert.equal(wet[20].pop, r[20].pop);
});
test('yer listesi ve istasyonlar tutarlı', async () => {
  const { PROVINCES, DISTRICTS } = await import('../src/places.js'); assert.equal(PROVINCES.length, 81); assert.equal(DISTRICTS.length, 39);
  for (const p of [...PROVINCES, ...DISTRICTS]) assert.ok(p.lat > 35.8 && p.lat < 42.2 && p.lon > 25.6 && p.lon < 45, p.name);
  for (const d of DISTRICTS) assert.ok(A.distance(d.lat, d.lon, 41.01, 28.98) < 75, d.name);
  const n = A.nearStations(40.99, 29.03); assert.ok(n.length && n[0].km < 40);
});
test('yağış doğru saate yazılır: 14-15 arası yağmur 14:00 satırında', () => {
  const fc = mk(), rain = fc.time.map((_, i) => i === 15 ? 3 : 0); fc.models.gfs_seamless = structuredClone(fc.models.icon_seamless); for (const id in fc.models) fc.models[id].mm = rain;
  const r = E.buildHourly(fc, { lat: 41, lon: 29, now: T0 }); assert.ok(r[14].mm > 2 && r[15].mm < .01);
});
test('yakın istasyon yağış bildiriyorsa şu an yağışlı görünür', () => {
  const now = T0 + 5 * H + 1500, r = E.nudge(E.buildHourly(mk(), { lat: 41, lon: 29, now }), { ts: T0 + 5 * H + 1200, t: 20, rain: true, snow: false }, now, .8);
  assert.equal(r[5].kind, 'drizzle'); assert.notEqual(r[9].kind, 'drizzle');
});
test('yedek kaynak günün ortasında başlasa da bugün listede', () => {
  const fc = mk(), cut = 15; fc.time = fc.time.slice(cut); for (const m of Object.values(fc.models)) for (const k in m) m[k] = m[k].slice(cut);
  const key = ts => new Date(ts * 1000).toISOString().slice(0, 10), d = E.buildDaily(E.buildHourly(fc, { lat: 41, lon: 29, now: T0 + cut * H }), fc, key, T0 + cut * H); assert.equal(d[0].key, key(T0));
  assert.equal(d[0].part, true); assert.equal(d[1].part, false); // eksik gün ekranda "kalan saatler" diye yazılır
  const late = E.buildDaily(E.buildHourly(fc, { lat: 41, lon: 29, now: T0 + 21 * H }), fc, key, T0 + 21 * H); assert.equal(late[0].night, true); assert.equal(late[1].night, false);
});
test('kar: 0 derecede kar, 6 derecede yağmur; soğukta aynı oy daha yüksek olasılık', () => {
  const at = (t, code) => { const fc = mk(); fc.models.gfs_seamless = structuredClone(fc.models.icon_seamless); for (const m of Object.values(fc.models)) { m.t = m.t.map(() => t); m.mm = m.mm.map(() => .5); m.code = m.code.map(() => code); } return E.buildHourly(fc, { lat: 41, lon: 29, now: T0 })[3]; };
  assert.equal(at(0, 73).kind, 'snow'); assert.equal(at(-4, 61).kind, 'snow'); assert.equal(at(6, 73).kind, 'rain'); assert.ok(at(0, 73).pop > at(15, 61).pop);
  // -3.83 + 2.86 + 1.60 * kök(0,5) + 1.2 * (0.43 + 1.67) = 2.68 -> %94
  assert.equal(at(0, 73).pop, 94);
});
test('yolda buzlanma ve kar sınırı', () => {
  const row = (i, t, pop) => ({ ts: T0 + i * 3600, t, feels: t, pop, mm: 0, snowCm: 0, gust: 5, kind: 'cloudy', ice: 0 });
  const ice = rows => E.warnings(rows, T0).find(w => w.type === 'road');
  assert.equal(ice([row(0, 5, 80), row(4, 1, 0)]).ts, T0 + 4 * 3600); assert.equal(ice([row(0, 5, 80), row(8, 1, 0)]), undefined); assert.equal(ice([row(0, 5, 80), row(4, 3, 0)]), undefined);
  // 100 m'de 8,7 derece: 100 + 6,5 / 0,0065 = 1100 m
  const s = E.snowLine([row(0, 2, 0), row(1, 8.7, 90)], 100, T0); assert.equal(Math.round(s.lo), 800); assert.equal(Math.round(s.hi), 1400); assert.equal(s.here, 'rain');
  assert.equal(E.snowLine([row(0, 2, 0)], 100, T0), null); assert.equal(E.snowLine([row(0, -2, 90)], 900, T0).here, 'snow');
});
test('yedek kaynak: karla karışık yağmur donan yağmur sayılmaz, soğukta kar, hamle yoksa boş', () => {
  const now = Math.floor(Date.now() / 3600e3) * 3600, e = (i, c, sym) => ({ time: new Date((now + i * 3600) * 1000).toISOString(), data: { instant: { details: { air_temperature: c, relative_humidity: 90, wind_speed: 3, cloud_area_fraction: 100, air_pressure_at_sea_level: 1010, wind_from_direction: 90 } }, next_1_hours: { summary: { symbol_code: sym }, details: { precipitation_amount: 1, probability_of_precipitation: 90 } } } });
  const run = (c, sym) => { const fc = A.parseMetNo({ geometry: { coordinates: [41, 40, 1800] }, properties: { timeseries: [...Array(30)].map((_, i) => e(i, c, sym)) } }); return E.buildHourly(fc, { lat: 40, lon: 41, now }); };
  const warm = run(2.5, 'sleet'); assert.equal(E.warnings(warm, now).some(w => w.type === 'ice'), false);
  const cold = run(-2, 'cloudy'); assert.equal(cold[3].kind, 'snow'); assert.ok(cold[3].snowCm > 0.5); assert.equal(cold[3].gust, null);
});
test('görüş, sis ve bulut: ölçüme uyar ve birbiriyle çelişmez', () => {
  const now = T0 + 5 * 3600 + 60, fc = mk(); for (const m of Object.values(fc.models)) { m.rh = m.t.map(() => 80); m.vis = m.t.map(() => 24000); m.mm = m.t.map(() => 0); m.cloud = m.t.map(() => 10); m.code = m.t.map(() => 1); }
  const rows = E.buildHourly(fc, { lat: 41, lon: 29, now }), cur = l => l.find(r => r.ts <= now && now < r.ts + 3600), ob = x => ({ ts: now - 900, t: cur(rows).t, rain: false, snow: false, cloud: 100, ...x });
  assert.equal(cur(rows).vis, 10000); assert.notEqual(cur(rows).kind, 'fog');
  const mist = E.nudge(rows, ob({ vis: 2300, near: 1 }), now, 1); assert.equal(cur(mist).vis, 2300); assert.equal(cur(mist).kind, 'cloudy'); assert.ok(mist.find(r => r.ts > now).vis < 5000);
  const fog = E.nudge(rows, ob({ vis: 400, near: 1 }), now, 1); assert.equal(cur(fog).kind, 'fog'); assert.ok(E.warnings(fog, now).some(w => w.type === 'fog'));
  const away = E.nudge(rows, ob({ vis: 400, near: 0.05 }), now, 1); assert.notEqual(cur(away).kind, 'fog');
  for (const r of [...rows, ...mist, ...fog]) assert.equal(r.kind === 'fog' && r.vis >= 1000, false);
});
test('METAR görüşü ve bulutu okunur', () => {
  const l = A.parseObs('station,valid,tmpc,relh,sknt,gust,drct,mslp,wxcodes,vsby,skyc1,skyc2,skyc3,skyc4\nX,2026-12-29 03:20,2,98,2,M,90,1015,BR,1.43,SCT,OVC,M,M\nX,2026-12-29 03:50,2,98,2,M,90,1015,M,6.21,M,M,M,M');
  assert.equal(l[0].vis, 2300); assert.equal(l[0].cloud, 100); assert.equal(l[1].vis, 10000); assert.equal(l[1].cloud, 0);
});
test('kıyafet ekrandaki dereceyle uyumlu', async () => {
  const { outfit } = await import('../src/scene.js'), f = (t, kind = 'cloudy') => outfit({ t, kind, day: true, wind: 5, gust: 5 }).fit;
  assert.equal(f(7.6), 'jacket'); assert.equal(f(7.4), 'winter'); assert.equal(f(14.6), 'sweat'); assert.equal(f(22.4), 'sweat'); assert.equal(f(22.6), 'summer'); assert.equal(f(12, 'rain'), 'rain'); assert.equal(f(12, 'snow'), 'winter');
});
test('tahmin ölçümden sonra başlasa da istasyon ölçümü kullanılır', () => {
  const row = i => ({ ts: T0 + i * 3600, t: 8, lo: 6, hi: 10, rh: 90, wind: 5, gust: 10, pop: 5, mm: 0, snowCm: 0, snowy: 0, ice: 0, thunder: 0, cloud: 80, day: true, sight: { l: [-4, -3, -2, -1, 0], q: 0 }, seen: null });
  const now = T0 + 1300, r = E.nudge([0, 1, 2, 3].map(row), { ts: T0 - 600, t: 5, vis: 550, cloud: 100, rain: false, snow: false, near: 1 }, now, 1);
  assert.ok(r[0].t < 6, String(r[0].t)); assert.equal(r[0].vis, 550); assert.equal(r[0].kind, 'fog');
});
test('istasyon düz yağmur ölçüyorsa karla karışık denmez', () => {
  const row = i => ({ ts: T0 + i * 3600, t: 2.8, lo: 1, hi: 4, rh: 95, wind: 5, gust: 10, pop: 90, mm: 1, snowCm: 0, snowy: 0.4, ice: 0, thunder: 0, cloud: 100, day: true, sight: null, seen: null });
  const f = rain => E.nudge([0, 1, 2].map(row), { ts: T0, t: 2.8, vis: 6000, cloud: 100, rain, snow: false, near: 1 }, T0 + 600, 1)[0].kind;
  assert.equal(f(true), 'rain'); assert.equal(f(null), 'sleet');
});
test('şu an: yakın taze istasyon kuru diyorsa yağış yazılmaz, yağış diyorsa yazılır', () => {
  const row = i => ({ ts: T0 + i * 3600, t: 9, lo: 7, hi: 11, rh: 85, wind: 5, gust: 10, pop: 85, wetAt: 35, mm: 1, snowCm: 0, snowy: 0, ice: 0, thunder: 0, cloud: 100, day: true, sight: null, seen: null });
  const f = (rain, pop, km, age = 1200) => E.nudge([0, 1, 2].map(i => ({ ...row(i), pop })), { ts: T0 + 600 - age, t: 9, vis: 10000, cloud: 100, rain, snow: false, near: 1 }, T0 + 600, E.transferFactor(km, 0));
  assert.equal(f(false, 85, 5)[0].kind, 'cloudy'); assert.equal(f(false, 95, 5)[1].kind, 'rain'); // sonraki saatte beklenen yağış silinmez
  assert.equal(f(true, 3, 5)[0].kind, 'rain'); assert.equal(f(true, 3, 5, 3000)[0].kind, 'rain'); assert.equal(f(true, 3, 5, 5400)[0].kind, 'cloudy'); // 1 saatlik rapor geçerli, 1,5 saatlik değil
  assert.equal(f(false, 95, 100)[0].kind, 'rain'); // uzak istasyon karar vermez
});
test('istasyonlar doğru yerde: Ordu, Hakkâri, Bingöl, Şırnak, Ağrı', async () => {
  const { nearStations } = await import('../src/api.js'), id = (la, lo) => nearStations(la, lo)[0]?.id;
  assert.equal(id(40.98, 37.88), 'LTCB'); assert.equal(id(37.57, 43.74), 'LTCW'); assert.equal(id(38.88, 40.5), 'LTCU'); assert.equal(id(37.33, 42.19), 'LTCV'); assert.equal(id(39.72, 43.05), 'LTCO');
  for (const [la, lo] of [[41.02, 40.52], [40.46, 39.48], [40.26, 40.22], [41.0, 39.72]]) assert.match(id(la, lo), /^LT|^UG/); // Rize, Gümüşhane, Bayburt, Trabzon
});
test('günlük uçlar saatlik değerlerin dışına taşar, don uyarısı aynı değeri kullanır', () => {
  const row = i => ({ ts: T0 + i * 3600, t: 5.5 + 5 * Math.cos((i - 14) / 24 * 2 * Math.PI), lo: 0, hi: 12, sd: 1, feels: 5, pop: 0, mm: 0, snowCm: 0, cloud: 10, wind: 5, gust: 9, vis: 10000, kind: 'clear', day: i % 24 > 6 && i % 24 < 18, elev: 1, uv: 1, ice: 0 });
  const rows = [...Array(48)].map((_, i) => row(i)), key = ts => new Date(ts * 1000).toISOString().slice(0, 10), d = E.buildDaily(rows, { time: rows.map(r => r.ts), models: {} }, key, T0);
  assert.ok(d[1].max > 10.5 && d[1].max < 11.2); assert.ok(d[1].min < 0 && d[1].min > -2, String(d[1].min));
  const w = E.warnings(rows, T0, d).find(x => x.type === 'frost'); assert.equal(w.v, Math.min(d[0].min, d[1].min)); assert.ok(!E.warnings(rows, T0).some(x => x.type === 'frost'));
  assert.equal(E.warnings(rows, T0, [...d, { ts: T0 + 47 * 3600, minAt: T0 + 60 * 3600, min: -9 }]).find(x => x.type === 'frost').v, -9); // son günün soğuğu 48. saatten sonra da olsa listeyle aynı
});
