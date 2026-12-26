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
    assert.equal(items.filter((item) => ['Plant', 'Fruit', 'Waste', 'Fungus', 'Shell', 'Lichen', 'Remains'].includes(item.kind)).length, 22);
  });

  it('adds in-game fauna and loot from the fauna sheet', () => {
    const items = listHarvestables();
    const names = items.map((item) => item.name);
    for (const name of [
      'Boreal Quasi Grazer',
      'Desert Quasi Grazer',
      'Grasslands Quasi Grazer',
      'Tundra Quasi Grazer',
      'Boreal Quasi Grazer Egg',
      'Desert Quasi Grazer Egg',
      'Grasslands Quasi Grazer Egg',
      'Tundra Quasi Grazer Tongue',
      'Juvenile Valakkar',
      'Valakkar Tooth',
      'Cave Kopion',
      'Forest Kopion',
      'Savannah Kopion',
      'Tundra Kopion',
      'Cave Kopion Horn',
      'Forest Kopion Horn',
      'Kopion Horn',
      'Tundra Kopion Horn',
      'Marok',
      'Savannah Marok',
      'Marok Gem',
      'Seanut',
      'Stone Bug',
      'Vent Slug',
      'Turtle',
    ]) {
      assert.ok(names.includes(name), name);
    }
    for (const name of [
      'Jungle Quasi Grazer',
      'Apex Valakkar',
      'Adult Valakkar',
      'Jungle Valakkar',
      'Cave Valakkar',
      'Aloprat',
      'Stormwal',
      'Xiphopod',
    ]) {
      assert.equal(names.includes(name), false, name);
    }
    const desert = items.find((item) => item.name === 'Desert Quasi Grazer');
    assert.deepEqual(desert.systems, ['stanton', 'pyro']);
    assert.ok(desert.where.includes('Hurston'));
    assert.ok(desert.where.includes('Pyro 4'));
    const turtle = items.find((item) => item.name === 'Turtle');
    assert.equal(turtle.where, 'A18 carts and cargo decks');
    assert.equal(searchHarvestables('quasi grazer').length >= 4, true);
    assert.equal(searchHarvestables('stone bug').some((item) => item.name === 'Stone Bug'), true);
    assert.equal(searchHarvestables('stone bug').some((item) => item.name === 'Stone Bug Shell'), true);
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
