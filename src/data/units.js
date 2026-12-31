// 兵种表。所有阵营用的都是这一份，谁也不多谁也不少，差别只在指挥官。
//
//   cost 造价  move 移动力  walk 走法  see 视野  fuel 燃料  burn 每天自己耗的燃料（耗光就没）
//   ammo 主武器弹药  range 射程（最近大于 1 的是间接部队：动了就不能打，挨打不还手）
//   carry 能装几个、装哪几种
const LAND_ALL = ['inf', 'at', 'recon', 'apc', 'arty', 'tank', 'flak', 'sam', 'mlrs', 'heavy', 'giant'];
const AIR_ALL = ['lift', 'heli', 'jet', 'bomber', 'ghost'];

export const UNITS = [
  { id: 'inf', name: '步兵', kind: 'land', cost: 1000, move: 3, walk: 'foot', see: 2, fuel: 99, range: [1, 1], foot: true, main: null, side: '步枪',
    say: '便宜，能占领。前几天多造点，地盘就是钱', good: '占领、挡路', bad: '几乎所有带炮的' },
  { id: 'at', name: '火箭兵', kind: 'land', cost: 3000, move: 2, walk: 'boots', see: 2, fuel: 70, ammo: 3, range: [1, 1], foot: true, main: '火箭筒', side: '机枪',
    say: '走得慢，但翻山过河不费劲，一发火箭筒能打残坦克', good: '轻坦、侦察车', bad: '防空车、飞机' },
  { id: 'recon', name: '侦察车', kind: 'land', cost: 4000, move: 8, walk: 'tire', see: 5, fuel: 80, range: [1, 1], main: null, side: '车载机枪',
    say: '跑得最远看得最远，专门追步兵', good: '步兵、火箭兵', bad: '坦克' },
  { id: 'apc', name: '补给车', kind: 'land', cost: 5000, move: 6, walk: 'tread', see: 1, fuel: 70, range: null, main: null, side: null, carry: { n: 1, who: ['inf', 'at'] }, supply: true,
    say: '能拉一队步兵，每天自动给身边的部队加油装弹。不能打', good: '送步兵抢地盘', bad: '谁都能打它' },
  { id: 'arty', name: '自走炮', kind: 'land', cost: 6000, move: 5, walk: 'tread', see: 1, fuel: 50, ammo: 9, range: [2, 3], main: '榴弹炮', side: null,
    say: '隔着两三格开火，对方还不了手。前面要有人挡着', good: '守路口', bad: '被贴脸就完了' },
  { id: 'tank', name: '轻坦', kind: 'land', cost: 7000, move: 6, walk: 'tread', see: 3, fuel: 70, ammo: 9, range: [1, 1], main: '坦克炮', side: '机枪',
    say: '什么都能打一点，战线的骨架', good: '步兵、侦察车、自走炮', bad: '重坦、轰炸机' },
  { id: 'flak', name: '防空车', kind: 'land', cost: 8000, move: 6, walk: 'tread', see: 2, fuel: 60, ammo: 9, range: [1, 1], main: '高射机炮', side: null,
    say: '直升机的天敌，扫步兵也是一片一片的', good: '直升机、步兵', bad: '坦克' },
  { id: 'sam', name: '导弹车', kind: 'land', cost: 10000, move: 5, walk: 'tire', see: 5, fuel: 50, ammo: 6, range: [3, 5], main: '防空导弹', side: null,
    say: '只打飞机，打得又远又狠。隐形机一旦被人贴住照出来，它在射程里也打得着', good: '所有飞机', bad: '所有地面部队' },
  { id: 'mlrs', name: '火箭炮', kind: 'land', cost: 15000, move: 5, walk: 'tire', see: 1, fuel: 50, ammo: 6, range: [3, 5], main: '火箭弹', side: null,
    say: '自走炮的大哥，更远更疼，也更怕被贴脸', good: '远处的一切地面目标', bad: '被贴脸就完了' },
  { id: 'heavy', name: '重坦', kind: 'land', cost: 16000, move: 5, walk: 'tread', see: 2, fuel: 50, ammo: 8, range: [1, 1], main: '重炮', side: '机枪',
    say: '轻坦打它像挠痒，它打轻坦一炮一个', good: '轻坦、防空车', bad: '轰炸机、超重坦' },
  { id: 'giant', name: '超重坦', kind: 'land', cost: 24000, move: 5, walk: 'tread', see: 2, fuel: 60, ammo: 6, range: [1, 1], main: '双联重炮', side: '机枪',
    say: '地面上没有它推不动的线，除了你的钱包', good: '所有地面部队', bad: '轰炸机、围攻' },
  { id: 'lift', name: '运输直升机', short: '运输机', kind: 'air', cost: 5000, move: 6, walk: 'air', see: 2, fuel: 99, burn: 2, range: null, main: null, side: null, carry: { n: 1, who: ['inf', 'at'] },
    say: '拉一队步兵飞过山和海', good: '空投占领', bad: '一碰就碎' },
  { id: 'heli', name: '武装直升机', short: '武直', kind: 'air', cost: 9000, move: 6, walk: 'air', see: 3, fuel: 99, burn: 2, ammo: 6, range: [1, 1], main: '反坦克导弹', side: '机炮',
    say: '无视地形，坦克打不着它几下', good: '坦克、步兵', bad: '防空车、战斗机' },
  { id: 'jet', name: '战斗机', kind: 'air', cost: 20000, move: 9, walk: 'air', see: 2, fuel: 99, burn: 5, ammo: 9, range: [1, 1], main: '空对空导弹', side: null,
    say: '天上的王，但打不了地面', good: '所有飞机', bad: '导弹车、巡洋舰' },
  { id: 'bomber', name: '轰炸机', kind: 'air', cost: 22000, move: 7, walk: 'air', see: 2, fuel: 99, burn: 5, ammo: 9, range: [1, 1], main: '炸弹', side: null,
    say: '地上水上，几乎一炸一个没', good: '所有地面和水面目标', bad: '战斗机、防空车、导弹车' },
  { id: 'ghost', name: '隐形机', kind: 'air', cost: 24000, move: 6, walk: 'air', see: 4, fuel: 60, burn: 5, ammo: 6, range: [1, 1], main: '全能导弹', side: null, hide: { burn: 8, by: ['jet', 'ghost', 'sam', 'carrier'], on: '隐形', off: '现身' },
    say: '天上地下都能打，就是费油。隐形之后贴脸才看得见，打得着它的只有战斗机、导弹车、航母和同类', good: '落单的贵东西', bad: '战斗机、导弹车、油量表' },
  { id: 'mender', name: '修理船', kind: 'sea', cost: 7500, move: 7, walk: 'barge', see: 1, fuel: 99, burn: 1, range: null, main: null, side: null, carry: { n: 2, who: ['inf', 'at'] }, supply: true, mend: true,
    say: '跑得快，能上沙滩，捎两队步兵。每天自动给身边补满油弹，还能动手修好一队 1 格血，照价收一成', good: '跟着舰队走、抢小岛', bad: '谁都能打它' },
  { id: 'barge', name: '登陆舰', kind: 'sea', cost: 12000, move: 6, walk: 'barge', see: 1, fuel: 99, burn: 1, range: null, main: null, side: null, carry: { n: 2, who: LAND_ALL },
    say: '一次装两队地面部队，在沙滩或港口上下', good: '抢滩', bad: '潜艇、战列舰' },
  { id: 'cruiser', name: '巡洋舰', kind: 'sea', cost: 18000, move: 6, walk: 'ship', see: 3, fuel: 99, burn: 1, ammo: 9, range: [1, 1], main: '深水炸弹', side: '高射炮', carry: { n: 2, who: ['lift', 'heli'] },
    say: '舰队的伞：防空、反潜都靠它，还能停两架直升机', good: '潜艇、所有飞机', bad: '战列舰' },
  { id: 'sub', name: '潜艇', kind: 'sea', cost: 20000, move: 5, walk: 'ship', see: 5, fuel: 60, burn: 1, ammo: 6, range: [1, 1], main: '鱼雷', side: null, hide: { burn: 5, by: ['cruiser', 'sub'], on: '下潜', off: '上浮' },
    say: '潜下去之后贴脸才看得见，只有巡洋舰和同类打得着', good: '战列舰、航母、登陆舰', bad: '巡洋舰' },
  { id: 'ship', name: '战列舰', kind: 'sea', cost: 28000, move: 5, walk: 'ship', see: 2, fuel: 99, burn: 1, ammo: 9, range: [2, 6], main: '巨炮', side: null,
    say: '射程六格，岸上水上一起轰', good: '射程里的一切', bad: '潜艇、轰炸机' },
  { id: 'carrier', name: '航母', kind: 'sea', cost: 28000, move: 5, walk: 'ship', see: 4, fuel: 99, burn: 1, ammo: 9, range: [3, 8], main: '舰空导弹', side: null, carry: { n: 2, who: AIR_ALL }, supply: 'air',
    say: '会移动的机场：挨着它的飞机每天自动补满，外加一片禁飞区，照出来的隐形机也跑不掉。打不了船和地面', good: '所有飞机', bad: '潜艇、轰炸机' },
];

// 伤害表：满血打满血、不算地形和指挥官，能打掉百分之几。“-”是打不着。都是 5 的倍数，1 是刮痧。
// 两条规矩，记住了就不用背表：
//   1. 同类互殴是 55，先开火的占便宜（步兵、火箭兵、三档坦克、防空车、武直、战斗机、隐形机、潜艇、战列舰）
//   2. 侦察车、补给车、自走炮、导弹车、火箭炮的皮一样薄，挨打按同一档算
const DAMAGE = `
主武器     步兵 火箭 侦察 补给 自走 轻坦 防空 导弹 火炮 重坦 超重  运输 武直 战斗 轰炸 隐形  修理 登陆 巡洋 潜艇 战列 航母
at         -    -    80   80   80   55   60   80   80   20   10    -    -    -    -    -     -    -    -    -    -    -
arty       90   80   80   80   80   65   70   80   80   45   30    -    -    -    -    -     70   60   50   60   40   40
tank       -    -    80   80   80   55   65   80   80   15   10    -    -    -    -    -     20   15   5    5    1    1
flak       100  100  50   50   50   25   55   50   50   10   5     115  115  60   70   70    -    -    -    -    -    -
sam        -    -    -    -    -    -    -    -    -    -    -     115  115  100  100  100   -    -    -    -    -    -
mlrs       95   90   90   90   90   80   85   90   90   55   40    -    -    -    -    -     75   65   70   80   55   50
heavy      -    -    105  105  105  85   100  105  105  55   35    -    -    -    -    -     40   35   40   10   10   10
giant      -    -    125  125  125  105  115  125  125  80   55    -    -    -    -    -     50   45   50   15   15   15
heli       -    -    65   65   65   55   25   65   65   25   15    -    -    -    -    -     70   60   25   25   25   25
jet        -    -    -    -    -    -    -    -    -    -    -     100  100  55   100  85    -    -    -    -    -    -
bomber     110  110  105  105  105  105  95   105  105  95   70    -    -    -    -    -     105  95   55   95   75   75
ghost      90   85   85   85   85   75   50   85   85   65   45    90   80   45   70   55    75   65   40   55   45   45
cruiser    -    -    -    -    -    -    -    -    -    -    -     -    -    -    -    -     50   45   30   90   10   10
sub        -    -    -    -    -    -    -    -    -    -    -     -    -    -    -    -     95   95   25   55   65   75
ship       95   90   90   90   90   80   85   90   90   55   40    -    -    -    -    -     100  95   90   95   55   60
carrier    -    -    -    -    -    -    -    -    -    -    -     115  115  100  100  100   -    -    -    -    -    -
副武器
inf        55   45   15   15   15   5    5    15   15   1    1     30   10   -    -    -     -    -    -    -    -    -
at         65   55   25   25   25   5    5    25   25   1    1     35   10   -    -    -     -    -    -    -    -    -
recon      75   65   40   40   40   5    5    40   40   1    1     35   10   -    -    -     -    -    -    -    -    -
tank       75   70   45   45   45   5    5    45   45   1    1     40   10   -    -    -     -    -    -    -    -    -
heavy      100  95   50   50   50   10   10   50   50   1    1     45   15   -    -    -     -    -    -    -    -    -
giant      115  110  60   60   60   15   15   60   60   5    5     55   20   -    -    -     -    -    -    -    -    -
heli       75   70   30   30   30   5    5    30   30   1    1     90   55   -    -    -     -    -    -    -    -    -
cruiser    -    -    -    -    -    -    -    -    -    -    -     115  115  55   65   75    -    -    -    -    -    -
`;

UNITS.forEach((u, i) => { u.i = i; u.short ??= u.name; u.burn ??= 0; u.ammo ??= 0; u.indirect = !!u.range && u.range[0] > 1; });
export const U = Object.fromEntries(UNITS.map(u => [u.id, u]));

const none = () => UNITS.map(() => 0);
export const MAIN = UNITS.map(none), SIDE = UNITS.map(none);
{
  let into = MAIN;
  for (const line of DAMAGE.trim().split('\n')) {
    const [id, ...cells] = line.trim().split(/\s+/);
    if (id === '副武器') { into = SIDE; continue; }
    if (!U[id]) continue;
    if (cells.length !== UNITS.length) throw Error(`伤害表 ${id} 这一行有 ${cells.length} 个数，应该是 ${UNITS.length} 个`);
    into[U[id].i] = cells.map(x => (x === '-' ? 0 : +x));
  }
}
