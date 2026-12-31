// Tahmin motoru: saf fonksiyonlar, ağ ve ekran yok. Tarayıcıda ve Node'da aynı kod çalışır.
// Zamanlar saat başına hizalı epoch saniyesidir; sıcaklık °C, rüzgâr km/sa, yağış mm.

// prior: istasyondan öğrenilemeyen yerde kullanılan ağırlık. 44 istasyonun 69 günlük hatalarından hesaplandı (OLCUM.md).
export const MODELS = [
  { id: 'ecmwf_ifs025', name: 'ECMWF', org: 'Avrupa', prior: 0.13 },
  { id: 'icon_seamless', name: 'ICON', org: 'Almanya', prior: 0.26 },
  { id: 'ukmo_seamless', name: 'UKMO', org: 'Birleşik Krallık', prior: 0.15 },
  { id: 'meteofrance_seamless', name: 'Météo-France', org: 'Fransa', prior: 0.12 },
  { id: 'gfs_seamless', name: 'GFS', org: 'ABD', prior: 0.08 },
  { id: 'gem_seamless', name: 'GEM', org: 'Kanada', prior: 0.22 },
  { id: 'jma_seamless', name: 'JMA', org: 'Japonya', prior: 0.04 },
];
export const LEADS = [1, 2, 3, 5];
// Bu sayılar istasyonların yarısında seçildi, öteki yarısında sınandı (OLCUM.md).
export const TUNING = {
  tauDays: 30,      // eski günlerin öğrenmedeki ağırlığı bu hızla azalır
  hourSigma: 1,     // saatlik sapma, komşu saatlerle birlikte yumuşatılır
  shrink: 4,        // az veri varsa sapma düzeltmesini sıfıra çeker (gün)
  power: 3,         // başlangıç ağırlığı = (1 / hata karesi) ^ power
  ridge: 0.4,       // ortak hata hesabının başlangıç ağırlığına çekilme gücü
  nudgeHours: 5,    // anlık ölçüm düzeltmesinin sönme süresi
  minDays: 7,       // bundan az eşleşen gün varsa istasyondan öğrenilmez
};
// Yağış olasılığı: [sabit, saatte yağış veren modeller, bir saat önce/sonra verenler, karekök(ortalama mm), soğuk, soğuk × oy]
// Soğuk havada yağış daha uzun ve hafif sürer; aynı oy daha yüksek olasılık demektir (OLCUM.md).
const POP_HOUR = { 1: [-3.83, 2.86, 3.41, 1.60, 0.43, 1.67], 2: [-3.64, 2.35, 3.21, 1.88, 0.38, 1.67], 3: [-3.42, 1.89, 2.92, 2.10, 0.38, 1.67], 5: [-2.98, 1.58, 2.28, 1.66, 0.37, 1.24] };
const POP_DAY = { 1: [-2.61, 2.70, 1.40, 0.40, 1.67], 2: [-2.53, 2.75, 1.27, 0.35, 1.27], 3: [-2.38, 2.72, 1.08, 0.28, 1.31], 5: [-1.93, 2.43, 0.76, 0.26, 0.23] };
const SNOW = [1.18, 1.84, -0.77]; // yağışın kar olma olasılığı: [sabit, kar diyen modeller, sıcaklık]
// Bu olasılığın üstü "yağışlı" sayılır; eşikler, yağışlı saat sayısı gerçekle aynı çıksın diye seçildi.
const WET = { 1: 35, 2: 33, 3: 30, 5: 25 };
const LIMITS = {
  t: [-75, 60], rh: [0, 100], mm: [0, 200], snow: [0, 100], cloud: [0, 100], wind: [0, 300], gust: [0, 400],
  dir: [0, 360], press: [850, 1100], vis: [0, 1e6], uv: [0, 25], pp: [0, 100], code: [0, 99], cape: [0, 12000],
};
const HOUR = 3600, DAY = 86400;
const ok = v => typeof v === 'number' && Number.isFinite(v);
export const clean = (k, v) => ok(v) && v >= LIMITS[k][0] && v <= LIMITS[k][1] ? v : null;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const hourUTC = ts => Math.floor(ts / HOUR) % 24;
export const median = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n ? (s[(n - 1) >> 1] + s[n >> 1]) / 2 : null; };
export const nearestLead = days => LEADS.reduce((a, b) => Math.abs(b - days) < Math.abs(a - days) ? b : a);

/* ---------- Öğrenme: her modelin istasyona göre sapması ve hatası ---------- */

// pairs: [{ts, e}] (e = tahmin - ölçüm). `until` anından sonra oluşan hiçbir veri kullanılmaz.
export function fitModel(pairs, until, p = TUNING) {
  const S = new Array(24).fill(0), W = new Array(24).fill(0);
  let n = 0;
  for (const { ts, e } of pairs) {
    if (ts > until || !ok(e)) continue;
    const w = Math.exp(-(until - ts) / DAY / p.tauDays), h = hourUTC(ts);
    S[h] += w * e; W[h] += w; n++;
  }
  if (n < p.minDays * 24 * 0.5) return null;
  const bias = S.map((_, h) => {
    let s = 0, w = 0, k = 0;
    for (let j = 0; j < 24; j++) {
      const d = Math.min((h - j + 24) % 24, (j - h + 24) % 24), g = Math.exp(-0.5 * (d / p.hourSigma) ** 2);
      s += g * S[j]; w += g * W[j]; k += g;
    }
    return s / (w + p.shrink * k);
  });
  let se = 0, sw = 0;
  for (const { ts, e } of pairs) {
    if (ts > until || !ok(e)) continue;
    const w = Math.exp(-(until - ts) / DAY / p.tauDays);
    se += w * (e - bias[hourUTC(ts)]) ** 2; sw += w;
  }
  return { bias, mse: se / sw, n };
}

export function pairUp(prev, obs, lead, key = 't') {
  const out = {};
  for (const id in prev.models) {
    const a = prev.models[id][key + lead];
    if (!a) continue;
    const list = [];
    prev.time.forEach((ts, i) => { const o = obs.get(ts); if (o && ok(o[key]) && ok(a[i])) list.push({ ts, e: a[i] - o[key], f: a[i], o: o[key] }); });
    if (list.length) out[id] = list;
  }
  return out;
}

// Bir kaynağın bütün modelleri: tek tek sapmalar ve düzeltmeden sonra kalan hataların ortak kovaryansı.
export function fitAll(pairs, until, p = TUNING) {
  const fits = {}, rest = new Map();
  for (const id in pairs) {
    const f = fitModel(pairs[id], until, p); if (!f) continue;
    fits[id] = f;
    for (const { ts, e } of pairs[id]) if (ts <= until) { let r = rest.get(ts); if (!r) rest.set(ts, r = {}); r[id] = e - f.bias[hourUTC(ts)]; }
  }
  const ids = Object.keys(fits); if (!ids.length) return null;
  const n = ids.length, C = ids.map(() => new Array(n).fill(0)), W = ids.map(() => new Array(n).fill(0));
  for (const [ts, r] of rest) {
    const w = Math.exp(-(until - ts) / DAY / p.tauDays);
    for (let a = 0; a < n; a++) { const x = r[ids[a]]; if (x === undefined) continue; for (let b = a; b < n; b++) { const y = r[ids[b]]; if (y !== undefined) { C[a][b] += w * x * y; W[a][b] += w; } } }
  }
  ids.forEach((id, a) => { fits[id].cov = {}; ids.forEach((jd, b) => { const i = Math.min(a, b), j = Math.max(a, b); fits[id].cov[jd] = W[i][j] ? C[i][j] / W[i][j] : 0; }); });
  return fits;
}
function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) {
    let p = i; for (let j = i; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j;
    [M[i], M[p]] = [M[p], M[i]];
    for (let j = 0; j < n; j++) if (j !== i) { const f = M[j][i] / M[i][i]; for (let k = i; k <= n; k++) M[j][k] -= f * M[i][k]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}
// Toplam hatayı en aza indiren ağırlıklar: aynı anda aynı yöne yanılan modeller birlikte daha az pay alır.
const weightCache = new WeakMap();
export function weights(fits, ids, p = TUNING) {
  let m = weightCache.get(fits); if (!m) weightCache.set(fits, m = new Map());
  const key = ids.join(); if (m.has(key)) return m.get(key);
  const med = Math.max(0.05, median(ids.map(i => fits[i].mse))), norm = a => { const s = a.reduce((x, y) => x + y, 0); return a.map(x => x / s); };
  const w0 = norm(ids.map(i => (med / Math.max(fits[i].mse, 0.05)) ** p.power)), l = p.ridge * med;
  const A = ids.map((a, i) => ids.map((b, j) => fits[a].cov[b] + (i === j ? l : 0)));
  const u = solve(A, w0.map(x => x * l)), v = solve(A, ids.map(() => 1)), sum = a => a.reduce((x, y) => x + y, 0), mu = (1 - sum(u)) / sum(v);
  let w = u.map((x, i) => Math.max(0, x + mu * v[i]));
  w = w.every(ok) && sum(w) > 0 ? norm(w) : w0; // matris bozuksa başlangıç ağırlığına dön
  const out = Object.fromEntries(ids.map((id, i) => [id, w[i]])); m.set(key, out); return out;
}

export function learn(prev, obs, now, p = TUNING) {
  const skill = {};
  for (const key of ['t', 'wind']) for (const L of LEADS) {
    const f = fitAll(pairUp(prev, obs, L, key), now, p);
    if (f) (skill[key] ??= {})[L] = f;
  }
  return skill.t ? skill : null;
}

/* ---------- Harmanlama ---------- */

// values: {modelId: sayı}. transfer: istasyonda öğrenilenin bu noktaya ne kadar taşındığı (0-1).
export function blend(values, fits, h, transfer = 1, taper = {}, p = TUNING) {
  let ids = Object.keys(values).filter(id => ok(values[id]));
  if (!ids.length) return null;
  const x = {};
  for (const id of ids) x[id] = values[id] - transfer * (fits?.[id]?.bias[h] ?? 0);
  // Ötekilerden belirgin kopan modeli at (en az 4 model varken).
  if (ids.length >= 4) {
    const med = median(ids.map(i => x[i])), mad = median(ids.map(i => Math.abs(x[i] - med)));
    const keep = ids.filter(i => Math.abs(x[i] - med) <= Math.max(4, 5 * mad));
    if (keep.length >= 3) ids = keep;
  }
  const known = ids.filter(i => fits?.[i]), learned = known.length >= 2 ? weights(fits, known, p) : null;
  const prior = id => MODELS.find(m => m.id === id)?.prior ?? 0.15, all = ids.reduce((a, i) => a + prior(i), 0);
  let s = 0, sw = 0;
  const w = {};
  for (const id of ids) {
    const base = learned ? transfer * (learned[id] ?? 0) + (1 - transfer) * prior(id) / all : prior(id) / all;
    w[id] = base * (taper[id] ?? 1);
    s += w[id] * x[id]; sw += w[id];
  }
  if (!(sw > 0)) return null;
  const v = s / sw;
  const sd = Math.sqrt(ids.reduce((a, i) => a + w[i] * (x[i] - v) ** 2, 0) / sw);
  for (const id of ids) w[id] /= sw;
  return { v, sd, w, x };
}

// Geçmişe dönük sınama. Her saat, yalnızca o tahminin yayımlandığı anda bilinen ölçümlerle öğrenilip tahmin edilir.
export function backtest(prev, obs, lead, p = TUNING, key = 't') {
  const pairs = pairUp(prev, obs, lead, key), ids = Object.keys(pairs);
  if (!ids.length) return null;
  const truth = new Map(), fc = new Map();
  for (const id of ids) for (const q of pairs[id]) {
    truth.set(q.ts, q.o);
    if (!fc.has(q.ts)) fc.set(q.ts, {});
    fc.get(q.ts)[id] = q.f;
  }
  const times = [...truth.keys()].sort((a, b) => a - b), errs = [], raw = [], per = {};
  let slot = null, fits = null;
  for (const ts of times) {
    const cut = (p.midnight ? Math.floor(ts / DAY) * DAY : ts) - lead * DAY, s = Math.floor(cut / DAY);
    if (s !== slot) {
      slot = s; fits = fitAll(pairs, cut, p);
    }
    if (!fits) continue;
    const v = fc.get(ts), b = blend(v, fits, hourUTC(ts), 1, {}, p);
    if (!b) continue;
    errs.push(b.v - truth.get(ts));
    const vals = Object.values(v); raw.push(vals.reduce((a, c) => a + c, 0) / vals.length - truth.get(ts));
    for (const id in v) (per[id] ??= []).push(v[id] - truth.get(ts));
  }
  if (errs.length < 72) return null;
  const mae = a => a.reduce((s, e) => s + Math.abs(e), 0) / a.length;
  const abs = errs.map(Math.abs).sort((a, b) => a - b);
  return {
    lead, n: errs.length, mae: mae(errs), rawMean: mae(raw), within2: abs.filter(e => e <= 2).length / abs.length,
    p80: abs[Math.floor(abs.length * 0.8)], models: Object.fromEntries(Object.entries(per).filter(([, a]) => a.length > errs.length * 0.6).map(([id, a]) => [id, mae(a)])),
  };
}

/* ---------- Türetilen büyüklükler ---------- */

export function feelsLike(t, rh, wind) {
  if (t <= 10 && wind > 4.8) { const v = wind ** 0.16; return Math.min(t, 13.12 + 0.6215 * t - 11.37 * v + 0.3965 * t * v); }
  if (t >= 27 && ok(rh) && rh >= 40) {
    const hi = -8.78469475556 + 1.61139411 * t + 2.33854883889 * rh - 0.14611605 * t * rh - 0.012308094 * t * t
      - 0.0164248277778 * rh * rh + 0.002211732 * t * t * rh + 0.00072546 * t * rh * rh - 0.000003582 * t * t * rh * rh;
    return Math.max(t, hi);
  }
  return t;
}
export function dewPoint(t, rh) {
  if (!ok(rh) || rh <= 0) return null;
  const g = Math.log(rh / 100) + 17.625 * t / (243.04 + t);
  return 243.04 * g / (17.625 - g);
}
// Güneşin ufka göre yüksekliği (derece); hata 0,5 derecenin altında.
export function sunElevation(ts, lat, lon) {
  const r = Math.PI / 180, d = ts / DAY - 10957.5, g = (357.529 + 0.98560028 * d) * r, q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * r, e = 23.439 * r;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L));
  const H = (18.697374558 + 24.06570982441908 * d) * 15 * r + lon * r - ra;
  return Math.asin(Math.sin(lat * r) * Math.sin(dec) + Math.cos(lat * r) * Math.cos(dec) * Math.cos(H)) / r;
}
export function sunTimes(from, to, lat, lon) {
  const f = t => sunElevation(t, lat, lon) + 0.833, out = { rise: null, set: null };
  for (let t = from; t < to; t += 600) {
    const a = f(t), b = f(t + 600);
    if ((a < 0) === (b < 0)) continue;
    let lo = t, hi = t + 600;
    for (let i = 0; i < 10; i++) { const m = (lo + hi) / 2; (f(m) < 0) === (a < 0) ? lo = m : hi = m; }
    out[a < 0 ? 'rise' : 'set'] = Math.round(lo);
  }
  return out;
}
export const moonPhase = ts => ((ts - 947182440) / DAY / 29.530588853 % 1 + 1) % 1; // 0 yeni ay, 0,5 dolunay

const chance = (b, x) => 100 / (1 + Math.exp(-b.reduce((a, v, i) => a + v * x[i], 0)));
const coldness = t => clamp((12 - t) / 10, 0, 1.5);
const isSnow = c => (c >= 71 && c <= 77) || c === 85 || c === 86;
const isIce = c => c === 56 || c === 57 || c === 66 || c === 67;

/* ---------- Görüş mesafesi ve sis ---------- */
// Modellerin ham görüşü birbirini tutmaz; 43 istasyonun 58.744 ölçümüne uydurulmuş sıralı lojistik kullanılır (OLCUM.md).
// a: görüşün 1 / 2 / 3,1 / 5 / 9,5 km'nin altında kalma sabitleri. b: [nem, 93 üstü nem, ln UKMO, ln GFS, ICON sis kodu], sonra [yağış, kar, soğuk, yerin sis sıklığı]
const CUTS = [1, 2, 3.1, 5, 9.5];
const VIS_FULL = [{ a: [-4.07, -3.14, -2.54, -1.72, -0.46], b: [0.51, 1.04, -0.17, -0.01, 1.58, 0.66, 1.23, 0.21, 1.14] }, { a: [-3.81, -2.92, -2.35, -1.59, -0.40], b: [0.51, 1.00, -0.23, 0.07, 1.09, 0.47, 1.25, 0.22, 1.09] }];
const VIS_SHORT = [{ a: [-4.18, -3.28, -2.70, -1.92, -0.71], b: [0.59, 1.53, 0.44, 1.46, 0.26, 1.14] }, { a: [-4.00, -3.13, -2.57, -1.82, -0.67], b: [0.56, 1.43, 0.36, 1.23, 0.25, 1.09] }];
// Son ölçüm g saat önceyse: [tahminin payı, ln(10 km / ölçülen), ölçülen 1 km altı]
const VIS_NOW = { 1: { a: [-10.80, -8.25, -6.38, -4.08, -1.70], b: [0.47, 4.73, -2.88] }, 2: { a: [-7.74, -6.00, -4.79, -3.23, -1.38], b: [0.59, 3.16, -2.72] }, 3: { a: [-6.49, -5.07, -4.11, -2.84, -1.20], b: [0.67, 2.43, -2.42] },
  4: { a: [-5.84, -4.59, -3.74, -2.62, -1.09], b: [0.73, 2.01, -2.20] }, 6: { a: [-5.17, -4.06, -3.33, -2.36, -0.94], b: [0.81, 1.51, -1.82] }, 9: { a: [-4.73, -3.70, -3.04, -2.15, -0.81], b: [0.87, 1.10, -1.50] }, 12: { a: [-4.52, -3.53, -2.90, -2.04, -0.73], b: [0.90, 0.85, -1.22] } };
const lnKm = m => Math.log(clamp(m / 1000, 0.05, 10));
function visModel({ rh, ukmo, gfs, fogCode, mm, snowMm, t, dim, lead }) {
  if (!ok(rh)) return null;
  const full = ok(ukmo) && ok(gfs), c = (full ? VIS_FULL : VIS_SHORT)[lead > 1 ? 1 : 0];
  const x = [rh / 10 - 9, Math.max(0, rh - 93) / 5, ...(full ? [lnKm(ukmo), lnKm(gfs), fogCode ? 1 : 0] : []), Math.sqrt(Math.min(mm, 4)), Math.sqrt(Math.min(snowMm, 4)), Math.max(0, 5 - t) / 5, dim];
  const q = x.reduce((s, v, i) => s + v * c.b[i], 0);
  return { q, l: c.a.map(a => a + q) };
}
// Eşik olasılığı 0,25: düşük görüş, gerçekte olduğu sıklıkta söylensin diye seçildi. 10 km üstü ayırt edilmez.
function visFrom(l, target = -1.1) {
  if (l[0] >= target) return 1000 * Math.max(0.1, Math.exp((target - l[0]) * 0.5) * 0.99);
  for (let i = 1; i < l.length; i++) if (l[i] >= target) { const f = (target - l[i - 1]) / (l[i] - l[i - 1]); return 1000 * Math.exp(Math.log(CUTS[i - 1]) + f * Math.log(CUTS[i] / CUTS[i - 1])); }
  return 10000;
}
// Yerin sis sıklığı: son 45 günde 5 km altı ölçümlerin payı (az ölçümde ortalamaya çekilir).
export function dimness(list) {
  const v = list.filter(o => ok(o.vis)), p = (v.filter(o => o.vis < 5000).length / 2 + 15) / (v.length / 2 + 150);
  return Math.log(p / (1 - p)) + 2.2;
}

// Gökyüzü durumu, tek bir modelin kodundan değil harmanlanan değerlerden çıkar; böylece ekrandaki sayılarla çelişmez.
export function condition(h) {
  const wet = h.pop >= (h.wetAt ?? 40);
  if (h.thunder >= 0.35 && wet) return 'thunder';
  if (wet) {
    if (h.ice >= 0.4 && h.t <= 1.5) return 'sleet';
    if (h.snowy >= 0.5) return 'snow';
    if (h.snowy >= 0.25 && h.t < 3) return 'sleet';
    return h.mm >= 4 ? 'heavy' : h.mm < 0.3 ? 'drizzle' : 'rain';
  }
  if (ok(h.vis) && h.vis < 1000) return 'fog'; // Sis tanımı budur; yazı ile görüş mesafesi çelişemez
  return h.cloud >= 80 ? 'cloudy' : h.cloud >= 45 ? 'mostly' : h.cloud >= 18 ? 'partly' : 'clear';
}

/* ---------- Bütün tahmin ---------- */

// fc: {time:[], models:{id:{t,rh,mm,snow,cloud,wind,gust,dir,press,vis,uv,pp,code}}}
// Servisler bu değerleri "önceki saat" için verir. 14:00 satırı 14:00-15:00 arasını göstersin diye bir sonraki adımdan okunur.
const PAST_HOUR = new Set(['mm', 'snow', 'pp', 'gust', 'code']);
export function buildHourly(fc, { lat, lon, now, skill = null, transfer = 0, dim = 0, p = TUNING }) {
  const last = {};
  for (const id in fc.models) { const a = fc.models[id].t; let i = a.length - 1; while (i >= 0 && !ok(a[i])) i--; last[id] = i; }
  const end = Math.max(...Object.values(last));
  const rows = [];
  for (let i = 0; i <= end; i++) {
    const ts = fc.time[i], h = hourUTC(ts), lead = nearestLead(Math.max(0, (ts - now) / DAY) + 0.25);
    const pick = k => Object.fromEntries(Object.entries(fc.models).map(([id, m]) => [id, clean(k, m[k]?.[PAST_HOUR.has(k) ? i + 1 : i])]).filter(e => e[1] !== null));
    // Menzili biten model son 24 saatte yavaşça çekilir; eğride basamak oluşmaz.
    const taper = Object.fromEntries(Object.keys(last).map(id => [id, last[id] === end ? 1 : clamp((last[id] - i + 1) / 24, 0, 1)]));
    const T = blend(pick('t'), skill?.t?.[lead], h, transfer, taper, p);
    if (!T) continue;
    const plain = k => blend(pick(k), null, h, 0, taper, p)?.v ?? null;
    const W = blend(pick('wind'), skill?.wind?.[lead], h, transfer * 0.7, taper, p);
    const wind = W ? Math.max(0, W.v) : null, gust = plain('gust');
    const w = id => T.w[id] ?? 0;
    const share = (k, test) => { let a = 0, b = 0; for (const [id, v] of Object.entries(pick(k))) { a += w(id) * test(v, id); b += w(id); } return b ? a / b : null; };
    // Yağış olasılığı: kaç modelin yağış verdiği, gözlenen yağışa göre kalibre edilmiş formülden geçer.
    const mm = plain('mm'), votes = Object.keys(pick('mm')).length;
    const vote = share('mm', v => v >= 0.1 ? 1 : 0), near = share('mm', (v, id) => { const a = fc.models[id].mm; return v < 0.1 && Math.max(a[i] ?? 0, a[i + 2] ?? 0) >= 0.1 ? 1 : 0; });
    const pps = Object.values(pick('pp')), pp = pps.length ? pps.reduce((a, b) => a + b, 0) / pps.length : null;
    // Üçten az model kaldıysa oylama anlamsızdır; merkezin kendi olasılığı varsa o kullanılır.
    const formula = chance(POP_HOUR[lead], [1, vote ?? 0, near ?? 0, Math.sqrt(Math.min(mm ?? 0, 4)), coldness(T.v), coldness(T.v) * (vote ?? 0)]);
    // Altıncı günden sonrası için formül sınanmadı; orada topluluk tahminlerinin olasılığıyla ortalanır.
    const pop = pp !== null && (vote === null || votes < 3) ? pp : pp !== null && ts - now > 6 * DAY ? (formula + pp) / 2 : vote === null ? 0 : formula;
    let dx = 0, dy = 0;
    for (const [id, v] of Object.entries(pick('dir'))) { dx += w(id) * Math.sin(v * Math.PI / 180); dy += w(id) * Math.cos(v * Math.PI / 180); }
    const rmse = skill?.t?.[lead] ? Math.sqrt(median(Object.values(skill.t[lead]).map(m => m.mse))) : 0.9 + 0.22 * Math.max(0, (ts - now) / DAY);
    const half = 1.28 * Math.sqrt(0.35 * rmse ** 2 + T.sd ** 2);
    const row = {
      ts, t: T.v, lo: T.v - half, hi: T.v + half, sd: T.sd, rh: plain('rh'), pop: Math.round(pop), wetAt: WET[lead], mm: mm ?? 0,
      snowCm: plain('snow') ?? 0, cloud: plain('cloud') ?? 0, wind, gust: gust === null ? null : Math.max(gust, wind ?? 0),
      dir: dx || dy ? (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360 : null, press: plain('press'), uv: plain('uv'),
      snowy: 0, ice: share('code', c => isIce(c) ? 1 : 0) ?? 0, thunder: share('code', c => c >= 95 ? 1 : 0) ?? 0,
      elev: sunElevation(ts, lat, lon), models: T.x, w: T.w,
    };
    let sn = 0, all = 0;
    for (const [id, c] of Object.entries(pick('code'))) if (c >= 51) { all += w(id); if (isSnow(c)) sn += w(id); }
    row.snowy = chance(SNOW, [1, all ? sn / all : 0.5, T.v]) / 100; // tür bildirilmemişse sıcaklık karar verir
    if (plain('snow') === null && row.snowy >= 0.5) row.snowCm = row.mm * 0.7; // kaynak kar vermiyorsa: 1 mm su yaklaşık 0,7 cm kar
    const raw = (id, k) => clean(k, fc.models[id]?.[k]?.[i]), fogCode = [45, 48].includes(raw('icon_seamless', 'code'));
    row.sight = visModel({ rh: row.rh, ukmo: raw('ukmo_seamless', 'vis'), gfs: raw('gfs_seamless', 'vis'), fogCode, mm: row.mm, snowMm: row.snowCm / 0.7, t: T.v, dim, lead });
    rows.push(finish(row));
  }
  return rows;
}
function finish(r) {
  r.vis = r.seen ?? (r.sight ? visFrom(r.sight.l) : null);
  r.feels = feelsLike(r.t, r.rh, r.wind ?? 0); r.dew = ok(r.rh) ? dewPoint(r.t, r.rh) : null; r.day = r.elev > -0.833; r.kind = condition(r);
  return r;
}
export function at(rows, ts, k) {
  const i = rows.findIndex(r => r.ts > ts);
  if (i <= 0) return null;
  const a = rows[i - 1], b = rows[i], f = (ts - a.ts) / (b.ts - a.ts);
  return ok(a[k]) && ok(b[k]) ? a[k] + f * (b[k] - a[k]) : null;
}
// Son raporda yağış olup olmaması ilk 6 saatin olasılığını değiştirir: [sabit, formülün payı, yağıyorsa ek].
const POP_NOW = { 1: [-1.20, 0.77, 2.65], 2: [-0.72, 0.86, 1.72], 3: [-0.49, 0.91, 1.31], 4: [-0.34, 0.95, 1.01], 6: [-0.17, 0.99, 0.71] };
function popNow(pop, raining, hours) {
  const k = [1, 2, 3, 4, 6].find(x => hours <= x); if (!k) return pop;
  const p = clamp(pop / 100, 0.01, 0.99);
  return chance(POP_NOW[k], [1, Math.log(p / (1 - p)), raining ? 1 : 0]);
}
// "Şu an" için aynı hesap, raporun yaşına göre (dakika üst sınırı): saatlik yerine rapor rapor eşleştirildi.
const FRESH = 1.25 * HOUR; // saat başı rapor veren istasyonda da ölçüm iki rapor arasında geçerli kalsın
const POP_AGE = [[40, [-1.82, 0.66, 3.63]], [75, [-1.42, 0.70, 2.71]], [120, [-1.36, 0.73, 2.39]]];
function popAge(pop, raining, minutes) {
  const p = clamp(pop / 100, 0.01, 0.99);
  return chance(POP_AGE.find(x => minutes <= x[0])?.[1] ?? POP_AGE.at(-1)[1], [1, Math.log(p / (1 - p)), raining ? 1 : 0]);
}
// Son istasyon ölçümü ile tahmin arasındaki fark ilk saatlere sönerek eklenir.
export function nudge(rows, ob, now, transfer, p = TUNING) {
  if (!ob || now - ob.ts > 2 * HOUR || !ok(ob.t)) return rows;
  // Tahmin, ölçümden sonraki saatte başlıyorsa (yedek kaynak) ilk satırla karşılaştır; yoksa ölçüm boşa gider.
  const t0 = Math.max(ob.ts, rows[0]?.ts ?? 0);
  const f = at(rows, t0, 't');
  if (f === null) return rows;
  const r = clamp(ob.t - f, -6, 6) * transfer;
  const c0 = ok(ob.cloud) ? at(rows, t0, 'cloud') : null, sky = c0 === null ? 0 : (ob.cloud - c0) * transfer;
  const near = ok(ob.vis) ? ob.near ?? 0 : 0; // sis yereldir: ölçümün payı uzaklıkla hızla azalır
  return rows.map(x => {
    if (x.ts < ob.ts - HOUR) return x;
    const d = r * Math.exp(-Math.max(0, x.ts - ob.ts) / HOUR / p.nudgeHours);
    // Aradaki tam saat sayısı: katsayılar saat saat eşleştirilerek bulundu.
    const gap = Math.floor(x.ts / HOUR) - Math.floor(ob.ts / HOUR), current = x.ts <= now && now < x.ts + HOUR;
    let pop = x.pop;
    if (typeof ob.rain === 'boolean' && gap >= 0) {
      pop = Math.round(x.pop + transfer * ((current ? popAge(x.pop, ob.rain, (now - ob.ts) / 60) : popNow(x.pop, ob.rain, Math.max(1, gap))) - x.pop));
      // Yakın ve taze ölçüm varken "şu an" için ona uymak, tahmine uymaktan isabetlidir.
      if (current && now - ob.ts <= FRESH && transfer >= 0.6) pop = ob.rain ? Math.max(pop, x.wetAt ?? 40) : Math.min(pop, (x.wetAt ?? 40) - 1);
    }
    const soon = x.ts - ob.ts < 3 * HOUR;
    // Düz yağmur ölçülüyorsa sonraki saatlerde kara dönme payı düşüktür (arşiv: 1,5–3 derecede %6–15).
    const snowy = soon && ob.snow ? Math.max(x.snowy, transfer) : soon && ob.rain ? x.snowy - transfer * Math.max(0, x.snowy - 0.15) : x.snowy;
    const cloud = gap >= 0 && gap <= 15 ? clamp(x.cloud + sky * 0.95 * Math.exp(-Math.max(1, gap) / 15), 0, 100) : x.cloud;
    let { sight, seen } = x; const g = [1, 2, 3, 4, 6, 9, 12].find(k => Math.max(1, gap) <= k);
    if (sight && near && gap >= 0 && g) { const c = VIS_NOW[g], q = c.b[0] * sight.q + c.b[1] * (Math.log(10) - lnKm(ob.vis)) + (ob.vis < 1000 ? c.b[2] : 0); sight = { ...sight, l: sight.l.map((v, i) => v + near * (c.a[i] + q - v)) }; }
    if (current && near >= 0.7 && now - ob.ts <= FRESH) seen = ob.vis; // istasyonun hemen yanı: ölçülen değer
    return finish({ ...x, t: x.t + d, lo: x.lo + d, hi: x.hi + d, pop, snowy, cloud, sight, seen });
  });
}
export const transferFactor = (km, dz) => Math.exp(-km / 110) * Math.exp(-Math.abs(dz || 0) / 300);

const RANK = ['clear', 'partly', 'mostly', 'cloudy', 'fog', 'drizzle', 'rain', 'sleet', 'snow', 'heavy', 'thunder'];
// Günün gerçek uçları saat başlarının arasında ve ortalamanın dışında kalır: Aralık arşivinden bulunan ek pay.
// En yüksek için sabit; en düşük için gece-gündüz farkı büyüdükçe (açık, durgun gece) artar.
export function dayEnds(max, min) { return { up: 0.45, down: clamp(1.14 + 0.82 * (max - min - 8) / 5, 0.2, 3) }; }
export function buildDaily(rows, fc, dayKey, now = 0) {
  const groups = new Map();
  for (const r of rows) { const k = dayKey(r.ts); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
  const index = new Map(fc.time.map((t, i) => [t, i]));
  const out = [];
  for (const [key, h] of groups) {
    if (h.length < 20 && key !== dayKey(now)) continue; // yedek kaynak günün ortasından başlar; bugün yine gösterilir
    const by = f => h.reduce((a, b) => f(b) > f(a) ? b : a), max = by(r => r.t), min = by(r => -r.t);
    const { up, down } = dayEnds(max.t, min.t);
    // Bugün için yalnızca kalan saatler sayılır; sabah yağıp geçen yağmur "yağacak" diye görünmez.
    const rest = h.filter(r => r.ts > now - HOUR), left = rest.length ? rest : h.slice(-1), lead = nearestLead(Math.max(0, (h[0].ts - now) / DAY) + 0.25);
    let yes = 0, all = 0, sum = 0, n = 0;
    for (const id in fc.models) {
      const v = left.map(r => clean('mm', fc.models[id].mm?.[index.get(r.ts) + 1])).filter(x => x !== null);
      if (v.length < left.length * 0.8) continue;
      const w = MODELS.find(m => m.id === id)?.prior ?? 0.15, t = v.reduce((a, b) => a + b, 0);
      all += w; n++; sum += w * t; if (t >= 0.3) yes += w;
    }
    const peak = Math.max(...left.map(r => r.pop)), full = left.length >= 18 && n >= 3;
    const cold = coldness(h.reduce((a, r) => a + r.t, 0) / h.length);
    const pop = full ? Math.round(Math.max(peak, chance(POP_DAY[lead], [1, yes / all, Math.sqrt(Math.min(sum / all, 25)), cold, cold * yes / all]))) : peak;
    const lit = left.filter(r => r.day), wet = left.filter(r => RANK.indexOf(r.kind) >= 5), span = lit.length >= 3 ? lit : left;
    let kind;
    if (wet.length >= Math.min(2, left.length)) {
      kind = wet.reduce((a, b) => RANK.indexOf(b.kind) > RANK.indexOf(a.kind) ? b : a).kind;
      if (kind === 'snow' && wet.filter(r => r.kind === 'snow').length < wet.length / 2) kind = 'sleet'; // yağışın çoğu yağmursa gün "karlı" sayılmaz
    }
    else if (pop >= 50) kind = condition({ ...left.reduce((a, b) => b.pop > a.pop ? b : a), wetAt: 0 }); // günün olasılığı yüksekse simge kuru kalmaz
    else { const c = span.reduce((a, b) => a + b.cloud, 0) / span.length, fog = span.filter(r => r.kind === 'fog').length > span.length / 2; kind = fog ? 'fog' : c >= 80 ? 'cloudy' : c >= 45 ? 'mostly' : c >= 18 ? 'partly' : 'clear'; }
    out.push({
      key, ts: h[0].ts, rows: h, part: h.length < 20, night: !lit.length, // part: günün başı elde yok; night: günden yalnızca gece kaldı
      max: max.t + up, min: min.t - down, minAt: min.ts, maxLo: max.lo + up, maxHi: max.hi + up, minLo: min.lo - down, minHi: min.hi - down, kind, pop,
      mm: left.reduce((a, r) => a + r.mm, 0), snowCm: left.reduce((a, r) => a + r.snowCm, 0), wind: Math.max(...h.map(r => r.wind ?? 0)),
      gust: h.some(r => r.gust !== null) ? Math.max(...h.map(r => r.gust ?? 0)) : null, uv: Math.max(...h.map(r => r.uv ?? 0)), sd: h.reduce((a, r) => a + r.sd, 0) / h.length,
    });
  }
  return out;
}

export function warnings(rows, now, daily = []) {
  const next = rows.filter(r => r.ts >= now - HOUR && r.ts < now + 48 * HOUR), out = [];
  if (!next.length) return out;
  const top = (f, lim) => { const r = next.reduce((a, b) => f(b) > f(a) ? b : a); return f(r) >= lim ? r : null; };
  const g = top(r => r.gust ?? 0, 62); if (g) out.push({ type: 'gust', ts: g.ts, v: g.gust, severe: g.gust >= 90 });
  let worst = null;
  for (let i = 0; i < next.length; i++) { const s = next.slice(i, i + 6).reduce((a, r) => a + r.mm, 0); if (s >= 20 && (!worst || s > worst.v)) worst = { type: 'rain', ts: next[i].ts, v: s, severe: s >= 50 }; }
  if (worst) out.push(worst);
  const th = next.find(r => r.kind === 'thunder'); if (th) out.push({ type: 'thunder', ts: th.ts });
  const sn = next.reduce((a, r) => a + r.snowCm, 0); if (sn >= 3) out.push({ type: 'snow', ts: next.find(r => r.snowCm > 0.05)?.ts ?? next[0].ts, v: sn, severe: sn >= 20 });
  const ice = next.find(r => r.kind === 'sleet' && r.ice >= 0.4 && r.t <= 1.5); if (ice) out.push({ type: 'ice', ts: ice.ts, severe: true });
  // Islak zemin (son 6 saatte yağış) ve 1,5 derece altı: Aralık sınaması OLCUM.md'de.
  const road = next.find(r => r.ts >= now && r.t <= 1.5 && rows.some(q => q.ts <= r.ts && q.ts >= r.ts - 6 * HOUR && q.pop >= 40)); if (road) out.push({ type: 'road', ts: road.ts, v: road.t });
  const hot = top(r => r.feels, 38); if (hot) out.push({ type: 'heat', ts: hot.ts, v: hot.feels, severe: hot.feels >= 43 });
  // Don, günlük listedeki en düşük sıcaklıkla aynı değeri kullanır; 48. saat günün ortasına düşerse o gün bütünüyle sayılır.
  const end = next.at(-1).ts, lows = daily.filter(d => d.ts <= end && d.minAt >= now - HOUR).map(d => ({ ts: d.minAt, t: d.min }));
  const cold = [...next, ...lows].reduce((a, b) => b.t < a.t ? b : a); if (cold.t < 0) out.push({ type: 'frost', ts: cold.ts, v: cold.t, severe: cold.t <= -15 });
  const fog = next.find(r => ok(r.vis) && r.vis < 1000); if (fog) out.push({ type: 'fog', ts: fog.ts });
  return out.sort((a, b) => (b.severe ? 1 : 0) - (a.severe ? 1 : 0) || a.ts - b.ts);
}
// Önümüzdeki 24 saatin yağışlı saatlerinde kar sınırının en alçak hâli. 300 m'lik pay ölçümden gelir (OLCUM.md).
export function snowLine(rows, elev, now) {
  let best = null;
  for (const r of rows) if (r.ts >= now - HOUR && r.ts < now + 24 * HOUR && r.pop >= 40) { const m = elev + (r.t - 2.2) / 0.0065; if (!best || m < best.m) best = { m, ts: r.ts }; }
  return best && { ts: best.ts, lo: Math.max(0, best.m - 300), hi: best.m + 300, here: elev >= best.m + 300 ? 'snow' : elev <= best.m - 300 ? 'rain' : 'both' };
}
