import test from 'node:test';
import assert from 'node:assert/strict';
import { MAPS } from '../src/data/maps.js';
import { unfold, inspect } from '../src/rules/maps.js';

test('每张自带地图都通过体检', () => { for (const m of MAPS) assert.deepEqual(inspect(m), [], m.name); });
test('体检拦得住坏地图', () => {
  const ok = { id: 'x', name: 'x', rows: Array(8).fill('........') };
  assert.ok(inspect(ok).some(s => s.includes('司令部')));
  assert.ok(inspect({ ...ok, rows: ['..', '...'] })[0].includes('格'));
  assert.ok(inspect({ ...ok, rows: Array(8).fill('...?....') })[0].includes('不认识'));
  assert.ok(inspect({ ...MAPS[0], fold: null, rows: MAPS[0].rows.concat(MAPS[0].rows), own: MAPS[0].own }).length > 0);
});
test('折叠：转半圈之后两边一样', () => { for (const m of MAPS.filter(m => m.fold === 'turn')) { const b = unfold(m), n = b.t.length; for (let c = 0; c < n; c++) { assert.equal(b.t[c], b.t[n - 1 - c], m.name); assert.equal(b.own[c] < 0 ? -1 : 1 - b.own[c], b.own[n - 1 - c], m.name); } } });
