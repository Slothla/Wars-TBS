// 从数据表生成 docs/兵种表.md 和 docs/指挥官.md。改完 src/data/ 里的数字跑一下：node tools/docs.mjs
import { writeFileSync } from 'node:fs';
import { UNITS, MAIN, SIDE } from '../src/data/units.js';
import { TERRAIN, WALK_NAME } from '../src/data/terrain.js';
import { COS, POWER_BONUS } from '../src/data/cos.js';
const out = (f, s) => writeFileSync(new URL('../docs/' + f, import.meta.url), s), row = a => `| ${a.join(' | ')} |\n`, head = a => row(a) + row(a.map(() => '---')), money = n => n.toLocaleString('en-US');

out('兵种表.md', `# 兵种表\n\n由 \`node tools/docs.mjs\` 从 \`src/data/units.js\` 生成，不用手改。所有阵营用同一份。\n\n## 数值\n\n${head(['兵种', '造价', '移动', '走法', '视野', '燃料', '射程', '主武器', '副武器', '说明'])}${UNITS.map(u => row([u.name, money(u.cost), u.move, WALK_NAME[u.walk], u.see, u.fuel + (u.burn ? `，每天 -${u.burn}` : ''), u.range ? (u.range[1] === 1 ? '贴脸' : u.range.join('~')) : '不能打', u.main ? `${u.main}×${u.ammo}` : '无', u.side ?? '无', u.say])).join('')}
## 伤害表\n\n满耐久打满耐久，不算地形和指挥官，能打掉百分之几。竖着找谁打，横着找打谁。主副武器取当时会用的那个（主武器打得着就用主武器）。\n\n${head(['', ...UNITS.map(u => u.short)])}${UNITS.filter(u => u.range).map(a => row([`**${a.short}**`, ...UNITS.map(b => MAIN[a.i][b.i] || SIDE[a.i][b.i] || '')])).join('')}
## 地形\n\n${head(['地形', '字符', '防御星', ...Object.values(WALK_NAME), '说明'])}${TERRAIN.map(t => row([t.name, t.id === 'husk' ? '' : `\`${t.ch}\``, t.star, ...Object.keys(WALK_NAME).map(w => t.cost[w] ?? ''), t.say])).join('')}`);

out('指挥官.md', `# 指挥官\n\n由 \`node tools/docs.mjs\` 从 \`src/data/cos.js\` 生成，不用手改。\n\n兵种大家一样，差别全在这里。开招期间全军攻防另外 +${POWER_BONUS}，持续到自己下个回合开始。\n\n${COS.map(c => `## ${c.name}（${c.en}）\n\n${c.from}。${c.bio}\n\n- **平时：${c.day.name}**　${c.day.say}\n- **小招 ${c.p1.star} 星：${c.p1.name}**　${c.p1.say}\n- **大招 ${c.p2.star} 星：${c.p2.name}**　${c.p2.say}\n- **立绘要点**　${c.look}\n- **台词**　开局“${c.lines.open}”　小招“${c.lines.p1}”　大招“${c.lines.p2}”　赢“${c.lines.win}”　输“${c.lines.lose}”\n`).join('\n')}`);
console.log('写好了 docs/兵种表.md 和 docs/指挥官.md');
