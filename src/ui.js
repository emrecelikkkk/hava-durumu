import { MODELS, sunTimes, moonPhase, warnings, snowLine, workHours, bestWindow } from './engine.js';
import { store, load, geocode, dayKeyFor, distance, fold } from './api.js';
import { PROVINCES, DISTRICTS } from './places.js';
import { scene, outfit, person, listWords } from './scene.js';

const $ = id => document.getElementById(id), HOUR = 3600;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const nf = (v, d = 0) => v.toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
const S = { place: store.get('place') ?? PROVINCES.find(p => p.name === 'İstanbul'), saved: store.get('saved') ?? [], f: store.get('unit') === 'F', d: null, i: 0, lead: 1, run: 0, day: null, hours: store.get('hours') ?? [8, 18], auto: store.get('auto') ?? /^Konumum/.test(store.get('place')?.name ?? ''), seen: 0, lost: false };
const deg = t => { const v = Math.round(S.f ? t * 1.8 + 32 : t); return (v === 0 ? 0 : v).toLocaleString('tr-TR').replace('-', '−') + '°'; };
const delta = (e, d = 1) => nf(S.f ? e * 1.8 : e, d) + '°';
const same = (a, b) => Math.abs(a.lat - b.lat) < 0.01 && Math.abs(a.lon - b.lon) < 0.01;
const formats = {};
const fmt = (ts, o, tz = S.place.tz) => (formats[tz + JSON.stringify(o)] ??= new Intl.DateTimeFormat('tr-TR', { timeZone: tz, ...o })).format(ts * 1000);
const clock = ts => fmt(ts, { hour: '2-digit', minute: '2-digit' });
const now = () => Date.now() / 1000;
const key = ts => dayKeyFor(S.place.tz)(ts);
function dayName(ts, long) {
  const k = key(ts); if (k === key(now())) return 'Bugün'; if (k === key(now() + 86400)) return 'Yarın';
  return fmt(ts, { weekday: long ? 'long' : 'short' });
}
const KIND = { clear: ['Güneşli', 'Açık'], partly: ['Az bulutlu'], mostly: ['Parçalı bulutlu'], cloudy: ['Kapalı'], fog: ['Sisli'], drizzle: ['Çisenti'], rain: ['Yağmurlu'], heavy: ['Kuvvetli yağmur'], sleet: ['Karla karışık yağmur'], snow: ['Karlı'], thunder: ['Gök gürültülü sağanak'] };
const say = (k, day = true) => KIND[k][day ? 0 : 1] ?? KIND[k][0];
// 1-5 km görüş, yağış yokken pustur.
const sky = h => say(h.kind, h.day) + (h.vis !== null && h.vis >= 1000 && h.vis < 5000 && ['clear', 'partly', 'mostly', 'cloudy'].includes(h.kind) ? ', puslu' : '');
const far = v => v >= 9500 ? '10 km üstü' : v < 1000 ? `${nf(Math.round(v / 50) * 50)} m` : `${nf(v / 1000, 1)} km`;
const WINDS = ['kuzey', 'kuzeydoğu', 'doğu', 'güneydoğu', 'güney', 'güneybatı', 'batı', 'kuzeybatı'];
const windName = d => WINDS[Math.round(d / 45) % 8];

function icon(k, day = true) {
  const sun = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="var(--sun)"/>` + [...Array(8)].map((_, i) => { const a = i * Math.PI / 4, c = Math.cos(a), s = Math.sin(a); return `<path d="M${x + c * (r + 3)} ${y + s * (r + 3)}L${x + c * (r + 6)} ${y + s * (r + 6)}" stroke="var(--sun)" stroke-width="2.4" stroke-linecap="round"/>`; }).join('');
  const moon = (x, y, s) => `<path transform="translate(${x} ${y}) scale(${s})" d="M4-10A10 10 0 1 0 9 5 8 8 0 0 1 4-10z" fill="#dfe6ff"/>`;
  const cloud = (x, y, s, c) => `<path transform="translate(${x} ${y}) scale(${s})" d="M-11 8a6.5 6.5 0 0 1-.6-13A9.500 9.500 0 0 1 6.500-6.500 7.300 7.300 0 0 1 10.500 8z" fill="${c}"/>`;
  const L = '#f1f6fb', D = '#b4c5d6';
  const drops = (n, w, l = 6) => [...Array(n)].map((_, i) => `<path d="M${20 - (n - 1) * 3.5 + i * 7} 28.500l-${l / 3} ${l}" stroke="var(--rain)" stroke-width="${w}" stroke-linecap="round"/>`).join('');
  const flakes = n => [...Array(n)].map((_, i) => `<circle cx="${20 - (n - 1) * 4 + i * 8}" cy="${31 + i % 2 * 3}" r="2" fill="var(--rain)"/>`).join('');
  const body = {
    clear: () => day ? sun(20, 20, 8.5) : moon(19, 20, 1.15), partly: () => (day ? sun(17, 16, 7) : moon(17, 15, .9)) + cloud(25, 26, .72, L),
    mostly: () => (day ? sun(13, 13, 5.5) : moon(14, 12, .75)) + cloud(21, 23, 1.05, L), cloudy: () => cloud(25, 15, .8, D) + cloud(19, 23, 1.1, L),
    fog: () => cloud(20, 15, 1, L) + '<path d="M7 28h26M11 34h20" stroke="' + D + '" stroke-width="2.600" stroke-linecap="round"/>',
    drizzle: () => cloud(20, 17, 1.1, L) + drops(2, 2, 3), rain: () => cloud(20, 17, 1.1, D) + drops(3, 2.4), heavy: () => cloud(20, 16, 1.1, D) + drops(4, 3, 8),
    sleet: () => cloud(20, 17, 1.1, D) + drops(1, 2.4) + '<circle cx="12" cy="32" r="2" fill="var(--rain)"/><circle cx="28" cy="32" r="2" fill="var(--rain)"/>',
    snow: () => cloud(20, 17, 1.1, L) + flakes(3), thunder: () => cloud(20, 16, 1.1, D) + '<path d="M21 23l-6 8h5l-2 7 8-10h-5l3-5z" fill="var(--sun)"/>',
  }[k]();
  return `<svg class="ic" viewBox="0 0 40 40" role="img" aria-label="${say(k, day)}">${body}</svg>`;
}
const arrow = d => d === null ? '' : `<svg class="wind" viewBox="0 0 12 12" style="transform:rotate(${Math.round(d)}deg)" aria-hidden="true"><path d="M6 12 1.500 1 6 3.500 10.500 1z"/></svg>`;

/* ---------- Sahne ---------- */
const mix = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f), hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), rgb = c => `rgb(${c.map(Math.round)})`;
let view = [], sceneKey = '', fitKey = '';
function stage(h) { // yalnızca değişince çizilir; animasyonlar baştan başlamaz
  const s = scene(h, moonPhase(h.ts), S.place.lat < 0), o = outfit(h), root = document.documentElement;
  if (s.key !== sceneKey) {
    sceneKey = s.key; $('scene').innerHTML = s.html;
    s.colors.forEach((c, i) => root.style.setProperty(['--s1', '--s2', '--s3', '--hill'][i], c)); document.querySelector('meta[name=theme-color]').content = s.colors[0];
  }
  if (o.key !== fitKey) { fitKey = o.key; $('person').innerHTML = person(o); }
  $('person').setAttribute('aria-label', `Havaya göre giyinmiş karakter: ${listWords(o.items)}`);
  $('wear').textContent = `${S.i ? `${$('when').textContent} için` : 'Şimdi'} çıkacaksanız: ${listWords(o.items)}.${o.windy ? ' Rüzgâr sert, savrulabilecek şeylere dikkat.' : ''}`;
}

/* ---------- Yazılar ---------- */
const from = h => { // 16:00 -> 16:00'dan sonra gibi eklerle uğraşmamak için yalın saat
  const d = dayName(h.ts, true); return (d === 'Bugün' ? '' : d.toLocaleLowerCase('tr') + ' ') + clock(h.ts); };
const RAINY = ['drizzle', 'rain', 'heavy', 'sleet', 'snow', 'thunder'];
function story(d) {
  const h = d.hourly.filter(r => r.ts >= now() - HOUR).slice(0, 25), wet = r => RAINY.includes(r.kind), word = r => r.kind === 'snow' ? 'Kar' : 'Yağış';
  if (!h.length) return '';
  const i = h.findIndex(wet); let s;
  if (i < 0) { const p = h.reduce((a, b) => b.pop > a.pop ? b : a); s = p.pop >= 25 ? `Yağış beklenmiyor ama ihtimal tümüyle sıfır değil: en yüksek ${from(p)} civarında, %${p.pop}.` : 'Önümüzdeki 24 saatte yağış beklenmiyor.'; }
  else { let e = i; while (e < h.length && (wet(h[e]) || (h[e + 1] && wet(h[e + 1])))) e++; s = i === 0 ? (e >= h.length ? `${word(h[i])} 24 saat boyunca aralıklarla sürüyor.` : `${word(h[i])} ${from(h[e])} civarına kadar sürüyor.`) : `${word(h[i])} ${from(h[i])} civarında başlıyor${e < h.length ? `, ${from(h[e])} civarında bitiyor` : ''}.`; }
  const a = d.daily.find(x => x.key === key(now())), b = d.daily.find(x => x.key === key(now() + 86400));
  if (a?.rows.length >= 20 && b) { const u = t => Math.round(S.f ? t * 1.8 + 32 : t), f = u(b.max) - u(a.max); s += Math.abs(f) < 2 ? ' Yarın sıcaklık bugünküne yakın.' : ` Yarın bugünden ${Math.abs(f)}° daha ${f > 0 ? 'sıcak' : 'soğuk'}.`; }
  return s;
}
function readout() {
  const h = view[S.i] ?? view[0], live = S.i === 0, day = S.d.daily.find(x => x.key === key(h.ts));
  $('when').textContent = live ? 'Şu an' : `${dayName(h.ts, true)} ${clock(h.ts)}`;
  $('temp').textContent = deg(h.t); $('cond').textContent = sky(h);
  $('range').innerHTML = day ? `<b>En yüksek ${deg(Math.max(day.max, h.t))}</b> <b>En düşük ${deg(Math.min(day.min, h.t))}</b>` : '';
  $('feels').textContent = `Hissedilen ${deg(h.feels)}`;
  $('scrub').value = S.i; $('scrub').setAttribute('aria-valuetext', `${$('when').textContent}, ${deg(h.t)}, ${sky(h)}`);
  stage(h);
}
const rainText = r => r.pop >= 15 ? '%' + r.pop : '';
const hourCell = (r, i, a) => { const first = i && key(r.ts) !== key(a[i - 1].ts); return `<div class="hour"><p${first ? ' class="day"' : ''}>${first ? esc(dayName(r.ts)) : clock(r.ts)}</p>${icon(r.kind, r.day)}<p class="t">${deg(r.t)}</p><p class="w">${rainText(r)}</p><p title="Rüzgâr, km/sa">${arrow(r.dir)}${r.wind === null ? '' : nf(r.wind)}</p></div>`; };
function hours(list) { // simgeler, altında sıcaklık çizgisi, altında yağış olasılığı
  const W = 62, lo = Math.min(...list.map(r => r.t)), hi = Math.max(...list.map(r => r.t)), y = t => 80 - (t - lo) / Math.max(4, hi - lo) * 48, x = i => W * (i + .5);
  let d = `M${x(0)} ${y(list[0].t)}`; for (let i = 1; i < list.length; i++) { const m = (x(i - 1) + x(i)) / 2; d += `C${m} ${y(list[i - 1].t)} ${m} ${y(list[i].t)} ${x(i)} ${y(list[i].t)}`; }
  return `<div class="strip">${list.map(hourCell).join('')}<svg width="${W * list.length}" height="96" aria-hidden="true"><defs><linearGradient id="lg" x2="0" y2="1"><stop stop-color="#ffd27a" stop-opacity=".4"/><stop offset="1" stop-color="#ffd27a" stop-opacity="0"/></linearGradient></defs><path d="${d}V96H${x(0)}z" fill="url(#lg)"/><path d="${d}" fill="none" stroke="var(--warm)" stroke-width="3"/>${list.map((r, i) => `<circle cx="${x(i)}" cy="${y(r.t)}" r="3.500" fill="#fff"/><text x="${x(i)}" y="${y(r.t) - 11}">${deg(r.t)}</text>`).join('')}</svg></div>`;
}
function rain(list) {
  const sum = list.reduce((a, r) => a + r.mm, 0), top = Math.max(...list.map(r => r.mm)), at = list.findIndex(r => r.mm === top), scale = Math.max(1, top);
  if (sum < 0.1) return '<h2>Saatlik yağış</h2><p>Önümüzdeki 24 saatte ölçülebilir yağış görünmüyor.</p>';
  const mm = v => `${nf(v, v < 10 ? 1 : 0)} mm`;
  if (!list.some(r => RAINY.includes(r.kind))) return `<h2>Saatlik yağış</h2><p>Önümüzdeki 24 saatte yağış beklenmiyor. Yalnızca bazı modeller toplam ${mm(sum)} kadar çok hafif yağış veriyor.</p>`;
  return `<h2>Saatlik yağış</h2><p>24 saatte toplam ${mm(sum)}. En yoğun saat ${clock(list[at].ts)}.</p><div class="bars" role="img" aria-label="Saatlik yağış: ${list.filter(r => r.mm >= .1).map(r => `${clock(r.ts)} ${mm(r.mm)}`).join(', ')}">${list.map((r, i) => `<i style="height:${r.mm / scale * 100}%" title="${clock(r.ts)}: ${mm(r.mm)}, %${r.pop}">${i === at ? `<b>${mm(top)}</b>` : ''}</i>`).join('')}</div><div class="axis">${[0, 6, 12, 18].map(i => `<span>${list[i] ? clock(list[i].ts) : ''}</span>`).join('')}</div>`;
}
const tone = t => { const s = [[-10, '#6a7fd6'], [0, '#4f9bd9'], [10, '#3fae9f'], [18, '#d9b13b'], [27, '#ec8a2c'], [36, '#d8402a']]; let i = s.findIndex(x => x[0] > t); if (i < 0) return s.at(-1)[1]; if (!i) return s[0][1]; return rgb(mix(hex(s[i - 1][1]), hex(s[i][1]), (t - s[i - 1][0]) / (s[i][0] - s[i - 1][0]))); };
function days(d) {
  const list = d.daily.filter(x => x.key >= key(now())).slice(0, 10); if (!list.length) return '';
  const lo = Math.min(...list.map(x => x.min)), hi = Math.max(...list.map(x => x.max), lo + 1), p = t => (t - lo) / (hi - lo) * 100;
  return list.map(x => {
    const mid = x.rows.find(r => r.elev === Math.max(...x.rows.map(q => q.elev))), s = sunTimes(x.ts, x.ts + 86400, S.place.lat, S.place.lon), water = x.snowCm >= 1 ? `${nf(x.snowCm)} cm kar` : x.mm >= 0.1 ? `${nf(x.mm, x.mm < 10 ? 1 : 0)} mm` : '';
    const f = [s.rise && s.set ? `Gün doğumu ${clock(s.rise)}, gün batımı ${clock(s.set)}.` : '', x.gust === null ? `En sert rüzgâr ${nf(x.wind)} km/sa.` : `En sert rüzgâr hamlesi ${nf(x.gust)} km/sa.`, x.uv >= 1 ? `UV en çok ${nf(x.uv)}.` : '', `En yüksek sıcaklık büyük olasılıkla ${deg(x.maxLo)} ile ${deg(x.maxHi)} arasında.`].filter(Boolean).join(' ');
    return `<details data-k="${x.key}"><summary><span><b>${esc(dayName(x.ts, true))}</b><small>${fmt(mid.ts, { day: 'numeric', month: 'long' })}</small></span><span class="wet">${x.pop >= 15 ? `%${x.pop}${water ? `<span>${water}</span>` : ''}` : ''}</span>${icon(x.kind)}<span class="n">${deg(x.min)}</span><span class="track"><i style="left:${p(x.min)}%;width:${Math.max(3, p(x.max) - p(x.min))}%;background:linear-gradient(90deg,${tone(x.min)},${tone(x.max)})"></i></span><span class="n x">${deg(x.max)}</span></summary><div class="open"><p>${f}</p><div class="eight">${x.rows.filter((_, i) => i % 3 === 0).slice(0, 8).map(r => hourCell(r, 0, [])).join('')}</div></div></details>`;
  }).join('');
}
function trust(d) {
  const o = d.ob, ob = o && now() - o.ts < 2 * HOUR && d.transfer > .1 ? `<p class="ob">${esc(d.station.name)} istasyonu ${clock(o.ts)} ölçümü: ${deg(o.t)}${o.snow ? ', kar yağıyor' : o.rain ? ', yağmur yağıyor' : ''}</p>` : '';
  if (d.pending) return `<h2>Tahminin ne kadar tuttuğu ölçülüyor</h2><p>En yakın istasyonun son 45 günlük ölçümleri, o günler için verilmiş tahminlerle karşılaştırılıyor.</p>`;
  const t = d.cal?.tests?.find(x => x.lead === S.lead) ?? d.cal?.tests?.[0];
  if (!t) return `<h2>Bu yer için isabet ölçülemedi</h2>${ob}<p>${d.source === 'metno' ? 'Ana kaynak yanıt vermediği için tahmin yalnızca Norveç Meteoroloji Enstitüsü’nden geliyor.' : `Yakında yeterli ölçüm veren bir istasyon yok ya da geçmiş tahminler şu an alınamıyor. Tahmin ${d.count} modelin ağırlıklı ortalaması${d.ob && d.transfer > .1 ? '; ilk saatler yakındaki istasyonun son ölçümüyle düzeltildi' : ''}.`}</p>`;
  const rows = [['Bu uygulama', t.mae, 1], ...Object.entries(t.models).map(([id, e]) => [MODELS.find(m => m.id === id)?.name ?? id, e, 0]).sort((a, b) => a[1] - b[1])], top = Math.max(...rows.map(r => r[1])), st = d.cal.station;
  return `<h2>Tahmin geçmişte ne kadar tuttu?</h2>${ob}<p class="err1">${delta(t.mae)}</p><p>${t.lead} gün önceden verilen sıcaklık tahmininin ortalama hatası. Saatlerin %${nf(t.within2 * 100)} kadarında hata ${delta(2, S.f ? 1 : 0)} ya da daha azdı.</p><div class="tabs" role="group" aria-label="Kaç gün önceden">${d.cal.tests.map(x => `<button type="button" data-lead="${x.lead}" aria-pressed="${x === t}">${x.lead} gün</button>`).join('')}</div>${rows.map(([n, e, u]) => `<div class="err2${u ? ' us' : ''}"><span>${n}</span><i style="width:${e / top * 100}%"></i><span>${delta(e)}</span></div>`).join('')}<small>Kısa çubuk daha iyi. ${esc(st.name)} istasyonunun ${nf(t.n)} saatlik ölçümüyle, yalnızca o gün bilinenler kullanılarak hesaplandı (${nf(st.km)} km uzakta).${st.km > 25 || d.transfer < .55 ? ' İstasyon uzak ya da farklı yükseklikte; bulunduğunuz yerde hata daha yüksek olabilir.' : ''}</small>`;
}
const AQI = v => v <= 20 ? 'İyi' : v <= 40 ? 'Makul' : v <= 60 ? 'Orta' : v <= 80 ? 'Kötü' : v <= 100 ? 'Çok kötü' : 'Aşırı kötü';
function facts(d) {
  const h = view[0], t0 = d.daily.find(x => x.key === key(now())), s = t0 ? sunTimes(t0.ts, t0.ts + 86400, S.place.lat, S.place.lon) : {}, uv = t0?.uv ?? 0, len = s.rise && s.set ? s.set - s.rise : 0;
  const later = d.hourly.find(r => r.ts >= h.ts + 3 * HOUR), dp = later && h.press !== null && later.press !== null ? later.press - h.press : 0;
  const l0 = snowLine(d.hourly, d.elev ?? 0, now()), m50 = v => nf(Math.round(v / 50) * 50);
  const l = [
    ['Rüzgâr', h.wind === null ? null : `${arrow(h.dir)}${nf(h.wind)} km/sa`, `${h.dir === null ? '' : windName(h.dir) + ' yönünden'}${h.gust === null ? '' : `${h.dir === null ? '' : ', '}hamle ${nf(h.gust)} km/sa`}`],
    ['Nem', h.rh === null ? null : `%${nf(h.rh)}`, h.dew === null ? '' : `çiy noktası ${deg(h.dew)}`],
    ['UV, günün en yükseği', nf(uv), uv < 3 ? 'korunma gerekmez' : uv < 6 ? 'öğlen gölgede kalın' : uv < 8 ? 'güneş kremi ve şapka' : 'öğlen güneşe çıkmayın'],
    ['Hava kalitesi', d.air ? nf(d.air.european_aqi) : null, d.air ? `${AQI(d.air.european_aqi)}, PM2,5: ${nf(d.air.pm2_5)} µg/m³` : ''],
    ['Basınç', h.press === null ? null : `${Math.round(h.press)} hPa`, dp > 1 ? '3 saatte yükselecek' : dp < -1 ? '3 saatte düşecek' : '3 saat boyunca sabit'],
    ['Görüş mesafesi', h.vis === null ? null : h.seen != null || h.vis >= 9500 ? far(h.vis) : h.vis < 1000 ? '1 km altı' : `yaklaşık ${far(h.vis)}`, [h.vis < 1000 ? 'trafikte dikkat' : '', d.ob && d.ob.vis != null && now() - d.ob.ts < 1.5 * HOUR ? `${esc(d.station.name)} (${nf(d.station.km)} km) ${clock(d.ob.ts)} ölçümü: ${far(d.ob.vis)}` : 'Yakında güncel ölçüm yok, bu yalnızca tahmin'].filter(Boolean).join('. ')],
    ...(l0 ? [['Kar sınırı', l0.hi < 100 ? 'deniz seviyesi' : `${m50(l0.lo)}–${m50(l0.hi)} m`, `${dayName(l0.ts, true)} ${clock(l0.ts)} civarındaki yağışta. ${{ snow: 'Burada kar beklenir', rain: 'Burada yağmur beklenir', both: 'Burada kar da yağmur da olabilir' }[l0.here]}`]] : []),
    ['Gün doğumu', s.rise ? clock(s.rise) : null, s.set ? `gün batımı ${clock(s.set)}` : ''],
    ['Gün uzunluğu', len > 0 ? `${Math.floor(len / HOUR)} sa ${Math.round(len % HOUR / 60)} dk` : null, 'gün doğumundan batımına'],
  ];
  return l.filter(x => x[1] !== null).map(([a, b, c]) => `<div><dt>${a}</dt><dd>${b}</dd><dd>${c}</dd></div>`).join('');
}
function alertText(w) {
  const at = `${dayName(w.ts, true)} ${clock(w.ts)} civarı`, n = nf(Math.abs(w.v ?? 0));
  return { gust: ['Kuvvetli rüzgâr', `${at} hamle ${n} km/sa.`], rain: ['Yoğun yağış', `${at} başlayarak 6 saatte ${n} mm.`], thunder: ['Gök gürültülü sağanak', `${at}.`], snow: ['Kar', `${at} başlayarak toplam ${n} cm.`], ice: ['Buzlanma', `${at} donan yağmur. Yollar çok kaygan olabilir.`],
    road: ['Yolda buzlanma riski', `${at} ıslak zemin donabilir. Köprü ve gölgede kalan yollara dikkat.`], heat: ['Aşırı sıcak', `${at} hissedilen ${deg(w.v)}.`], frost: ['Don', `${at} ${deg(w.v)}.`], fog: ['Sis', `${at} görüş 1 km altına düşebilir.`] }[w.type];
}

// Saha planı: seçilen çalışma saatlerini tek tek değerlendirir.
const WHY = { thunder: 'Gök gürültülü sağanak', snow: 'Kar', rain: 'Yağmur', maybe: 'Yağış ihtimali', wind: 'Kuvvetli rüzgâr', fog: 'Sis', ice: 'Buzlanma riski', cold: 'Soğuk', heat: 'Sıcak' };
const span = (a, b) => `${clock(a)}–${clock(b)}`;
function plan() {
  const d = S.d; if (!d) return;
  const [w0, w1] = S.hours, t = now(), dayRows = n => { const k = key(t + n * 86400); return d.hourly.filter(r => key(r.ts) === k && +fmt(r.ts, { hour: '2-digit', hourCycle: 'h23' }) >= w0 && +fmt(r.ts, { hour: '2-digit', hourCycle: 'h23' }) < w1 && r.ts > t - HOUR); };
  const today = dayRows(0), day = S.day ?? (today.length ? 0 : 1), rows = day ? dayRows(1) : today;
  $('worktitle').textContent = day ? 'Yarın sahada' : 'Bugün sahada';
  for (const b of document.querySelectorAll('#work [data-day]')) b.setAttribute('aria-pressed', +b.dataset.day === day);
  $('where').innerHTML = S.auto ? (S.lost ? '<b>Konumunuz şu an alınamadı.</b> Plan son bilinen yeriniz için.' : 'Plan bulunduğunuz yer için; uygulama açıldıkça konumunuz yenilenir.') : `Plan ${esc(S.place.name)} için. <button type="button" id="follow">Bulunduğum yeri izle</button>`;
  if (!rows.length) { $('plan').innerHTML = '<p class="say">Bugünkü çalışma saatleriniz bitti.</p>'; return; }
  const ids = new Set(rows.map(r => r.ts)), h = workHours(d.hourly, rows[0].ts, rows.at(-1).ts + 1).filter(x => ids.has(x.r.ts)), b = bestWindow(h);
  const say = !b ? 'Uygun bir aralık görünmüyor.' : b.level === 0 ? (b.all ? `${span(b.from, b.to)} arasının tamamı uygun görünüyor.` : `En uygun aralık ${span(b.from, b.to)}.`) : `Sorunsuz aralık yok. Dikkatle çalışılabilecek aralık ${span(b.from, b.to)}.`;
  const lines = Object.keys(WHY).map(k => {
    const x = h.filter(q => q.why[k]); if (!x.length) return '';
    const runs = []; for (const q of x) { const l = runs.at(-1); if (l && l[1] === q.r.ts) l[1] += HOUR; else runs.push([q.r.ts, q.r.ts + HOUR]); }
    const top = f => Math.max(...x.map(q => f(q.r))), mm = x.reduce((a, q) => a + q.r.mm, 0), cm = x.reduce((a, q) => a + q.r.snowCm, 0);
    const more = { rain: `en çok %${top(r => r.pop)}, toplam ${nf(mm, 1)} mm`, snow: `en çok %${top(r => r.pop)}${cm >= .5 ? `, toplam ${nf(cm)} cm` : ''}`, thunder: `en çok %${top(r => r.pop)}`, maybe: `en çok %${top(r => r.pop)}`, wind: top(r => r.gust ?? 0) ? `hamle ${nf(top(r => r.gust ?? 0))} km/sa` : `${nf(top(r => r.wind ?? 0))} km/sa`, fog: 'görüş 1 km altına düşebilir', ice: 'ıslak zemin donabilir', cold: `hissedilen ${deg(-top(r => -r.feels))}`, heat: `hissedilen ${deg(top(r => r.feels))}` }[k];
    return `<li><b>${WHY[k]}:</b> ${runs.map(r => span(...r)).join(', ')}, ${more}</li>`;
  }).join('');
  const notes = []; if (d.stale) notes.push('Bu tahmin güncel değil; yola çıkmadan yenileyin.'); if (d.source === 'metno') notes.push('<b>Plan şu an tek yedek kaynağa dayanıyor</b> ve değişebilir. Ana kaynak gelince yenilenir; karar vermeden yeniden bakın.'); if (rows.some(r => r.gust === null)) notes.push('Rüzgâr hamlesi verisi eksik; plan ortalama rüzgâra göre.');
  if (d.source !== 'metno') notes.push('Geçmiş ölçümde bir gün önceden kuru denen saatlerin yaklaşık %94’ü kuru çıktı. Çıkmadan önce yeniden bakın.');
  $('plan').innerHTML = `<p class="say">${say}</p><div class="cells" role="img" aria-label="${h.map(q => `${clock(q.r.ts)} ${['uygun', 'dikkat', 'zor'][q.level]}`).join(', ')}">${h.map(q => `<span class="l${q.level}"><i>${['✓', '!', '✕'][q.level]}</i>${fmt(q.r.ts, { hour: '2-digit' })}</span>`).join('')}</div>${lines ? `<ul>${lines}</ul>` : ''}${notes.map(n => `<small>${n}</small>`).join('')}`;
}
/* ---------- Çizim ---------- */
// "Uyarı yok" yalnızca bakılabilen veri için söylenir; eksik ya da eski veri açıkça yazılır.
function alerts() {
  const d = S.d; if (!d) return;
  const t = now(), w = warnings(d.hourly, t), next = d.hourly.filter(r => r.ts >= t && r.ts < t + 48 * HOUR), noGust = next.filter(r => r.gust === null).length > next.length / 4, notes = [];
  if (d.stale) notes.push('Bu tahmin güncel değil; yeni çıkan tehlikeler burada görünmeyebilir.');
  if (noGust) notes.push('Şu an rüzgâr hamlesi verisi eksik; kuvvetli rüzgâr uyarısı hesaplanamıyor.');
  if (w.length) notes.push('Yukarıdaki uyarıları uygulama tahminden hesaplar, resmî değildir.');
  else if (!notes.length) notes.push('Uygulamanın tahmininde önümüzdeki 48 saat için uyarı gerektiren bir durum görünmüyor. Bu, resmî uyarı olmadığı anlamına gelmez.');
  $('alerts').innerHTML = w.map(x => { const [a, p] = alertText(x); return `<p class="${x.severe ? 'severe' : ''}"><b>${a}</b>${p}</p>`; }).join('') + notes.map(n => `<small>${n}</small>`).join('');
  $('official').querySelector('span').hidden = d.place.tz !== 'Europe/Istanbul';
}
function status() {
  const d = S.d; if (!d) return;
  const h = Math.round((now() - d.at) / HOUR), t = clock(d.at) + (h >= 12 ? ` (${h} saat önce)` : '');
  $('status').innerHTML = (d.stale ? `<span class="bad">Bağlantı kurulamadı. Gördüğünüz tahmin saat ${t} verisi.</span>` : `Saat ${t} güncellendi`) + ' <button type="button" id="again">Yenile</button>';
}
function render() {
  const d = S.d; $('hero').classList.remove('wait');
  const all = d.hourly, s = Math.max(0, all.findIndex(r => r.ts > now()) - 1), f = Math.min(1, Math.max(0, (now() - all[s].ts) / HOUR)), b = all[s + 1];
  view = all.slice(s, s + 25);
  if (b) { const a = view[0], n = { ...a }; for (const k of ['t', 'lo', 'hi', 'feels', 'rh', 'dew', 'press', 'wind', 'gust', 'cloud', 'elev']) if (a[k] !== null && b[k] !== null) n[k] = a[k] + (b[k] - a[k]) * f; view[0] = n; }
  S.i = Math.min(S.i, view.length - 1); $('scrub').max = view.length - 1;
  $('story').textContent = story(d); readout(); status();
  alerts();
  const left = $('hourlist').scrollLeft; $('hourlist').innerHTML = hours([view[0], ...all.slice(s + 1, s + 49)]); $('hourlist').scrollLeft = left; $('rain').innerHTML = rain(all.slice(s, s + 24));
  const open = [...document.querySelectorAll('details[open]')].map(e => e.dataset.k);
  $('daylist').innerHTML = days(d); for (const e of document.querySelectorAll('details')) e.open = open.includes(e.dataset.k);
  $('trust').innerHTML = trust(d); $('facts').innerHTML = facts(d); plan();
  $('foot').innerHTML = `<p>${d.source === 'metno' ? 'Kaynak: MET Norway (yedek kaynak).' : `Kaynak: Open-Meteo üzerinden ${MODELS.map(m => m.name).join(', ')}. Şu an ${d.count} model kullanılıyor.`} İstasyon ölçümleri: Iowa State Üniversitesi METAR arşivi. Hava kalitesi: CAMS.</p><p>Hiçbir tahmin kesin değildir; üçüncü günden sonra belirsizlik hızla artar. Uçuş, denizcilik ve can güvenliği kararlarında resmî kurumları esas alın.</p>`;
}
function chrome() {
  const p = S.place, has = S.saved.some(x => same(x, p));
  $('name').textContent = p.name; $('save').textContent = has ? 'Kayıtlı' : 'Kaydet'; $('save').setAttribute('aria-pressed', has);
  $('unit').textContent = S.f ? '°F' : '°C'; document.title = `${p.name} hava durumu`;
  $('saved').innerHTML = S.saved.map((x, i) => `<button type="button" data-i="${i}" aria-current="${same(x, p)}">${esc(x.name)}</button>`).join('');
}
async function go(p, { force = false, quiet = false } = {}) {
  const run = ++S.run, moved = !same(p, S.place) || !S.d;
  S.place = p; store.set('place', p); chrome();
  if (moved) { S.i = 0; $('hero').classList.add('wait'); $('status').textContent = 'Tahmin alınıyor…'; for (const id of ['alerts', 'hourlist', 'rain', 'daylist', 'trust', 'facts', 'range', 'plan', 'where']) $(id).innerHTML = ''; $('story').textContent = $('wear').textContent = ''; $('temp').textContent = '–'; $('cond').textContent = $('feels').textContent = $('when').textContent = ''; view = []; S.d = null; }
  else if (!quiet) $('status').textContent = 'Yenileniyor…';
  try { await load(p, { force, onUpdate: d => { if (run !== S.run) return; S.d = d; render(); } }); }
  catch (e) {
    if (run !== S.run) return; console.error(e); $('hero').classList.remove('wait');
    if (S.d) { S.d.stale = true; status(); alerts(); plan(); } else { $('status').innerHTML = `<span class="bad">${navigator.onLine === false ? 'İnternet bağlantısı yok.' : 'Hava durumu kaynaklarına ulaşılamadı.'}</span> Bağlantı gelince kendiliğinden yeniden denenecek. <button type="button" id="again">Şimdi dene</button>`; }
  }
}

/* ---------- Arama ve etkileşim ---------- */
let hits = [], pick = -1, timer, asked = 0;
function list(msg) {
  $('found').innerHTML = hits.map((h, i) => `<li role="option" id="o${i}" data-i="${i}" aria-selected="${i === pick}">${esc(h.name)}<small>${esc(h.area)}</small></li>`).join('') || (msg ? `<li class="none">${msg}</li>` : '');
  const open = !!$('found').innerHTML; $('found').hidden = !open; $('q').setAttribute('aria-expanded', open); pick >= 0 ? $('q').setAttribute('aria-activedescendant', 'o' + pick) : $('q').removeAttribute('aria-activedescendant');
}
async function find() {
  const s = $('q').value.trim(), id = ++asked; if (s.length < 2) { hits = []; pick = -1; list(); return; }
  const local = [...PROVINCES, ...DISTRICTS].filter(p => fold(p.name).startsWith(fold(s))).slice(0, 5); hits = local; pick = hits.length ? 0 : -1; list('Aranıyor…');
  try { const r = await geocode(s); if (id !== asked) return; hits = [...local, ...r.filter(x => !local.some(l => fold(l.name) === fold(x.name) && distance(l.lat, l.lon, x.lat, x.lon) < 40))].slice(0, 8); pick = hits.length ? 0 : -1; list('Eşleşen yer yok. Yazımı kontrol edin.'); }
  catch { if (id === asked) list('Arama servisine ulaşılamadı. İl adıyla deneyin.'); }
}
function choose(i) { const p = hits[i]; if (!p) return; asked++; clearTimeout(timer); hits = []; pick = -1; $('q').value = ''; list(); $('q').blur(); track(false); go(p); }
$('q').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(find, 220); });
$('q').addEventListener('keydown', e => { if (e.key === 'Escape') { asked++; hits = []; list(); } if (!hits.length || !/^Arrow(Up|Down)$/.test(e.key)) return; e.preventDefault(); pick = (pick + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length; list(); });
$('search').addEventListener('submit', async e => { e.preventDefault(); if (!hits.length) { clearTimeout(timer); await find(); } choose(Math.max(0, pick)); });
$('found').addEventListener('pointerdown', e => { const l = e.target.closest('li[data-i]'); if (l) { e.preventDefault(); choose(+l.dataset.i); } });
$('q').addEventListener('blur', () => { $('found').hidden = true; $('q').setAttribute('aria-expanded', false); });
$('q').addEventListener('focus', () => { if (hits.length) list(); });
const track = on => { S.auto = on; S.lost = false; store.set('auto', on); };
// quiet: uygulama açılınca kendiliğinden; 1 km'den az yer değişimi yeni tahmin istemez.
function locate(quiet) {
  const fail = m => { if (quiet) { S.lost = true; plan(); } else $('status').innerHTML = `<span class="bad">${m}</span>`; };
  if (!navigator.geolocation) return fail('Bu tarayıcı konum paylaşmıyor. Yerinizi aramadan seçin.');
  S.seen = now(); if (!quiet) $('status').textContent = 'Konum alınıyor…';
  navigator.geolocation.getCurrentPosition(({ coords: c }) => {
    if (quiet && !S.auto) return; // beklerken başka yer seçildi
    track(true);
    if (/^Konumum/.test(S.place.name) && distance(c.latitude, c.longitude, S.place.lat, S.place.lon) < 1) { if (S.d) { status(); plan(); } else go(S.place); return; }
    const near = [...PROVINCES, ...DISTRICTS].map(p => [distance(c.latitude, c.longitude, p.lat, p.lon), p]).sort((a, b) => a[0] - b[0])[0];
    go({ name: near[0] < 60 ? `Konumum, ${near[1].name}` : 'Konumum', area: '', lat: +c.latitude.toFixed(3), lon: +c.longitude.toFixed(3), tz: Intl.DateTimeFormat().resolvedOptions().timeZone });
  }, e => fail(e.code === 1 ? 'Konum izni verilmedi. Tarayıcı ayarından izin verin ya da yerinizi arayın.' : 'Konum bulunamadı. Yerinizi aramadan seçin.'), { timeout: 12000, maximumAge: quiet ? 12e4 : 0, enableHighAccuracy: !quiet });
}
$('locate').addEventListener('click', () => locate());
$('where').addEventListener('click', e => { if (e.target.id === 'follow') locate(); });
$('work').addEventListener('click', e => { const b = e.target.closest('[data-day]'); if (b) { S.day = +b.dataset.day; plan(); } });
for (const [id, i] of [['w0', 0], ['w1', 1]]) {
  $(id).innerHTML = [...Array(25)].map((_, h) => h).filter(h => i ? h > 0 : h < 24).map(h => `<option value="${h}">${String(h).padStart(2, '0')}:00</option>`).join(''); $(id).value = S.hours[i];
  $(id).addEventListener('change', e => { S.hours[i] = +e.target.value; if (S.hours[1] <= S.hours[0]) { if (i) S.hours[0] = S.hours[1] - 1; else S.hours[1] = S.hours[0] + 1; } $('w0').value = S.hours[0]; $('w1').value = S.hours[1]; store.set('hours', S.hours); plan(); });
}
$('unit').addEventListener('click', () => { S.f = !S.f; store.set('unit', S.f ? 'F' : 'C'); chrome(); if (S.d) render(); });
$('save').addEventListener('click', () => { const p = S.place; S.saved = S.saved.some(x => same(x, p)) ? S.saved.filter(x => !same(x, p)) : [...S.saved, p]; store.set('saved', S.saved); chrome(); });
$('saved').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { track(false); go(S.saved[+b.dataset.i]); } });
$('scrub').addEventListener('input', e => { S.i = +e.target.value; if (view.length) readout(); });
$('status').addEventListener('click', e => { if (e.target.id === 'again') go(S.place, { force: true }); });
$('trust').addEventListener('click', e => { const b = e.target.closest('[data-lead]'); if (b) { S.lead = +b.dataset.lead; $('trust').innerHTML = trust(S.d); $('trust').querySelector(`[data-lead="${S.lead}"]`)?.focus(); } });
const refresh = () => { if (document.visibilityState === 'visible' && S.auto && now() - S.seen > 600) locate(true); if (document.visibilityState === 'visible' && (!S.d || S.d.stale || now() - S.d.at > (S.d.source === 'metno' ? 300 : 900))) go(S.place, { quiet: true }); };
document.addEventListener('visibilitychange', refresh); addEventListener('online', refresh); setInterval(refresh, 60000);
setInterval(() => { if (S.d && S.i === 0 && document.visibilityState === 'visible') render(); }, 300000);
// Sahne ekrandan çıkınca animasyonlar durur: pil ve akıcılık için.
new IntersectionObserver(e => document.body.classList.toggle('calm', !e[0].isIntersecting), { rootMargin: '-120px' }).observe($('hero'));
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
go(S.place);
if (S.auto) locate(true);
