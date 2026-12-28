// 把 dev.html、样式、src/ 和字体打成一个文件：index.html。玩家打开的就是它，下载下来双击也能玩。
//   npm install      第一次要装两个小工具
//   npm run build    改完 src/ 必须跑，不然线上还是旧的
// 为什么不让玩家直接读 src/：四十来个小文件，浏览器各存各的十分钟，刷新之后常常新旧混着用。真出过：一局打到一半，对手的脑子换了一版。
// 只有一个文件就不会，刷新一定是整套新的。
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import subset from 'subset-font';
import fontverter from 'fontverter';

const root = fileURLToPath(new URL('..', import.meta.url)), read = f => readFileSync(root + f, 'utf8');
const walk = d => readdirSync(root + d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(d + '/' + e.name) : [d + '/' + e.name]));

// 标题字体有 1 MB 多，只留下界面真的用到的字。开源协议要求改过的字体不能再叫原名，所以把里面的名字换掉
const text = [...new Set([...walk('src').filter(f => f.endsWith('.js')).map(read), read('dev.html'), ...Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)), '，。！？：；、“”‘’（）《》…—～¥★×→'].join(''))].join('');
const sfnt = Buffer.from(await subset(readFileSync(root + 'vendor/font/smiley-sans.woff2'), text, { targetFormat: 'sfnt' }));
const be = s => Buffer.from([...s].flatMap(c => [c.charCodeAt(0) >> 8, c.charCodeAt(0) & 255])); for (const [a, b] of [['Smiley', 'Slanty'], ['smiley', 'slanty'], ['得意黑', '斜体黑']]) for (const [x, y] of [[be(a), be(b)], [Buffer.from(a), Buffer.from(b)]]) for (let i = sfnt.indexOf(x); i >= 0; i = sfnt.indexOf(x, i + 1)) y.copy(sfnt, i);
const font = await fontverter.convert(sfnt, 'woff2');

const out = await build({ entryPoints: [root + 'src/ui/app.js'], bundle: true, format: 'esm', minify: true, charset: 'utf8', legalComments: 'inline', write: false, target: 'es2022' });
let js = out.outputFiles[0].text.replaceAll('</script', '<\\/script');
// 指挥官头像（faces/）小，一起塞进来。开大招的整张立绘（art/）一张一百来 KB，不塞，开局时单独下载
js = js.replace(/faces\/[\w.-]+\.(png|webp|jpg)/g, f => (existsSync(root + f) ? `data:image/${f.split('.').pop().replace('jpg', 'jpeg')};base64,${readFileSync(root + f).toString('base64')}` : f));
const css = read('style.css').replace('url(vendor/font/smiley-sans.woff2)', `url(data:font/woff2;base64,${Buffer.from(font).toString('base64')})`);
// 噩梦推演用的后台线程，单独打一份，当成一串字塞进页面，crew.js 会拿去开线程
const mate = (await build({ entryPoints: [root + 'src/ai/worker.js'], bundle: true, format: 'iife', minify: true, charset: 'utf8', legalComments: 'none', write: false, target: 'es2022' })).outputFiles[0].text;
const at = Object.fromEntries(new Intl.DateTimeFormat('zh-CN', { timeZone: 'Europe/Berlin', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(p => [p.type, p.value])), when = `${at.month} 月 ${at.day} 日 ${at.hour}:${at.minute}`; const stamp = Math.floor(Date.now() / 1000);      // 标题页上写着，一眼看得出是不是最新的；棋谱里也记着
let html = read('dev.html'); const swap = (a, b) => { if (!html.includes(a)) throw Error('dev.html 里找不到 ' + a); html = html.replace(a, () => b); };
swap('<link rel="stylesheet" href="style.css">', `<style>\n${css}</style>`); swap('<script type="module" src="src/ui/app.js"></script>', `<script>globalThis.WARS_BUILD=${JSON.stringify(when)};globalThis.WARS_STAMP=${stamp};globalThis.WARS_WORKER=${JSON.stringify(mate).replaceAll('</script', '<\\/script')}</script>\n<script type="module">\n${js}</script>`);
html = html.replace('<!doctype html>', '<!doctype html>\n<!-- 这个文件是 npm run build 生成的，别手改。源码在 dev.html 和 src/ -->');
writeFileSync(root + 'index.html', html); writeFileSync(root + 'version.txt', `${stamp}\n${when}\n`);      // 老页面靠它知道该换新的了，见 src/ui/fresh.js
 console.log(`index.html（${when}）${(html.length / 1024).toFixed(0)} KB，字体留了 ${[...text].length} 个字 ${(font.length / 1024).toFixed(0)} KB`);
