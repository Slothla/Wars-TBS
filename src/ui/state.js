// 界面这一层共用的东西：当前这局、谁在看、设置、存档。
import { dump, load } from '../rules/game.js';
import { view, sees } from '../rules/sight.js';

export const S = { g: null, edit: null, tape: null, past: [], board: null, duel: null, me: 0, watch: false, mode: 'title', sel: null, run: 0, danger: false, low: new Map(), known: [], pacts: {}, fast: false, nay: false };
const KEY = 'wars-tbs', store = { get(k) { try { return JSON.parse(localStorage.getItem(`${KEY}/${k}`)); } catch { return null; } }, set(k, v) { try { v === null ? localStorage.removeItem(`${KEY}/${k}`) : localStorage.setItem(`${KEY}/${k}`, JSON.stringify(v)); } catch { return false; /* 浏览器不让存就算了，这局照样能玩 */ } heard?.(k); return true; } };
// 跨端存档要用的：直接拿、直接放存着的那段字，和“谁存了东西就告诉我一声”
let heard = null; export const hearStore = fn => { heard = fn; }, rawGet = k => { try { return localStorage.getItem(`${KEY}/${k}`); } catch { return null; } }, rawSet = (k, text) => { try { text === null ? localStorage.removeItem(`${KEY}/${k}`) : localStorage.setItem(`${KEY}/${k}`, text); return true; } catch { return false; } };
export const CLOUD = { url: '', pass: '', marks: {}, ...store.get('cloud') }, keepCloud = () => rawSet('cloud', JSON.stringify(CLOUD));

// 打包的时间，npm run build 写进去的。直接读 src/ 的开发页没有
export const BUILD = globalThis.WARS_BUILD ?? '';
export const opt = { duel: 'mine', speed: 1, sound: true, volume: 0.5, night: null, drag: 'auto', quality: 'auto', gear: 0, giveup: false, setup: null, ...store.get('opt') };
export const keepOpt = () => store.set('opt', opt);
export const isNight = () => opt.night ?? matchMedia('(prefers-color-scheme: dark)').matches;
const pack = () => ({ g: dump(S.g), me: S.me, at: Date.now(), tape: S.tape, nay: S.nay });
export const save = () => { if (S.g && !S.demo && !S.g.over) store.set('save', pack()); };
export const dropSave = () => store.set('save', null);
export const keepTape = () => { if (S.tape) store.set('last', S.tape); }, lastTape = () => store.get('last');      // 打完的那局留着，回头还能拷
// 自己的地图，和找模型用的地址密钥。各存各的，开局、存档都不碰它们
export const readMaps = () => { const l = store.get('maps'); return Array.isArray(l) ? l.filter(x => x?.key && Array.isArray(x.map?.rows)) : []; }, keepMaps = list => store.set('maps', list);
export const LLM = { url: '', key: '', model: '', ...store.get('llm') }, keepLLM = () => store.set('llm', LLM);
export const unpack = s => { if (!s?.g?.units || s.g.v !== 1) return null; try { return { g: load(s.g), me: s.me, at: s.at, tape: s.tape ?? null, nay: !!s.nay }; } catch { return null; } };
export const readSave = () => unpack(store.get('save'));
// 三格手动存档：1、2、3。还有一格 aside 是保底的：读档、退回、开新局之前，手上没打完的那局自动挪进去。才第一天的不挪，免得把正经的挤掉
export const SLOTS = [1, 2, 3], readSlot = k => unpack(store.get('slot/' + k)), writeSlot = k => store.set('slot/' + k, pack());
export const setAside = () => { const s = store.get('save'); if (s?.g?.day > 1) store.set('slot/aside', s); };

export const team = () => S.g.players[S.me].team;
export const seen = u => S.watch || sees(S.g, team(), u);
export const eyes = () => (S.watch || !S.g.fog ? null : view(S.g, team()));
export const human = p => !p.ai && !p.out;
export const myTurn = () => S.g && !S.g.over && !S.demo && S.g.turn === S.me && human(S.g.players[S.me]);
// 战雾里只记得据点上次看见时归谁
export function learn() { const v = eyes(), g = S.g; for (let c = 0; c < g.own.length; c++) if (!v || v[c]) S.known[c] = g.own[c]; S.known.length = g.own.length; }
