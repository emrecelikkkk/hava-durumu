// Kaynakları tek bir index.html dosyasında birleştirir (bağımlılık yok).
import { readFileSync as r, writeFileSync as w, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
const src = new URL('../src/', import.meta.url), out = new URL('../docs/', import.meta.url), t = f => r(new URL(f, src), 'utf8');
const js = ['engine.js', 'stations.js', 'api.js', 'places.js', 'ui.js'].map(f => {
  const c = t(f), names = [...c.matchAll(/^export (?:async )?(?:const|function) (\w+)/gm)].map(m => m[1]).join(', ');
  const body = c.replace(/^import .*?;$/gm, '').replace(/^export /gm, '');
  return names ? `const { ${names} } = (() => {\n${body}\nreturn { ${names} };\n})();` : body;
}).join('\n');
const RANGE = { latin: 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD', 'latin-ext': 'U+0100-0130,U+0132-0151,U+0154-02BA' };
const fonts = [['Sofia Sans', 'sofia-sans'], ['Sofia Sans Extra Condensed', 'sofia-sans-extra-condensed']].flatMap(([n, f]) => Object.entries(RANGE).map(([s, u]) => `@font-face{font-family:'${n} Variable';font-weight:1 1000;font-display:swap;src:url(data:font/woff2;base64,${r(new URL(`fonts/${f}-${s}-wght-normal.woff2`, src)).toString('base64')}) format('woff2');unicode-range:${u}}`)).join('\n');
const html = t('index.html').replace('/*CSS*/', () => t('style.css').replace('/*FONTS*/', () => fonts)).replace('/*JS*/', () => js.replace(/<\/script/g, '<\\/script'))
  .replace('<!--PWA-->', '<link rel="manifest" href="manifest.webmanifest"><link rel="icon" href="icon.svg"><link rel="apple-touch-icon" href="icon.png">');
mkdirSync(out, { recursive: true }); w(new URL('index.html', out), html);
w(new URL('sw.js', out), t('sw.js').replace('VERSION', createHash('sha1').update(html).digest('hex').slice(0, 8)));
for (const f of ['manifest.webmanifest', 'icon.svg', 'icon.png']) w(new URL(f, out), r(new URL(f, src)));
console.log('docs/index.html', Math.round(html.length / 1024) + ' KB');
