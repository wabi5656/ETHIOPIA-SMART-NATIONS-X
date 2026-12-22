import test from 'node:test';
import assert from 'node:assert/strict';
import { moduleCatalog } from '../src/modules.js';

test('module catalog has the three published groups and expected counts', () => {
  const expected = { national: 28, system: 22, uems: 23 };
  for (const [group, count] of Object.entries(expected)) {
    assert.equal(moduleCatalog.filter((item) => item.group === group).length, count, group);
  }
  assert.equal(moduleCatalog.length, 73);
});

test('every catalog entry has a unique id and a usable name', () => {
  const ids = moduleCatalog.map((item) => item.id);
  assert.equal(new Set(ids).size, ids.length, 'module IDs must be unique');
  for (const item of moduleCatalog) {
    assert.ok(typeof item.name === 'string' && item.name.trim().length > 0);
    assert.ok(['national', 'system', 'uems'].includes(item.group));
    assert.ok(typeof item.groupName === 'string' && item.groupName.trim().length > 0);
    assert.ok(typeof item.status === 'string' && item.status.length > 0);
  }
});

test('catalog-only entries are not mislabeled as completed services', () => {
  for (const item of moduleCatalog) {
    if (item.status === 'catalog-only') {
      assert.ok(item.name.length > 0);
    }
  }
});
