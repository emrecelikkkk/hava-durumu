import { MODELS, sunTimes, moonPhase, warnings } from './engine.js';
import { store, load, geocode, dayKeyFor, distance, fold } from './api.js';
import { PROVINCES, DISTRICTS } from './places.js';

const $ = id => document.getElementById(id), HOUR = 3600;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const nf = (v, d = 0) => v.toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
const S = { place: store.get('place') ?? PROVINCES.find(p => p.name === 'İstanbul'), saved: store.get('saved') ?? [], f: store.get('unit') === 'F', d: null, i: 0, lead: 1, run: 0 };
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
const WINDS = ['kuzey', 'kuzeydoğu', 'doğu', 'güneydoğu', 'güney', 'güneybatı', 'batı', 'kuzeybatı'];
const windName = d => WINDS[Math.round(d / 45) % 8];

function icon(k, day = true) {
  const sun = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="var(--sun)"/>` + [...Array(8)].map((_, i) => { const a = i * Math.PI / 4, c = Math.cos(a), s = Math.sin(a); return `<path d="M${x + c * (r + 3)} ${y + s * (r + 3)}L${x + c * (r + 6)} ${y + s * (r + 6)}" stroke="var(--sun)" stroke-width="2.4" stroke-linecap="round"/>`; }).join('');
  const moon = (x, y, s) => `<path transform="translate(${x} ${y}) scale(${s})" d="M4-10A10 10 0 1 0 9 5 8 8 0 0 1 4-10z" fill="light-dark(#5a6fa8,#c9d4f5)"/>`;
  const cloud = (x, y, s, c) => `<path transform="translate(${x} ${y}) scale(${s})" d="M-11 8a6.5 6.5 0 0 1-.6-13A9.500 9.500 0 0 1 6.500-6.500 7.300 7.300 0 0 1 10.500 8z" fill="${c}"/>`;
  const L = 'light-dark(#9fb3bf,#8fa5b3)', D = 'light-dark(#6d828f,#6b8291)';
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

/* ---------- Gökyüzü ve sıcaklık sırtı ---------- */
const mix = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f), hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), rgb = c => `rgb(${c.map(Math.round)})`;
const SKY = [[-14, '#0a1233', '#1a2756'], [-7, '#182357', '#4d4a86'], [-1, '#33477f', '#d1785a'], [5, '#2d6199', '#e9ad72'], [14, '#1f66a6', '#7db6de'], [90, '#175d9e', '#79b8e6']].map(([e, a, b]) => [e, hex(a), hex(b)]);
function skyAt(elev, cloud) {
  let i = SKY.findIndex(s => s[0] > elev); if (i < 0) i = SKY.length - 1; if (i === 0) i = 1;
  const a = SKY[i - 1], b = SKY[i], f = Math.min(1, Math.max(0, (elev - a[0]) / (b[0] - a[0]))), lit = Math.min(1, Math.max(0, (elev + 8) / 16)), g = Math.max(0, cloud / 100 - 0.25) / 0.75 * 0.85;
  return [mix(mix(a[1], b[1], f), mix(hex('#141c2c'), hex('#43586a'), lit), g), mix(mix(a[2], b[2], f), mix(hex('#242e40'), hex('#93a5b1'), lit), g)];
}
let view = [];
const rand = n => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };
function drawSky() {
  const cv = $('sky'), W = $('hero').clientWidth, H = $('hero').clientHeight, r = Math.min(2, devicePixelRatio || 1);
  if (!view.length || !W) return;
  cv.width = W * r; cv.height = H * r;
  const c = cv.getContext('2d'); c.scale(r, r);
  const L = $('land').offsetTop, LH = $('land').clientHeight, n = view.length - 1, val = (x, k) => { const f = x / W * n, i = Math.min(n - 1, Math.floor(f)); return view[i][k] + (view[i + 1][k] - view[i][k]) * (f - i); };
  for (let x = 0; x < W; x += 3) {
    const [a, b] = skyAt(val(x, 'elev'), val(x, 'cloud')), g = c.createLinearGradient(0, 0, 0, L + LH * .75);
    g.addColorStop(0, rgb(a)); g.addColorStop(.45, rgb(mix(a, b, .18))); g.addColorStop(1, rgb(b)); c.fillStyle = g; c.fillRect(x, 0, 3.5, H);
  }
  for (let s = 0; s < W / 6; s++) { const x = rand(s) * W, e = val(x, 'elev'), a = Math.min(1, (-e - 6) / 8) * (1 - val(x, 'cloud') / 100); if (a > 0) { c.fillStyle = `rgba(255,255,255,${a * (.3 + rand(s + 9) * .6)})`; c.beginPath(); c.arc(x, rand(s + 500) * (L + LH * .4), .6 + rand(s + 77) * .8, 0, 7); c.fill(); } }
  // Güneş ya da ay: seçili saatin yatay yerinde, gerçek yüksekliğine göre
  const h = view[Math.min(S.i, n)], sx = Math.min(W - 40, Math.max(40, S.i / n * W)), up = h.elev > -1, sy = up ? L + LH * .42 - Math.min(1, h.elev / 65) * (LH * .42 + 40) : L + 6, dim = 1 - (h.cloud / 100) ** 2;
  if (up) { const g = c.createRadialGradient(sx, sy, 8, sx, sy, 110); g.addColorStop(0, `rgba(255,226,150,${.75 * dim})`); g.addColorStop(1, 'rgba(255,226,150,0)'); c.fillStyle = g; c.fillRect(sx - 110, sy - 110, 220, 220); c.fillStyle = `rgba(255,240,196,${.12 + .88 * dim})`; c.beginPath(); c.arc(sx, sy, 21, 0, 7); c.fill(); }
  else { const p = moonPhase(h.ts), k = Math.cos(2 * Math.PI * p), R = 15; c.save(); c.translate(sx, sy); if ((p > .5) !== (S.place.lat < 0)) c.scale(-1, 1); c.fillStyle = `rgba(200,212,240,${.16 * dim + .04})`; c.beginPath(); c.arc(0, 0, R, 0, 7); c.fill(); c.fillStyle = `rgba(238,242,255,${.25 + .75 * dim})`; c.beginPath(); c.arc(0, 0, R, -Math.PI / 2, Math.PI / 2); c.ellipse(0, 0, Math.abs(k) * R, R, 0, Math.PI / 2, -Math.PI / 2, k > 0); c.fill(); c.restore(); }
  // Bulutlar ve yağış, tahmin edilen saatlerin üzerinde
  const step = Math.max(30, W / n);
  for (let x = -step / 2, j = 0; x < W + step; x += step, j++) {
    const X = Math.min(W - 1, Math.max(0, x)), q = val(X, 'cloud') / 100, lit = Math.min(1, Math.max(0, (val(X, 'elev') + 6) / 14)); if (q < .2) continue;
    const col = mix(mix([52, 62, 84], [238, 243, 247], lit), mix([40, 48, 64], [150, 164, 176], lit), Math.max(0, q - .5)).map(Math.round), y = L + 14 + rand(j) * 26;
    for (let b = 0; b < 4; b++) { const R = step * (.42 + rand(j * 4 + b) * .38), bx = x + (rand(j * 7 + b) - .5) * step * 1.3, by = y + (rand(j * 3 + b) - .5) * 16, g = c.createRadialGradient(bx, by, 0, bx, by, R); g.addColorStop(0, `rgba(${col},${q * .55})`); g.addColorStop(1, `rgba(${col},0)`); c.fillStyle = g; c.beginPath(); c.arc(bx, by, R, 0, 7); c.fill(); }
  }
  c.lineCap = 'round';
  for (let s = 0; s < W * 1.1; s++) {
    const x = rand(s + 3) * W, m = val(x, 'mm'), p = val(x, 'pop'); if (p < 30 || rand(s + 41) > Math.min(1, .1 + m * .45)) continue;
    const y = L + 34 + rand(s + 17) * LH * .5, snow = val(x, 'snowy') > .5;
    c.strokeStyle = c.fillStyle = `rgba(225,240,255,${.35 + p / 220})`; c.lineWidth = 1.3;
    if (snow) { c.beginPath(); c.arc(x, y, 1.6, 0, 7); c.fill(); } else { c.beginPath(); c.moveTo(x, y); c.lineTo(x - 3.5, y + 11); c.stroke(); }
  }
}
function drawRidge() {
  const W = $('land').clientWidth, H = $('land').clientHeight, n = view.length - 1; if (n < 2) return;
  const lo = Math.min(...view.map(r => r.lo)), hi = Math.max(...view.map(r => r.hi)), y = t => H * .8 - 34 - (t - lo) / Math.max(5, hi - lo) * (H * .8 - 34 - H * .4), x = i => i / n * W;
  const curve = k => { let d = `M0 ${y(view[0][k])}`; for (let i = 1; i <= n; i++) { const mx = (x(i - 1) + x(i)) / 2; d += `C${mx} ${y(view[i - 1][k])} ${mx} ${y(view[i][k])} ${x(i)} ${y(view[i][k])}`; } return d; };
  const every = W < 560 ? 4 : W < 900 ? 3 : 2, i = Math.min(S.i, n), sx = x(i); let t = '';
  for (let j = every / 2 | 0; j <= n; j += every) if (x(j) > 20 && x(j) < W - 20) t += `<text class="tm" x="${x(j)}" y="${y(view[j].t) + 30}">${deg(view[j].t)}</text><text class="hr" x="${x(j)}" y="${H - 8}">${clock(view[j].ts)}</text>`;
  $('ridge').innerHTML = `<path d="${curve('hi')}V${H}H0z" fill="var(--ground)" opacity=".38"/><path d="${curve('t')}V${H + 1}H0z" fill="var(--ground)"/>${t}<path d="M${sx} ${H * .1}V${y(view[i].t)}" stroke="#fff" stroke-width="2" opacity=".8"/><circle cx="${Math.min(W - 8, Math.max(8, sx))}" cy="${y(view[i].t)}" r="7" fill="var(--mark)" stroke="#fff" stroke-width="3"/>`;
}

/* ---------- Yazılar ---------- */
const from = h => { // 16:00 -> 16:00'dan sonra gibi eklerle uğraşmamak için yalın saat
  const d = dayName(h.ts, true); return (d === 'Bugün' ? '' : d.toLocaleLowerCase('tr') + ' ') + clock(h.ts); };
function story(d) {
  const h = d.hourly.filter(r => r.ts >= now() - HOUR).slice(0, 25), wet = r => ['drizzle', 'rain', 'heavy', 'sleet', 'snow', 'thunder'].includes(r.kind), word = r => r.kind === 'snow' ? 'Kar' : 'Yağış';
  if (!h.length) return '';
  const i = h.findIndex(wet); let s;
  if (i < 0) { const p = h.reduce((a, b) => b.pop > a.pop ? b : a); s = p.pop >= 25 ? `Yağış beklenmiyor ama ihtimal tümüyle sıfır değil: en yüksek ${from(p)} civarında, %${p.pop}.` : 'Önümüzdeki 24 saatte yağış beklenmiyor.'; }
  else { let e = i; while (e < h.length && (wet(h[e]) || (h[e + 1] && wet(h[e + 1])))) e++; s = i <= 1 ? (e >= h.length ? `${word(h[i])} 24 saat boyunca aralıklarla sürüyor.` : `${word(h[i])} ${from(h[e])} civarına kadar sürüyor.`) : `${word(h[i])} ${from(h[i])} civarında başlıyor${e < h.length ? `, ${from(h[e])} civarında bitiyor` : ''}.`; }
  const a = d.daily.find(x => x.key === key(now())), b = d.daily.find(x => x.key === key(now() + 86400));
  if (a?.rows.length >= 20 && b) { const f = b.max - a.max; s += Math.abs(f) < 1.5 ? ' Yarın sıcaklık bugünküne yakın.' : ` Yarın bugünden ${delta(Math.abs(f), 0)} daha ${f > 0 ? 'sıcak' : 'soğuk'}.`; }
  return s;
}
function readout() {
  const h = view[S.i] ?? view[0], live = S.i === 0;
  $('when').textContent = live ? 'Şu an' : `${dayName(h.ts, true)} ${clock(h.ts)}`;
  $('temp').textContent = deg(h.t); $('cond').textContent = say(h.kind, h.day);
  $('feels').textContent = `Hissedilen ${deg(h.feels)}` + (h.pop >= 15 ? `, yağış %${h.pop}` : '');
  $('scrub').value = S.i; $('scrub').setAttribute('aria-valuetext', `${$('when').textContent}, ${deg(h.t)}, ${say(h.kind, h.day)}`);
}
const hourCell = (r, i, a) => `<div class="hour${i && key(r.ts) !== key(a[i - 1].ts) ? ' new' : ''}"><p>${i && key(r.ts) !== key(a[i - 1].ts) ? esc(dayName(r.ts)) : clock(r.ts)}</p>${icon(r.kind, r.day)}<p class="t">${deg(r.t)}</p><p class="w">${r.pop >= 15 ? '%' + r.pop : ''}</p><p title="Rüzgâr, km/sa">${arrow(r.dir)}${r.wind === null ? '' : nf(r.wind)}</p></div>`;
const tone = t => { const s = [[-10, '#6a7fd6'], [0, '#4f9bd9'], [10, '#3fae9f'], [18, '#d9b13b'], [27, '#ec8a2c'], [36, '#d8402a']]; let i = s.findIndex(x => x[0] > t); if (i < 0) return s.at(-1)[1]; if (!i) return s[0][1]; return rgb(mix(hex(s[i - 1][1]), hex(s[i][1]), (t - s[i - 1][0]) / (s[i][0] - s[i - 1][0]))); };
function days(d) {
  const list = d.daily.filter(x => x.key >= key(now())).slice(0, 10); if (!list.length) return '';
  const lo = Math.min(...list.map(x => x.minLo)), hi = Math.max(...list.map(x => x.maxHi)), p = t => (t - lo) / (hi - lo) * 100;
  return list.map(x => {
    const mid = x.rows.find(r => r.elev === Math.max(...x.rows.map(q => q.elev))), s = sunTimes(x.ts, x.ts + 86400, S.place.lat, S.place.lon), water = x.snowCm >= 1 ? `${nf(x.snowCm)} cm kar` : x.mm >= 0.5 ? `${nf(x.mm)} mm` : '';
    const f = [s.rise && s.set ? `Gün doğumu ${clock(s.rise)}, gün batımı ${clock(s.set)}.` : '', `En sert rüzgâr hamlesi ${nf(x.gust)} km/sa.`, x.uv >= 1 ? `UV en çok ${nf(x.uv)}.` : '', `En yüksek sıcaklık büyük olasılıkla ${deg(x.maxLo)} ile ${deg(x.maxHi)} arasında.`].filter(Boolean).join(' ');
    return `<details data-k="${x.key}"><summary><span><b>${esc(dayName(x.ts, true))}</b><small>${fmt(mid.ts, { day: 'numeric', month: 'long' })}</small></span>${icon(x.kind)}<span class="wet">${x.pop >= 15 ? `%${x.pop} ${water ? `<span>${water}</span>` : ''}` : ''}</span><span class="n">${deg(x.min)}</span><span class="track"><u style="left:${p(x.minLo)}%;width:${p(x.maxHi) - p(x.minLo)}%"></u><i style="left:${p(x.min)}%;width:${Math.max(3, p(x.max) - p(x.min))}%;background:linear-gradient(90deg,${tone(x.min)},${tone(x.max)})"></i></span><span class="n x">${deg(x.max)}</span></summary><div class="open"><p>${f}</p><div class="eight">${x.rows.filter((_, i) => i % 3 === 0).slice(0, 8).map(r => hourCell(r, 0, [])).join('')}</div></div></details>`;
  }).join('');
}
function trust(d) {
  if (d.pending) return `<h2>Tahminin ne kadar tuttuğu ölçülüyor</h2><p>En yakın istasyonun son 45 günlük ölçümleri, o günler için verilmiş tahminlerle karşılaştırılıyor.</p>`;
  const t = d.cal?.tests?.find(x => x.lead === S.lead) ?? d.cal?.tests?.[0];
  if (!t) return `<h2>Bu yer için isabet ölçülemedi</h2><p>${d.source === 'metno' ? 'Ana kaynak yanıt vermediği için tahmin yalnızca Norveç Meteoroloji Enstitüsü’nden geliyor.' : `Yakında yeterli ölçüm veren bir istasyon yok ya da geçmiş tahminler şu an alınamıyor. Tahmin ${d.count} modelin ağırlıklı ortalaması${d.ob && d.transfer > .1 ? '; ilk saatler yakındaki istasyonun son ölçümüyle düzeltildi' : ''}.`}</p>`;
  const rows = [['Bu uygulama', t.mae, 1], ...Object.entries(t.models).map(([id, e]) => [MODELS.find(m => m.id === id)?.name ?? id, e, 0]).sort((a, b) => a[1] - b[1])], top = Math.max(...rows.map(r => r[1])), st = d.cal.station;
  return `<div class="two"><div><h2>Tahmin geçmişte ne kadar tuttu?</h2><p class="err1">${delta(t.mae)}</p><p>${t.lead} gün önceden verilen sıcaklık tahmini, gerçekleşen değerden ortalama bu kadar saptı. Saatlerin %${nf(t.within2 * 100)} kadarında hata ${delta(2, S.f ? 1 : 0)} ya da daha azdı.</p><p>Karşılaştırma ${esc(st.name)} istasyonunun ölçümleriyle yapıldı (${nf(st.km)} km uzakta, ${nf(t.n)} saat).${st.km > 25 || d.transfer < .55 ? ' İstasyon uzakta ya da farklı yükseklikte olduğundan bulunduğunuz yerdeki hata daha yüksek olabilir.' : ''}</p></div><div><div class="tabs" role="group" aria-label="Kaç gün önceden">${d.cal.tests.map(x => `<button type="button" data-lead="${x.lead}" aria-pressed="${x === t}">${x.lead} gün önceden</button>`).join('')}</div>${rows.map(([n, e, u]) => `<div class="err2${u ? ' us' : ''}"><span>${n}</span><i style="width:${e / top * 100}%"></i><span>${delta(e)}</span></div>`).join('')}<small>Ortalama sıcaklık hatası; kısa çubuk daha iyi. Her tahmin yalnızca o gün elde olan ölçümlerle yeniden hesaplandı, sonradan bilinen hiçbir şey kullanılmadı.</small></div></div>`;
}
const AQI = v => v <= 20 ? 'İyi' : v <= 40 ? 'Makul' : v <= 60 ? 'Orta' : v <= 80 ? 'Kötü' : v <= 100 ? 'Çok kötü' : 'Aşırı kötü';
function facts(d) {
  const h = view[0], t0 = d.daily.find(x => x.key === key(now())), s = t0 ? sunTimes(t0.ts, t0.ts + 86400, S.place.lat, S.place.lon) : {}, uv = t0?.uv ?? 0, len = s.rise && s.set ? s.set - s.rise : 0;
  const later = d.hourly.find(r => r.ts >= h.ts + 3 * HOUR), dp = later && h.press !== null && later.press !== null ? later.press - h.press : 0;
  const l = [
    ['Rüzgâr', h.wind === null ? null : `${arrow(h.dir)}${nf(h.wind)} km/sa`, `${h.dir === null ? '' : windName(h.dir) + ' yönünden, '}hamle ${nf(h.gust ?? h.wind ?? 0)} km/sa`],
    ['Nem', h.rh === null ? null : `%${nf(h.rh)}`, h.dew === null ? '' : `çiy noktası ${deg(h.dew)}`],
    ['UV, günün en yükseği', nf(uv), uv < 3 ? 'korunma gerekmez' : uv < 6 ? 'öğlen gölgede kalın' : uv < 8 ? 'güneş kremi ve şapka' : 'öğlen güneşe çıkmayın'],
    ['Hava kalitesi', d.air ? nf(d.air.european_aqi) : null, d.air ? `${AQI(d.air.european_aqi)}, PM2,5: ${nf(d.air.pm2_5)} µg/m³` : ''],
    ['Basınç', h.press === null ? null : `${Math.round(h.press)} hPa`, dp > 1 ? '3 saatte yükselecek' : dp < -1 ? '3 saatte düşecek' : '3 saat boyunca sabit'],
    ['Görüş mesafesi', h.vis === null ? null : h.vis >= 10000 ? '10 km üstü' : `${nf(h.vis / 1000, 1)} km`, h.vis < 1000 ? 'trafikte dikkat' : ''],
    ['Gün doğumu', s.rise ? clock(s.rise) : null, s.set ? `gün batımı ${clock(s.set)}` : ''],
    ['Gün uzunluğu', len > 0 ? `${Math.floor(len / HOUR)} sa ${Math.round(len % HOUR / 60)} dk` : null, 'gün doğumundan batımına'],
  ];
  return l.filter(x => x[1] !== null).map(([a, b, c]) => `<div><dt>${a}</dt><dd>${b}</dd><dd>${c}</dd></div>`).join('');
}
function alertText(w) {
  const at = `${dayName(w.ts, true)} ${clock(w.ts)} civarı`, n = nf(Math.abs(w.v ?? 0));
  return { gust: ['Kuvvetli rüzgâr', `${at} hamle ${n} km/sa.`], rain: ['Yoğun yağış', `${at} başlayarak 6 saatte ${n} mm.`], thunder: ['Gök gürültülü sağanak', `${at}.`], snow: ['Kar', `${at} başlayarak toplam ${n} cm.`], ice: ['Buzlanma', `${at} donan yağmur. Yollar çok kaygan olabilir.`],
    heat: ['Aşırı sıcak', `${at} hissedilen ${deg(w.v)}.`], frost: ['Don', `${at} ${deg(w.v)}.`], fog: ['Sis', `${at} görüş düşecek.`] }[w.type];
}

/* ---------- Çizim ---------- */
function status() {
  const d = S.d; if (!d) return;
  const m = Math.round((now() - d.at) / 60), age = m < 1 ? 'az önce' : m < 90 ? `${m} dakika önce` : `${Math.round(m / 60)} saat önce`, o = d.ob;
  $('status').innerHTML = (d.stale ? `<span class="bad">Bağlantı kurulamadı. ${age} alınan tahmini görüyorsunuz.</span>` : `Tahmin ${age} güncellendi.${o && now() - o.ts < 2 * HOUR && d.transfer > .1 ? ` ${esc(d.station.name)} istasyonu ${clock(o.ts)} ölçümü: ${deg(o.t)}${o.snow ? ', kar yağıyor' : o.rain ? ', yağmur yağıyor' : ''}.` : ''}`) + ' <button type="button" id="again">Yenile</button>';
}
function render() {
  const d = S.d; $('hero').classList.remove('wait');
  const all = d.hourly, s = Math.max(0, all.findIndex(r => r.ts > now()) - 1), f = Math.min(1, Math.max(0, (now() - all[s].ts) / HOUR)), b = all[s + 1];
  view = all.slice(s, s + 25);
  if (b) { const a = view[0], n = { ...a }; for (const k of ['t', 'lo', 'hi', 'feels', 'rh', 'dew', 'press', 'wind', 'gust', 'cloud', 'elev']) if (a[k] !== null && b[k] !== null) n[k] = a[k] + (b[k] - a[k]) * f; view[0] = n; }
  S.i = Math.min(S.i, view.length - 1); $('scrub').max = view.length - 1;
  $('story').textContent = story(d); readout(); drawSky(); drawRidge(); status();
  const w = warnings(all, now()); $('alerts').innerHTML = w.length ? w.map(x => { const [t, p] = alertText(x); return `<p class="${x.severe ? 'severe' : ''}"><b>${t}</b>${p}</p>`; }).join('') + '<small>Bu uyarılar tahminden hesaplanır, resmî değildir. Resmî uyarılar için <a href="https://www.mgm.gov.tr/meteouyari/turkiye.aspx" rel="noopener" target="_blank">MeteoUyarı</a> sayfasına bakın.</small>' : '';
  $('hourlist').innerHTML = all.slice(s, s + 49).map(hourCell).join('');
  const open = [...document.querySelectorAll('details[open]')].map(e => e.dataset.k);
  $('daylist').innerHTML = days(d); for (const e of document.querySelectorAll('details')) e.open = open.includes(e.dataset.k);
  $('trust').innerHTML = trust(d); $('facts').innerHTML = facts(d);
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
  if (moved) { S.i = 0; $('hero').classList.add('wait'); $('status').textContent = 'Tahmin alınıyor…'; for (const id of ['alerts', 'hourlist', 'daylist', 'trust', 'facts']) $(id).innerHTML = ''; $('story').textContent = ''; $('temp').textContent = '–'; $('cond').textContent = $('feels').textContent = $('when').textContent = ''; view = []; S.d = null; $('ridge').innerHTML = ''; }
  else if (!quiet) $('status').textContent = 'Yenileniyor…';
  try { await load(p, { force, onUpdate: d => { if (run !== S.run) return; S.d = d; render(); } }); }
  catch (e) {
    if (run !== S.run) return; console.error(e); $('hero').classList.remove('wait');
    if (S.d) { S.d.stale = true; status(); } else { $('status').innerHTML = `<span class="bad">${navigator.onLine === false ? 'İnternet bağlantısı yok.' : 'Hava durumu kaynaklarına ulaşılamadı.'}</span> Bağlantı gelince kendiliğinden yeniden denenecek. <button type="button" id="again">Şimdi dene</button>`; }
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
function choose(i) { const p = hits[i]; if (!p) return; asked++; clearTimeout(timer); hits = []; pick = -1; $('q').value = ''; list(); $('q').blur(); go(p); }
$('q').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(find, 220); });
$('q').addEventListener('keydown', e => { if (e.key === 'Escape') { asked++; hits = []; list(); } if (!hits.length || !/^Arrow(Up|Down)$/.test(e.key)) return; e.preventDefault(); pick = (pick + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length; list(); });
$('search').addEventListener('submit', async e => { e.preventDefault(); if (!hits.length) { clearTimeout(timer); await find(); } choose(Math.max(0, pick)); });
$('found').addEventListener('pointerdown', e => { const l = e.target.closest('li[data-i]'); if (l) { e.preventDefault(); choose(+l.dataset.i); } });
$('q').addEventListener('blur', () => { $('found').hidden = true; $('q').setAttribute('aria-expanded', false); });
$('q').addEventListener('focus', () => { if (hits.length) list(); });
$('locate').addEventListener('click', () => {
  const fail = m => { $('status').innerHTML = `<span class="bad">${m}</span>`; };
  if (!navigator.geolocation) return fail('Bu tarayıcı konum paylaşmıyor. Yerinizi aramadan seçin.');
  $('status').textContent = 'Konum alınıyor…';
  navigator.geolocation.getCurrentPosition(({ coords: c }) => {
    const near = [...PROVINCES, ...DISTRICTS].map(p => [distance(c.latitude, c.longitude, p.lat, p.lon), p]).sort((a, b) => a[0] - b[0])[0];
    go({ name: near[0] < 60 ? `Konumum, ${near[1].name}` : 'Konumum', area: '', lat: +c.latitude.toFixed(3), lon: +c.longitude.toFixed(3), tz: Intl.DateTimeFormat().resolvedOptions().timeZone });
  }, e => fail(e.code === 1 ? 'Konum izni verilmedi. Tarayıcı ayarından izin verin ya da yerinizi arayın.' : 'Konum bulunamadı. Yerinizi aramadan seçin.'), { timeout: 12000, maximumAge: 6e5 });
});
$('unit').addEventListener('click', () => { S.f = !S.f; store.set('unit', S.f ? 'F' : 'C'); chrome(); if (S.d) render(); });
$('save').addEventListener('click', () => { const p = S.place; S.saved = S.saved.some(x => same(x, p)) ? S.saved.filter(x => !same(x, p)) : [...S.saved, p]; store.set('saved', S.saved); chrome(); });
$('saved').addEventListener('click', e => { const b = e.target.closest('button'); if (b) go(S.saved[+b.dataset.i]); });
$('scrub').addEventListener('input', e => { S.i = +e.target.value; if (view.length) { readout(); drawSky(); drawRidge(); } });
$('status').addEventListener('click', e => { if (e.target.id === 'again') go(S.place, { force: true }); });
$('trust').addEventListener('click', e => { const b = e.target.closest('[data-lead]'); if (b) { S.lead = +b.dataset.lead; $('trust').innerHTML = trust(S.d); $('trust').querySelector(`[data-lead="${S.lead}"]`)?.focus(); } });
const refresh = () => { if (document.visibilityState === 'visible' && (!S.d || S.d.stale || now() - S.d.at > (S.d.source === 'metno' ? 300 : 900))) go(S.place, { quiet: true }); };
document.addEventListener('visibilitychange', refresh); addEventListener('online', refresh); setInterval(refresh, 60000);
setInterval(() => { if (S.d && S.i === 0 && document.visibilityState === 'visible') render(); }, 300000);
const ro = new ResizeObserver(() => { if (view.length) { drawSky(); drawRidge(); } }); ro.observe($('hero'));
document.fonts?.ready.then(() => { if (view.length) drawRidge(); });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
go(S.place);
