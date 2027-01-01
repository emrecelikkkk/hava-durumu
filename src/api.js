// Ağ katmanı: her kaynak ayrı ayrı zaman aşımı, yeniden deneme ve önbellekle korunur.
import { MODELS, LEADS, clean, learn, backtest, buildHourly, buildDaily, nudge, transferFactor, dimness } from './engine.js';
import { STATIONS } from './stations.js';

const HOUR = 3600, DAY = 86400;
const HOSTS = { fc: 'https://api.open-meteo.com/v1/forecast', prev: 'https://previous-runs-api.open-meteo.com/v1/forecast',
  geo: 'https://geocoding-api.open-meteo.com/v1/search', air: 'https://air-quality-api.open-meteo.com/v1/air-quality',
  met: 'https://api.met.no/weatherapi/locationforecast/2.0/complete', obs: '/cgi-bin/request/asos.py', live: '/api/1/currents.json?network=TR__ASOS' };
// İstasyon arşivi 2027 başında yeni adrese taşınıyor; eski adres tarayıcıya kapalı bir yönlendirme veriyor. Biri yanıt vermezse öbürü denenir.
const IEM = ['https://iem.weather.im', 'https://mesonet.agron.iastate.edu'];
const fromStations = (path, o) => request(IEM[0] + path, o).catch(e => { if (e.status === 429) throw e; return request(IEM[1] + path, { ...o, tries: 1 }); });
const VARS = { t: 'temperature_2m', rh: 'relative_humidity_2m', mm: 'precipitation', snow: 'snowfall', cloud: 'cloud_cover', wind: 'wind_speed_10m',
  gust: 'wind_gusts_10m', dir: 'wind_direction_10m', press: 'pressure_msl', vis: 'visibility', uv: 'uv_index', pp: 'precipitation_probability', code: 'weather_code' };

/* ---------- Önbellek ---------- */
const PREFIX = 'hava1:';
export const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(PREFIX + k)); } catch { return null; } },
  set(k, v) {
    const s = JSON.stringify(v);
    for (let i = 0; i < 6; i++) {
      try { localStorage.setItem(PREFIX + k, s); return true; } catch { if (!this.evict()) return false; }
    }
    return false;
  },
  evict() { // yer dolarsa en eski tahmin önbelleğini sil; kayıtlı yerlere dokunma
    try {
      const c = Object.keys(localStorage).filter(k => k.startsWith(PREFIX + 'c:')).map(k => [k, JSON.parse(localStorage.getItem(k))?.at ?? 0]).sort((a, b) => a[1] - b[1]);
      if (!c.length) return false;
      localStorage.removeItem(c[0][0]); return true;
    } catch { return false; }
  },
};
const cached = (k, maxAge) => { const c = store.get('c:' + k); return c && Date.now() / 1000 - c.at < maxAge ? c : null; };
const keep = (k, v) => { store.set('c:' + k, { at: Date.now() / 1000, v }); return v; };

/* ---------- İstek ---------- */
const sleep = ms => new Promise(r => setTimeout(r, ms));
export async function request(url, { timeout = 12000, tries = 3, as = 'json', wait429 = 0 } = {}) {
  let err;
  for (let i = 0; i < tries; i++) {
    if (i) await sleep(600 * 2 ** (i - 1) + Math.random() * 400);
    const c = new AbortController(), t = setTimeout(() => c.abort(), timeout);
    try {
      const r = await fetch(url, { signal: c.signal, referrerPolicy: 'no-referrer' });
      if (r.ok) return await r[as]();
      if (r.status === 429 && wait429) await sleep(wait429);
      err = Object.assign(new Error('HTTP ' + r.status), { status: r.status });
      if (r.status >= 400 && r.status < 500 && r.status !== 408 && !(r.status === 429 && wait429)) break; // istek hatalı ya da kota doluysa tekrar etmek boşuna
    } catch (e) { err = e; } finally { clearTimeout(t); }
  }
  throw err;
}
const q = (base, o) => base + '?' + Object.entries(o).map(([k, v]) => k + '=' + encodeURIComponent(v).replace(/%2C/g, ',')).join('&');

/* ---------- Tahmin ---------- */
export function parseModels(j, ids) {
  const h = j?.hourly;
  if (!Array.isArray(h?.time)) throw new Error('Beklenmeyen yanıt');
  const models = {};
  for (const id of ids) {
    const m = {};
    for (const k in VARS) { const a = h[VARS[k] + '_' + id] ?? (ids.length === 1 ? h[VARS[k]] : undefined); if (Array.isArray(a)) m[k] = a.map(v => clean(k, v)); }
    if (m.t?.filter(v => v !== null).length >= 24) models[id] = m;
  }
  if (!Object.keys(models).length) throw new Error('Yanıtta sıcaklık yok');
  return { time: h.time, models, elev: j.elevation ?? 0 };
}
export async function openMeteo(lat, lon, ids = MODELS.map(m => m.id)) {
  const j = await request(q(HOSTS.fc, { latitude: lat, longitude: lon, hourly: Object.values(VARS).join(','), models: ids.join(','), past_days: 1, forecast_days: 12, timeformat: 'unixtime', timezone: 'GMT' }));
  return parseModels(j, ids);
}
// 68: karla karışık yağmur. Donan yağmur (66) değildir; MET Norway donan yağmuru ayrıca bildirmez.
const SYMBOL = s => /thunder/.test(s) ? 95 : /snow/.test(s) ? 73 : /sleet/.test(s) ? 68 : /rain/.test(s) ? 61 : /fog/.test(s) ? 45 : 0;
export function parseMetNo(j) {
  const s = j?.properties?.timeseries;
  if (!s?.length) throw new Error('Beklenmeyen yanıt');
  const t0 = Date.parse(s[0].time) / 1000, t1 = Date.parse(s.at(-1).time) / 1000, time = [];
  for (let t = t0; t <= t1; t += HOUR) time.push(t);
  const m = Object.fromEntries(Object.keys(VARS).map(k => [k, time.map(() => null)]));
  const conv = { t: d => d.air_temperature, rh: d => d.relative_humidity, cloud: d => d.cloud_area_fraction, wind: d => d.wind_speed * 3.6, gust: d => d.wind_speed_of_gust * 3.6,
    press: d => d.air_pressure_at_sea_level, uv: d => d.ultraviolet_index_clear_sky, dir: d => d.wind_from_direction };
  s.forEach((e, n) => {
    const i = (Date.parse(e.time) / 1000 - t0) / HOUR, d = e.data.instant.details;
    for (const k in conv) m[k][i] = clean(k, conv[k](d));
    const one = e.data.next_1_hours, blk = one ?? e.data.next_6_hours;
    if (!blk) return;
    const len = one ? 1 : Math.min(6, s[n + 1] ? (Date.parse(s[n + 1].time) - Date.parse(e.time)) / 36e5 : 6);
    for (let o = 1; o <= len; o++) if (i + o < time.length) { // Open-Meteo gibi: değer, saatin öncesindeki yağış
      m.mm[i + o] = clean('mm', (blk.details?.precipitation_amount ?? 0) / (one ? 1 : 6));
      m.pp[i + o] = clean('pp', blk.details?.probability_of_precipitation); m.code[i + o] = SYMBOL(blk.summary?.symbol_code ?? '');
    }
  });
  for (const k in conv) { // 6 saatlik adımları doğrusal doldur (yön hariç: en yakın değer)
    const a = m[k]; let p = -1;
    for (let i = 0; i < a.length; i++) if (a[i] !== null) { if (p >= 0 && i - p <= 6) for (let x = p + 1; x < i; x++) a[x] = k === 'dir' ? a[x - p < i - x ? p : i] : a[p] + (a[i] - a[p]) * (x - p) / (i - p); p = i; }
  }
  return { time, models: { metno: m }, elev: j.geometry?.coordinates?.[2] ?? 0 };
}
export const metNo = async (lat, lon) => parseMetNo(await request(q(HOSTS.met, { lat: lat.toFixed(4), lon: lon.toFixed(4) })));

/* ---------- İstasyon ölçümleri ve geçmiş tahminler ---------- */
export function distance(a, b, c, d) {
  const r = Math.PI / 180, x = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
}
export function nearStations(lat, lon, n = 3, maxKm = 120) {
  return STATIONS.filter(s => Math.abs(s[2] - lat) < 1.2).map(([id, name, la, lo, elev]) => ({ id, name, lat: la, lon: lo, elev, km: distance(lat, lon, la, lo) }))
    .filter(s => s.km <= maxKm).sort((a, b) => a.km - b.km).slice(0, n);
}
// METAR görüşü mil olarak gelir ve 10 km'de kesilir; bulut bildirimi en kapalı katmandan yüzdeye çevrilir.
const seenMetres = mi => typeof mi === 'number' && mi >= 0 ? (mi >= 6.1 ? 10000 : Math.round(mi * 16.09344) * 100) : null;
const skyCover = l => l.includes(undefined) ? null : l.some(x => x === 'OVC' || x === 'VV') ? 100 : l.includes('BKN') ? 75 : l.includes('SCT') ? 44 : l.includes('FEW') ? 19 : 0;
export function parseObs(csv) {
  const lines = csv.trim().split('\n'), head = lines[0].split(','), col = n => head.indexOf(n), list = [];
  if (col('valid') < 0) throw new Error('Beklenmeyen ölçüm yanıtı');
  for (const l of lines.slice(1)) {
    const c = l.split(','), num = n => { const s = c[col(n)]; return s === undefined || s === 'M' || s === '' || s === 'T' ? null : Number(s); };
    const ts = Date.parse(c[col('valid')].replace(' ', 'T') + 'Z') / 1000, kt = v => v === null ? null : v * 1.852;
    if (!ts) continue;
    const wx = c[col('wxcodes')] ?? '';
    list.push({ ts, t: clean('t', num('tmpc')), rh: clean('rh', num('relh')), wind: clean('wind', kt(num('sknt'))), gust: clean('gust', kt(num('gust'))), dir: clean('dir', num('drct')), press: clean('press', num('mslp')), rain: /RA|SN|DZ|GR|GS|PL|UP/.test(wx) && !/^VC/.test(wx), snow: /SN/.test(wx) && !/^VC/.test(wx),
      vis: seenMetres(num('vsby')), cloud: skyCover([1, 2, 3, 4].map(n => c[col('skyc' + n)])) });
    const o = list.at(-1); if (o.cloud === 0 && o.rain) o.cloud = null; // yağış varken bulut alanı boşsa bildirilmemiş demektir
  }
  return list.sort((a, b) => a.ts - b.ts);
}
// Raporlar saat başında gelmez; her saat başı değeri iki yanındaki raporlardan ara değerle bulunur.
export function hourlyObs(list) {
  const out = new Map();
  for (const key of ['t', 'wind']) {
    const a = list.filter(o => o[key] !== null).filter((o, i, s) => key !== 't' || i === 0 || i === s.length - 1 || !(Math.abs(o.t - s[i - 1].t) > 8 && Math.abs(o.t - s[i + 1].t) > 8));
    for (let i = 1; i < a.length; i++) {
      const p = a[i - 1], n = a[i];
      if (n.ts - p.ts > 1.6 * HOUR || n.ts === p.ts) continue;
      for (let t = Math.ceil(p.ts / HOUR) * HOUR; t <= n.ts; t += HOUR) { const o = out.get(t) ?? {}; o[key] = p[key] + (n[key] - p[key]) * (t - p.ts) / (n.ts - p.ts); out.set(t, o); }
    }
  }
  return out;
}
export async function observations(id, days, now = Date.now() / 1000) {
  const a = new Date((now - days * DAY) * 1000), b = new Date((now + DAY) * 1000), f = (d, n) => `year${n}=${d.getUTCFullYear()}&month${n}=${d.getUTCMonth() + 1}&day${n}=${d.getUTCDate()}`;
  const data = ['tmpc', 'relh', 'sknt', 'gust', 'drct', 'mslp', 'wxcodes', 'vsby', 'skyc1', 'skyc2', 'skyc3', 'skyc4'].map(v => 'data=' + v).join('&');
  return parseObs(await fromStations(`${HOSTS.obs}?station=${id}&${data}&${f(a, 1)}&${f(b, 2)}&tz=Etc/UTC&format=onlycomma&latlon=no&elev=no&missing=M&trace=T&direct=no&report_type=3&report_type=4`, { as: 'text', timeout: 20000, tries: 3, wait429: 1500 }));
}
export function parsePrev(j, ids) {
  const h = j?.hourly, models = {};
  if (!Array.isArray(h?.time)) throw new Error('Beklenmeyen yanıt');
  for (const id of ids) {
    const m = {};
    for (const [k, v] of [['t', 'temperature_2m'], ['wind', 'wind_speed_10m']]) for (const L of LEADS) {
      const a = h[`${v}_previous_day${L}_${id}`] ?? h[`${v}_${id}_previous_day${L}`]; if (a?.some(x => x !== null)) m[k + L] = a.map(x => clean(k, x));
    }
    if (Object.keys(m).length) models[id] = m;
  }
  return { time: h.time, models };
}
export async function previousRuns(lat, lon, days) {
  const ids = MODELS.map(m => m.id), v = [...LEADS.map(L => 'temperature_2m_previous_day' + L), 'wind_speed_10m_previous_day1', 'wind_speed_10m_previous_day3'];
  return parsePrev(await request(q(HOSTS.prev, { latitude: lat, longitude: lon, hourly: v.join(','), models: ids.join(','), past_days: days, forecast_days: 1, timeformat: 'unixtime', timezone: 'GMT' }), { timeout: 25000, tries: 2 }), ids);
}
// Yakındaki istasyona göre öğrenme; günde iki kez yenilenir.
export async function calibration(lat, lon) {
  for (const s of nearStations(lat, lon)) {
    const key = 'cal3:' + s.id, hit = cached(key, 12 * HOUR);
    if (hit && hit.v.dim !== undefined) return { ...hit.v, station: { ...hit.v.station, km: s.km } };
    const old = cached(key, 30 * DAY), again = old && { ...old.v, station: { ...old.v.station, km: s.km } }; // yenilenemezse bir aya kadar eskisi geçerli
    if (cached('no:' + s.id, HOUR)) { if (again) return again; continue; } // az önce başarısız olan istasyonu zorlama
    try {
      const now = Date.now() / 1000, list = await observations(s.id, 45, now), obs = hourlyObs(list), last = list.findLast(o => o.t !== null);
      if (last) keep('ob:' + s.id, last); // son ölçüm için ikinci istek gerekmez; arşiv saniyede tek istek kabul ediyor
      if (obs.size < 14 * 24) { keep('no:' + s.id, 1); continue; }
      const prev = await previousRuns(s.lat, s.lon, 45), skill = learn(prev, obs, now);
      if (!skill) continue;
      const tests = LEADS.map(L => backtest(prev, obs, L)).filter(Boolean);
      if (tests[0]?.mae > 4.5) { keep('no:' + s.id, 1); continue; } // hiçbir tahmine uymuyorsa istasyonun yeri ya da ölçümü yanlıştır
      return keep(key, { station: s, dim: dimness(list), skill, tests });
    } catch (e) { keep('no:' + s.id, 1); if (again) return again; if (e.status === 429) break; }
  }
  return null;
}
export async function latestObs(station) {
  const hit = cached('ob:' + station.id, 600); if (hit) return hit.v;
  const l = (await observations(station.id, 0.4)).filter(o => o.t !== null);
  return l.length ? keep('ob:' + station.id, l.at(-1)) : null;
}
// Bütün Türkiye'nin son ölçümleri tek istekte gelir: arşiv yavaşken ya da doluyken de en yakın istasyonun ölçümü elde olur.
async function nearestLive(p) {
  if (p.tz !== 'Europe/Istanbul') return null;
  const now = Date.now() / 1000, l = (await live().catch(() => [])).filter(o => now - o.ts < 1.5 * HOUR && o.ts < now + 600).map(o => ({ o, km: distance(p.lat, p.lon, o.lat, o.lon) })).filter(x => x.km <= 60).sort((a, b) => a.km - b.km)[0];
  return l ? { ob: l.o, st: { id: l.o.id, name: l.o.name, lat: l.o.lat, lon: l.o.lon, elev: l.o.elev, km: l.km } } : null;
}
// Öğrenme başarısız olsa da en yakın istasyonun son ölçümü ilk saatleri düzeltmeye yeter.
async function station(p) {
  const [cal, fast] = await Promise.all([calibration(p.lat, p.lon).catch(() => null), nearestLive(p)]), now = Date.now() / 1000;
  for (const s of cal ? [cal.station] : nearStations(p.lat, p.lon, 3, 60)) {
    const ob = await latestObs(s).catch(() => null);
    if (ob && now - ob.ts < 2 * HOUR) return fast && fast.st.id === s.id && fast.ob.ts > ob.ts ? { cal, ...fast } : { cal, ob, st: s };
  }
  if (fast) return { cal, ...fast };
  return { cal, ob: null, st: cal?.station ?? null };
}
export async function air(lat, lon) {
  const key = `air:${lat.toFixed(2)},${lon.toFixed(2)}`, hit = cached(key, 1800); if (hit) return hit.v;
  const c = (await request(q(HOSTS.air, { latitude: lat, longitude: lon, current: 'european_aqi,pm2_5,pm10,ozone,nitrogen_dioxide', timezone: 'GMT' }), { tries: 2 })).current;
  return Number.isFinite(c?.european_aqi) ? keep(key, c) : null;
}
export const fold = s => s.toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i');
export async function geocode(name) {
  const j = await request(q(HOSTS.geo, { name, count: 40, language: 'tr', format: 'json' }), { tries: 2, timeout: 7000 });
  // Servis aynı adlı köyü ilçenin önüne koyabiliyor: önce adı tam uyanlar, sonra nüfus.
  const f = fold(name), rank = r => (fold(r.name) === f ? 2 : fold(r.name).startsWith(f) ? 1 : 0) + Math.log10((r.population ?? 0) + 10) / 2 + (r.country_code === 'TR' ? 0.6 : 0);
  const list = (j.results ?? []).filter(r => /^(PPL|ADM|ISL|AIRP|MT|LK|BCH|PRK)/.test(r.feature_code ?? 'PPL')).sort((a, b) => rank(b) - rank(a));
  return list.map(r => ({ name: r.name, area: [...new Set([r.admin2, r.admin1, r.country_code === 'TR' ? 'Türkiye' : r.country].filter(x => x && x !== r.name))].join(', '), lat: r.latitude, lon: r.longitude, tz: r.timezone ?? 'UTC' })).slice(0, 8);
}

/* ---------- Hepsini birleştir ---------- */
const placeKey = p => `${p.lat.toFixed(3)},${p.lon.toFixed(3)}`;
// Cihazdaki son tahmin: önce tam bu yer, yoksa 10 km içindeki en yakını. Yolda, çekmeyen yerde ekran boş kalmasın.
export function lastForecast(p) {
  const ok = c => c && c.v.time.at(-1) > Date.now() / 1000 + 6 * HOUR ? c : null, own = ok(cached('fc:' + placeKey(p), 3 * DAY));
  if (own) return own;
  let keys = []; try { keys = Object.keys(localStorage); } catch { return null; }
  const head = PREFIX + 'c:fc:', near = keys.filter(k => k.startsWith(head)).map(k => { const [la, lo] = k.slice(head.length).split(',').map(Number); return { k, km: distance(p.lat, p.lon, la, lo) }; }).filter(x => x.km <= 10).sort((a, b) => a.km - b.km);
  for (const x of near) { const c = ok(cached(x.k.slice((PREFIX + 'c:').length), DAY)); if (c) return c; }
  return null;
}
// Sırayla dener: çok modelli -> tek model -> MET Norway -> cihazdaki son tahmin.
export async function rawForecast(p, force) {
  const key = 'fc:' + placeKey(p), fresh = cached(key, 900);
  if (fresh && !force && (fresh.v.source !== 'metno' || Date.now() / 1000 - fresh.at < 300)) return { ...fresh.v, at: fresh.at };
  const chain = [['multi', () => openMeteo(p.lat, p.lon)], ['multi', () => openMeteo(p.lat, p.lon, ['ecmwf_ifs025', 'icon_seamless', 'gfs_seamless'])], ['metno', () => metNo(p.lat, p.lon)]];
  let err;
  for (const [source, get] of chain) {
    if (err?.status === 429 && source === 'multi') continue; // kota doluysa aynı servise yeniden gitme
    try { const v = { ...(await get()), source }; keep(key, v); return { ...v, at: Date.now() / 1000 }; } catch (e) { err = e; if (globalThis.navigator?.onLine === false) break; }
  }
  const old = lastForecast(p);
  if (old) return { ...old.v, at: old.at, stale: true };
  throw err;
}
const fmtDay = {};
export const dayKeyFor = tz => { const f = fmtDay[tz] ??= new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }); return ts => f.format(ts * 1000); };
export function assemble(p, fc, { cal = null, ob = null, st = null }, now = Date.now() / 1000) {
  const transfer = st ? transferFactor(st.km, st.elev - fc.elev) : 0;
  let hourly = buildHourly(fc, { lat: p.lat, lon: p.lon, now, skill: cal?.skill ?? null, transfer, dim: (cal?.dim ?? 0) * Math.exp(-(cal?.station.km ?? 0) / 40) });
  if (ob) ob = { ...ob, near: Math.exp(-st.km / 15) * Math.exp(-Math.abs(st.elev - fc.elev) / 300) };
  hourly = nudge(hourly, ob, now, transfer);
  return { place: p, hourly, daily: buildDaily(hourly, fc, dayKeyFor(p.tz), now), cal, ob, station: st, transfer, elev: fc.elev, source: fc.source, at: fc.at, stale: !!fc.stale, count: Object.keys(fc.models).length };
}
// onUpdate önce tahminle, sonra istasyon düzeltmesiyle çağrılır; ek kaynakların hatası tahmini durdurmaz.
export async function load(p, { force = false, onUpdate }) {
  const extra = station(p).catch(() => ({}));
  const airP = air(p.lat, p.lon).catch(() => null);
  // Ana servis 4 saniyede yanıt vermezse beklerken yedeğin tahmini gösterilir.
  let done = false, shown = false; const main = rawForecast(p, force).finally(() => { done = true; });
  // Sinyal zayıfsa denemeler uzun sürer; bu sırada cihazdaki son tahmin, saatiyle birlikte gösterilir.
  sleep(1500).then(() => { const old = !done && !shown && lastForecast(p); if (old) onUpdate({ ...assemble(p, { ...old.v, at: old.at }, {}), pending: true, waiting: true }); }).catch(() => {});
  sleep(4000).then(async () => { if (done) return; const v = { ...(await metNo(p.lat, p.lon)), source: 'metno' }; if (done) return; shown = true;
    if (!cached('fc:' + placeKey(p), 3 * HOUR)) keep('fc:' + placeKey(p), v); // ana servis yanıt vermeden internet kesilirse elde bu kalsın
    onUpdate({ ...assemble(p, { ...v, at: Date.now() / 1000 }, {}), pending: true, waiting: true });
  }).catch(() => {});
  const fc = await main;
  const quick = await Promise.race([extra, sleep(700)]);
  if (!quick) onUpdate({ ...assemble(p, fc, (await Promise.race([nearestLive(p), sleep(1500)])) ?? {}), pending: true });
  const full = assemble(p, fc, quick ?? await extra);
  onUpdate(full);
  const a = await airP; if (a) onUpdate({ ...full, air: a });
}
// Türkiye istasyonlarının son ölçümleri. Komşularından 15 dereceden çok ayrılan değer bozuk sayılır.
export function parseLive(j) {
  if (!Array.isArray(j?.data)) throw new Error('Beklenmeyen ölçüm yanıtı');
  const kt = v => typeof v === 'number' ? v * 1.852 : null, list = [];
  for (const x of j.data) {
    const s = STATIONS.find(q => q[0] === x.station), ts = Date.parse(x.utc_valid) / 1000, wx = [x.wxcodes ?? ''].flat().join(' ').split(/\s+/).filter(w => !/^VC/.test(w)).join(' ');
    const t = clean('t', typeof x.tmpf === 'number' ? Math.round((x.tmpf - 32) / 1.8) : null); if (!s || !ts || t === null) continue;
    list.push({ id: s[0], name: s[1], lat: s[2], lon: s[3], elev: s[4], ts, t, wind: clean('wind', kt(x.sknt)), gust: clean('gust', kt(x.gust)), rain: /RA|SN|DZ|GR|GS|PL|UP/.test(wx), snow: /SN/.test(wx), vis: seenMetres(x.vsby), cloud: skyCover([1, 2, 3, 4].map(n => x['skyc' + n])) });
    const o = list.at(-1); if (o.cloud === 0 && o.rain) o.cloud = null;
  }
  return list.filter(a => { const n = list.filter(b => b !== a).sort((p, q) => distance(a.lat, a.lon, p.lat, p.lon) - distance(a.lat, a.lon, q.lat, q.lon)).slice(0, 5).map(b => b.t).sort((p, q) => p - q); return n.length < 3 || Math.abs(a.t - n[n.length >> 1]) <= 15; });
}
let asking = null; // aynı anda iki istek gitmesin
export const live = () => asking ??= askLive().finally(() => { asking = null; });
async function askLive() {
  const c = cached('live3', 300); if (c) return c.v;
  try { const v = parseLive(await fromStations(HOSTS.live, { timeout: 15000, tries: 2, wait429: 1500 })); keep('live3', v); return v; }
  catch (e) { const old = cached('live3', 5400); if (old) return old.v; throw e; }
}
