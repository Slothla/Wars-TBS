// 打包成一个双击就能开的单文件 dist/wars-tbs.html。平时用不着：网页直接读 src/。
//   npm install      第一次要装两个小工具
//   npm run build
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { build } from 'esbuild';
import subset from 'subset-font';
import fontverter from 'fontverter';

const root = new URL('..', import.meta.url).pathname, read = f => readFileSync(root + f, 'utf8'); mkdirSync(root + 'dist', { recursive: true });
const walk = d => readdirSync(root + d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(d + '/' + e.name) : [d + '/' + e.name]));

// 标题字体有 1 MB 多，只留下界面真的用到的字。开源协议要求改过的字体不能再叫原名，所以把里面的名字换掉
const text = [...new Set([...walk('src').filter(f => f.endsWith('.js')).map(read), read('index.html'), ...Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)), '，。！？：；、“”‘’（）《》…—～¥★×→'].join(''))].join('');
const sfnt = Buffer.from(await subset(readFileSync(root + 'vendor/font/smiley-sans.woff2'), text, { targetFormat: 'sfnt' }));
const be = s => Buffer.from([...s].flatMap(c => [c.charCodeAt(0) >> 8, c.charCodeAt(0) & 255])); for (const [a, b] of [['Smiley', 'Slanty'], ['smiley', 'slanty'], ['得意黑', '斜体黑']]) for (const [x, y] of [[be(a), be(b)], [Buffer.from(a), Buffer.from(b)]]) for (let i = sfnt.indexOf(x); i >= 0; i = sfnt.indexOf(x, i + 1)) y.copy(sfnt, i);
const font = await fontverter.convert(sfnt, 'woff2');

const out = await build({ entryPoints: [root + 'src/ui/app.js'], bundle: true, format: 'esm', minify: true, charset: 'utf8', legalComments: 'inline', write: false, target: 'es2022' });
let js = out.outputFiles[0].text.replaceAll('</script', '<\\/script');
// 指挥官头像如果放在 faces/ 里，也一起塞进来
js = js.replace(/faces\/[\w.-]+\.(png|webp|jpg)/g, f => (existsSync(root + f) ? `data:image/${f.split('.').pop().replace('jpg', 'jpeg')};base64,${readFileSync(root + f).toString('base64')}` : f));
const css = read('style.css').replace('url(vendor/font/smiley-sans.woff2)', `url(data:font/woff2;base64,${Buffer.from(font).toString('base64')})`);
// 噩梦推演用的后台线程，单独打一份，当成一串字塞进页面，crew.js 会拿去开线程
const mate = (await build({ entryPoints: [root + 'src/ai/worker.js'], bundle: true, format: 'iife', minify: true, charset: 'utf8', legalComments: 'none', write: false, target: 'es2022' })).outputFiles[0].text;
let html = read('index.html'); const swap = (a, b) => { if (!html.includes(a)) throw Error('index.html 里找不到 ' + a); html = html.replace(a, () => b); };
swap('<link rel="stylesheet" href="style.css">', `<style>\n${css}</style>`); swap('<script type="module" src="src/ui/app.js"></script>', `<script>globalThis.WARS_WORKER=${JSON.stringify(mate).replaceAll('</script', '<\\/script')}</script>\n<script type="module">\n${js}</script>`);
writeFileSync(root + 'dist/wars-tbs.html', html); console.log(`dist/wars-tbs.html ${(html.length / 1024).toFixed(0)} KB，字体留了 ${[...text].length} 个字 ${(font.length / 1024).toFixed(0)} KB`);
