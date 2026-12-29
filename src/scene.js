// Üst sahne ve giyinen karakter. Veri almaz, ağ kullanmaz: bir saatlik tahmini SVG'ye çevirir.
const WATER = ['drizzle', 'rain', 'heavy', 'sleet', 'thunder'];
const isWindy = h => (h.wind ?? 0) >= 30 || (h.gust ?? 0) >= 50;
// [gök üst, gök alt, uzak tepe, orta tepe, yazı, bulut]
const INK = '#0c2740', W = '#ffffff';
const DAY = { clear: ['#58b7ee', '#aedcf8', '#7cc48d', '#3f9d6a', INK, W], partly: ['#6cb9e6', '#bce0f3', '#86c094', '#4b9a72', INK, W], cloudy: ['#a6bac9', '#d3dde4', '#8fa99f', '#5f8579', INK, '#eef3f6'], fog: ['#b9c4ca', '#dfe4e6', '#a9b7b5', '#879a98', INK, '#eef1f2'],
  rain: ['#2f4f69', '#50738d', '#3f6b66', '#2a5150', W, '#44647d'], thunder: ['#2e3152', '#545880', '#3d4a5c', '#2a3646', W, '#454a72'], snow: ['#9cc3dc', '#d6e8f2', '#b4cddd', '#dbe8f0', INK, W] };
const NIGHT = { clear: ['#0c1840', '#2a3a78', '#1f3a5a', '#162a45', W, '#33457d'], partly: ['#101c45', '#2d3c74', '#213b58', '#172b44', W, '#33457d'], cloudy: ['#1c2740', '#384762', '#2a3b50', '#1d2c40', W, '#32415c'], fog: ['#2a3441', '#4a5664', '#3a4854', '#2b3843', W, '#414d5b'],
  rain: ['#101c2e', '#2b3f59', '#213647', '#172838', W, '#2a3d56'], thunder: ['#11132a', '#2f3258', '#22283f', '#171c2f', W, '#2b2f52'], snow: ['#1f3560', '#47628e', '#54709a', '#8aa3c4', W, '#3f5a88'] };
const DUSK = ['#3d3a74', '#b84f72', '#7a3f6b', '#4a2f5a', W, '#8a4a78'];
const group = k => k === 'thunder' || k === 'snow' || k === 'fog' || k === 'clear' || k === 'partly' ? k : WATER.includes(k) ? 'rain' : 'cloudy';
const rnd = n => { const x = Math.sin(n * 127.1 + 3) * 43758.5453; return x - Math.floor(x); };
const many = (n, f) => [...Array(n)].map((_, i) => f(i)).join('');

// Üç günlük şeritler de günün kendi gökyüzü rengini taşır.
export const poster = k => { const c = DAY[group(k)]; return { bg: c[0], ink: c[4] }; };
export function scene(h, moon, south) {
  const g = group(h.kind), night = h.elev < -4, dusk = !night && h.elev < 6 && (g === 'clear' || g === 'partly'), windy = isWindy(h);
  const colors = dusk ? DUSK : (night ? NIGHT : DAY)[g], amount = { drizzle: 26, sleet: 30, rain: 55, thunder: 75, heavy: 95 }[h.kind] ?? 0;
  const pace = windy ? .45 : 1, clouds = { clear: 0, partly: 3, cloudy: h.kind === 'mostly' ? 5 : 8, fog: 3, rain: 8, thunder: 9, snow: 6 }[g];
  let s = '';
  if (night && ['clear', 'partly'].includes(g)) s += many(g === 'clear' ? 70 : 35, i => `<i class="star" style="left:${rnd(i) * 100}%;top:${rnd(i + 90) * 62}%;scale:${.5 + rnd(i + 40)};animation-delay:-${rnd(i + 7) * 4}s"></i>`);
  if (['clear', 'partly'].includes(g) || h.kind === 'mostly') s += night ? moonSvg(moon, south) : `<svg class="orb" viewBox="0 0 400 400"><g fill="${dusk ? '#ffb27a' : '#fff'}" fill-opacity=".17"><circle cx="200" cy="200" r="198"/><circle cx="200" cy="200" r="146"/><circle cx="200" cy="200" r="98"/></g><circle cx="200" cy="200" r="56" fill="${dusk ? '#ffb04a' : '#ffc21f'}"/></svg>`;
  s += many(clouds, i => { const w = 170 + rnd(i + 20) * 190, t = (46 + rnd(i + 31) * 60) * pace; return `<svg class="cloud" viewBox="0 0 200 90" style="--r:${rnd(i + 5) * 100};width:${w}px;top:${5 + rnd(i + 11) * 36}%;animation-duration:${t}s;animation-delay:-${rnd(i + 3) * t}s"><path class="under" d="M42 84a30 30 0 0 1-2-60 46 46 0 0 1 84-8 34 34 0 0 1 40 24 23 23 0 0 1-6 44z"/><path d="M42 84a30 30 0 0 1-2-60 46 46 0 0 1 84-8 34 34 0 0 1 40 24 23 23 0 0 1-6 44z"/></svg>`; });
  s += many(amount, i => { const t = (.65 + rnd(i) * .5); return `<i class="drop" style="left:${rnd(i + 60) * 112}%;--r:${rnd(i + 8) * 110};opacity:${.35 + rnd(i + 2) * .6};animation-duration:${t}s;animation-delay:-${rnd(i + 13) * t}s"></i>`; });
  if (g === 'snow' || h.kind === 'sleet') s += many(g === 'snow' ? 70 : 24, i => { const t = (7 + rnd(i) * 8) * (windy ? .55 : 1), z = 3 + rnd(i + 5) * 6; return `<i class="flake" style="left:${rnd(i + 33) * 100}%;--r:${rnd(i + 8) * 100};width:${z}px;height:${z}px;opacity:${.5 + rnd(i + 2) * .5};animation-duration:${t}s;animation-delay:-${rnd(i + 13) * t}s"></i>`; });
  if (g === 'fog') s += many(6, i => `<i class="mist" style="top:${22 + i * 12}%;animation-delay:-${i * 5}s"></i>`);
  if (windy) s += many(5, i => `<i class="gust" style="top:${18 + i * 13}%;width:${120 + rnd(i) * 160}px;animation-duration:${2.4 + rnd(i + 4) * 2}s;animation-delay:-${rnd(i + 9) * 4}s"></i>`);
  if (g === 'thunder') s += '<i class="flash"></i>';
  return { key: [g, h.kind, night, dusk, windy].join(), html: s, colors };
}
function moonSvg(p, south) {
  const k = Math.cos(2 * Math.PI * p), flip = (p > .5) !== south, r = 50;
  return `<svg class="orb" viewBox="0 0 400 400"><g fill="#cdd9ff" fill-opacity=".07"><circle cx="200" cy="200" r="198"/><circle cx="200" cy="200" r="146"/><circle cx="200" cy="200" r="98"/></g><circle cx="200" cy="200" r="${r}" fill="#8fa0cc" opacity=".3"/><path transform="translate(200 200) scale(${flip ? -1 : 1} 1)" d="M0 ${-r}A${r} ${r} 0 0 1 0 ${r}A${Math.abs(k) * r} ${r} 0 0 ${k > 0 ? 0 : 1} 0 ${-r}z" fill="#ffeec2"/></svg>`;
}

// Kıyafet seçimi: soğuk ve kar önce gelir, yağmurda şemsiye her kıyafete eklenir.
export function outfit(h) {
  const wet = WATER.includes(h.kind), snow = h.kind === 'snow', windy = isWindy(h), bright = h.day && ['clear', 'partly'].includes(h.kind);
  const t = Math.round(h.t); // kıyafet, ekranda yazan dereceye göre seçilir
  const fit = t < 8 || snow ? 'winter' : wet ? 'rain' : t < 15 ? 'jacket' : t <= 22 ? 'sweat' : 'summer';
  const o = { fit, windy, umbrella: wet, boots: wet || fit === 'winter', glasses: fit === 'summer' && bright, scarf: fit === 'winter' || (fit === 'jacket' && windy) };
  o.items = { winter: ['kaban', 'bere', 'atkı', 'eldiven'], rain: ['yağmurluk', 'çizme'], jacket: ['kapüşonlu mont'], sweat: ['sweatshirt ya da ince ceket'], summer: ['tişört', 'şort'] }[fit].slice();
  if (o.glasses) o.items.push('güneş gözlüğü'); if (fit === 'jacket' && o.scarf) o.items.push('atkı'); if (wet) o.items.push('şemsiye');
  o.key = [fit, windy, wet, o.glasses].join();
  return o;
}
export const listWords = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' ve ' + a.at(-1);

export function person(o) {
  const skin = '#ffd0ac', hair = '#4b2e25', f = o.fit;
  const top = { summer: '#ff7a59', sweat: '#5cc2b1', jacket: '#e2793a', rain: '#ffd029', winter: '#c8414b' }[f], dark = { summer: '#e55f40', sweat: '#3fa392', jacket: '#bd5f27', rain: '#e0ab0c', winter: '#9e2f3a' }[f];
  const pants = { summer: '#2f6fc2', sweat: '#3c4f78', jacket: '#33466b', rain: '#3c4f78', winter: '#34405e' }[f], hand = f === 'winter' ? '#3f6fb5' : skin, bare = f === 'summer', long = f === 'winter' || f === 'rain';
  const limb = (d, c, w) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const legs = bare
    ? `<rect x="81" y="200" width="15" height="62" rx="7" fill="${skin}"/><rect x="104" y="200" width="15" height="62" rx="7" fill="${skin}"/><path d="M71 190h58l3 40h-27l-5-16-5 16H68z" fill="${pants}"/>`
    : `<rect x="78" y="192" width="20" height="72" rx="8" fill="${pants}"/><rect x="102" y="192" width="20" height="72" rx="8" fill="${pants}"/>`;
  const bc = f === 'winter' ? '#7a4a2b' : '#f0563f', feet = o.boots
    ? `<path d="M75 234h25v28q0 10-10 10H70q-6 0-6-6 0-7 11-9z" fill="${bc}"/><path d="M125 234h-25v28q0 10 10 10h20q6 0 6-6 0-7-11-9z" fill="${bc}"/><path d="M74 234h26M100 234h26" stroke="${f === 'winter' ? '#f3e6d8' : '#ff8a75'}" stroke-width="7" stroke-linecap="round"/>`
    : `<path d="M78 256h20v10q0 6-6 6H72q-6 0-6-5 0-6 12-11z" fill="#fff"/><path d="M122 256h-20v10q0 6 6 6h20q6 0 6-5 0-6-12-11z" fill="#fff"/><path d="M66 270h31M103 270h31" stroke="#3e8ce0" stroke-width="3.500" stroke-linecap="round"/>`;
  const L = 'M75 148Q57 168 61 190', R = o.umbrella ? 'M126 148Q150 176 150 156' : 'M126 148Q148 146 158 120', Ls = 'M75 148Q67 157 64 165', Rs = 'M126 148Q137 147 144 141', hr = o.umbrella ? [150, 154] : [159, 116];
  const arm = (d, s, x, y) => (bare ? limb(d, skin, 14) + limb(s, top, 20) : limb(d, dark, 20)) + `<circle cx="${x}" cy="${y}" r="9.500" fill="${hand}"/>`;
  const torso = `<path d="M69 152q1-25 31-25t31 25l${long ? '8 68q-39 12-78 0' : '3 50q-34 10-68 0'}z" fill="${top}"/>`;
  const detail = {
    summer: `<circle cx="100" cy="166" r="11" fill="#ffd34d"/><path d="M100 149v5M100 178v5M83 166h5M112 166h5" stroke="#ffd34d" stroke-width="3" stroke-linecap="round"/>`,
    sweat: `<path d="M84 130q16 13 32 0" fill="none" stroke="${dark}" stroke-width="5"/><path d="M68 199q32 9 64 0" fill="none" stroke="${dark}" stroke-width="7"/><path d="M70 164q30 8 61 0" fill="none" stroke="#fff" stroke-width="7" opacity=".85"/>`,
    jacket: `<path d="M68 158q32 8 64 0M67 178q33 8 66 0" fill="none" stroke="${dark}" stroke-width="3"/><path d="M100 132v74" stroke="#fff3" stroke-width="3"/><path d="M100 132v74" stroke="#6d3412" stroke-width="2.500" stroke-dasharray="3 3"/><path d="M91 134v17M109 134v17" stroke="#fff" stroke-width="3" stroke-linecap="round"/>`,
    rain: `<path d="M100 132v92" stroke="${dark}" stroke-width="3"/>${[152, 174, 196].map(y => `<circle cx="107" cy="${y}" r="3.500" fill="#fff"/>`).join('')}<path d="M73 190h16M112 190h16" stroke="${dark}" stroke-width="5" stroke-linecap="round"/>`,
    winter: `<path d="M100 136v88" stroke="${dark}" stroke-width="4"/>${[162, 182, 202].map(y => `<rect x="105" y="${y}" width="11" height="6" rx="3" fill="#f6e3c0"/>`).join('')}<path d="M62 218q38 12 76 0" fill="none" stroke="#fbf3e6" stroke-width="10" stroke-linecap="round"/><path d="M71 192h16M116 214" stroke="${dark}" stroke-width="5" stroke-linecap="round"/>`,
  }[f];
  const sc = f === 'winter' ? ['#ffd34d', '#e8b21e'] : ['#4a7fd0', '#3563ab'];
  const tail = o.windy ? `<path class="tail" d="M120 126q22-12 38 0t36-4l3 15q-20 11-38 3t-38 3z" fill="${sc[1]}"/>` : `<path class="tail" d="M108 134l17-2 5 42-18 3z" fill="${sc[1]}"/>`;
  const scarf = o.scarf ? tail + `<rect x="68" y="120" width="64" height="19" rx="9.500" fill="${sc[0]}"/>` : '';
  const hoodBack = f === 'rain' ? `<circle cx="100" cy="88" r="47" fill="${dark}"/>` : f === 'jacket' ? `<ellipse cx="100" cy="129" rx="38" ry="14" fill="${dark}"/>` : '';
  const tuft = `<g class="tuft"><path d="M88 52q-2-18 16-22-4 9 3 12 7-9 18-6-9 5-7 18z" fill="${hair}"/></g>`;
  const hairFront = `<path d="M61 90Q56 46 100 46t39 44q-6-19-26-21-12 11-31 9-15 2-21 12z" fill="${hair}"/>`;
  const hat = f === 'winter' ? `<path d="M60 80Q58 38 100 38t40 42z" fill="#3f6fb5"/><path d="M80 42l-5 34M100 38v38M120 42l5 34" stroke="#335c98" stroke-width="3"/><rect x="56" y="70" width="88" height="17" rx="8.500" fill="#fff"/><circle cx="100" cy="35" r="11" fill="#fff"/>`
    : f === 'rain' ? hairFront + `<path d="M53 96Q50 40 100 40t47 56q-8-36-47-36T53 96z" fill="${top}"/>` : tuft + hairFront;
  const eyes = o.glasses ? `<path d="M66 88h68" stroke="#1c2333" stroke-width="4"/><rect x="69" y="83" width="28" height="21" rx="9" fill="#1c2333"/><rect x="103" y="83" width="28" height="21" rx="9" fill="#1c2333"/><path d="M76 89l7-2M110 89l7-2" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".8"/>`
    : `<g class="lids"><ellipse cx="86" cy="96" rx="4.500" ry="6" fill="#33231f"/><ellipse cx="114" cy="96" rx="4.500" ry="6" fill="#33231f"/><circle cx="87.500" cy="93.500" r="1.700" fill="#fff"/><circle cx="115.500" cy="93.500" r="1.700" fill="#fff"/></g>`;
  const head = `<circle cx="63" cy="96" r="7" fill="${skin}"/><circle cx="137" cy="96" r="7" fill="${skin}"/><circle cx="100" cy="90" r="38" fill="${skin}"/><ellipse cx="77" cy="107" rx="7" ry="4.500" fill="#ff9d86" opacity=".65"/><ellipse cx="123" cy="107" rx="7" ry="4.500" fill="#ff9d86" opacity=".65"/>${eyes}<path d="M90 109q10 10 20 0" fill="none" stroke="#8a3d2d" stroke-width="3.500" stroke-linecap="round"/>`;
  const umb = o.umbrella ? `<g class="umb"><path d="M150 168V-30" stroke="#6b4a35" stroke-width="5" stroke-linecap="round"/><path d="M150 166q0 13-11 12" fill="none" stroke="#6b4a35" stroke-width="5" stroke-linecap="round"/><path d="M32 28Q42-38 120-40t94 68q-12-12-24 0-13-12-28 0-15-13-34 0-17-13-34 0-14-12-28 0-10-12-34 0z" fill="#e8483f"/><path d="M96 28Q98-20 120-40q22 18 42 68-15-13-34 0-14-12-32 0z" fill="#fff" opacity=".9"/></g><circle cx="150" cy="156" r="9.500" fill="${hand}"/>` : '';
  const right = arm(R, Rs, ...hr);
  return `<svg viewBox="20 -52 200 330" class="${o.windy ? 'windy' : ''}"><ellipse cx="100" cy="273" rx="54" ry="7" fill="#0003"/><g class="body">${legs}${feet}${hoodBack}${arm(L, Ls, 61, 193)}${o.umbrella ? '' : `<g class="wave">${right}</g>`}${torso}${detail}${o.umbrella ? umb.split('<circle')[0] + right : ''}${head}${hat}${scarf}</g></svg>`;
}
