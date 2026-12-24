'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { listHarvestables, searchHarvestables } = require('../src/shared/harvestables');

describe('harvestables list', () => {
  it('lists harvestables for Stanton, Pyro, and Nyx', () => {
    const items = listHarvestables();
    assert.ok(items.length >= 20);
    assert.ok(items.some((item) => item.systems.includes('stanton')));
    assert.ok(items.some((item) => item.systems.includes('pyro')));
    assert.ok(items.some((item) => item.systems.includes('nyx')));
  });

  it('lists harvestable names from A to Z', () => {
    const names = listHarvestables().map((item) => item.name);
    const sorted = [...names].sort((left, right) => left.localeCompare(right, 'en', { sensitivity: 'base' }));
    assert.deepEqual(names, sorted);
    assert.equal(names[0], 'Amiant Pod');
    assert.equal(names[names.length - 1], 'Wuotan Seed');
  });

  it('finds Pouchweed near Nam on Nyx I', () => {
    const matches = searchHarvestables('pouchweed');
    assert.equal(matches.length, 1);
    assert.equal(matches[0].name, 'Pouchweed');
    assert.equal(matches[0].where, 'Near Nam on Nyx I');
    assert.ok(searchHarvestables('nam').some((item) => item.name === 'Pouchweed'));
    assert.ok(searchHarvestables('nyx i').some((item) => item.name === 'Pouchweed'));
  });

  it('filters by system and keeps an empty search as the full list', () => {
    const all = searchHarvestables('', 'all');
    const pyro = searchHarvestables('', 'pyro');
    const nyx = searchHarvestables('nyx', 'all');
    assert.equal(all.length, listHarvestables().length);
    assert.ok(pyro.length > 0);
    assert.ok(pyro.length < all.length);
    assert.ok(pyro.every((item) => item.systems.includes('pyro')));
    assert.ok(pyro.some((item) => item.name === 'Decari Pod'));
    assert.ok(nyx.some((item) => item.name === 'Pouchweed'));
    assert.deepEqual(searchHarvestables('zzzz-not-a-harvestable'), []);
  });
});
