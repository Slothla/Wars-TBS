// 地形表。
//   ch    画地图用的字符
//   star  防御星，一颗星大约少挨一成伤害（飞机吃不到）
//   cost  各种走法踏进这一格要花几点移动力，没写就是进不去
//   hold  可以占领；pay 每天给钱；fix 能给哪类部队维修补给；make 能造哪类部队
//   hide  战雾里能藏人，敌人贴脸才看得见
export const WALK_NAME = { foot: '步行', boots: '山地靴', tire: '轮胎', tread: '履带', air: '飞行', ship: '舰船', barge: '登陆艇' };

const LAND = { foot: 1, boots: 1, tire: 1, tread: 1, air: 1 };
export const TERRAIN = [
  { id: 'plain', ch: '.', name: '平原', star: 1, cost: { foot: 1, boots: 1, tire: 2, tread: 1, air: 1 }, say: '轮胎在草地上会打滑' },
  { id: 'wood', ch: 'T', name: '森林', star: 2, cost: { foot: 1, boots: 1, tire: 3, tread: 2, air: 1 }, hide: true, say: '战雾里能藏人' },
  { id: 'mount', ch: 'M', name: '山地', star: 4, cost: { foot: 2, boots: 1, air: 1 }, say: '只有步兵上得去，站在上面看得远' },
  { id: 'road', ch: '-', name: '公路', star: 0, cost: LAND, say: '跑得快，但没地方躲' },
  { id: 'bridge', ch: '=', name: '桥', star: 0, cost: LAND, say: '船过不去' },
  { id: 'river', ch: 'r', name: '河流', star: 0, cost: { foot: 2, boots: 1, air: 1 }, wet: true, say: '只有步兵能蹚过去' },
  { id: 'sea', ch: '~', name: '海', star: 0, cost: { air: 1, ship: 1, barge: 1 }, wet: true, sea: true, say: '船走的' },
  { id: 'reef', ch: 'x', name: '礁石', star: 1, cost: { air: 1, ship: 2, barge: 2 }, wet: true, sea: true, hide: true, say: '战雾里能藏船' },
  { id: 'shoal', ch: 's', name: '沙滩', star: 0, cost: { ...LAND, barge: 1 }, wet: true, say: '登陆舰在这里装卸' },
  { id: 'hq', ch: 'H', name: '司令部', star: 4, cost: LAND, hold: true, pay: true, fix: 'land', say: '被占就输了' },
  { id: 'city', ch: 'C', name: '城市', star: 3, cost: LAND, hold: true, pay: true, fix: 'land', say: '每天收钱，还能修地面部队' },
  { id: 'factory', ch: 'F', name: '工厂', star: 3, cost: LAND, hold: true, pay: true, fix: 'land', make: 'land', say: '造地面部队' },
  { id: 'airport', ch: 'A', name: '机场', star: 3, cost: LAND, hold: true, pay: true, fix: 'air', make: 'air', say: '造飞机、修飞机' },
  { id: 'port', ch: 'P', name: '港口', star: 3, cost: { ...LAND, ship: 1, barge: 1 }, hold: true, pay: true, fix: 'sea', make: 'sea', say: '造船、修船' },
  { id: 'tower', ch: 'R', name: '指挥塔', star: 3, cost: LAND, hold: true, say: '每占一座，全军攻击 +5' },
  { id: 'silo', ch: 'S', name: '导弹井', star: 3, cost: LAND, say: '步兵走进去能发射一次，炸一片' },
  { id: 'husk', ch: 's0', name: '空导弹井', star: 3, cost: LAND, say: '已经发射过了' },
];
TERRAIN.forEach((t, i) => { t.i = i; });
export const T = Object.fromEntries(TERRAIN.map(t => [t.id, t.i]));
export const BY_CHAR = Object.fromEntries(TERRAIN.map(t => [t.ch, t.i]));
export const CAPTURE = 20;            // 占领要凑满多少点，满编步兵一回合 10 点
export const TOWER_ATK = 5;
export const SILO = { range: 2, hurt: 30 };  // 导弹井：半径几格、掉多少血（100 是满）
