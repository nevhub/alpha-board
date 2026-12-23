'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { systemOverview } = require('../src/shared/system-map');
const { searchLocations, catalogPointFor, focusZoomFor } = require('../src/shared/star-map-search');

describe('star map location search', () => {
  it('returns no matches until a query is entered', () => {
    const stanton = systemOverview('stanton');
    assert.ok(stanton.locations.length >= 800);
    assert.deepEqual(searchLocations(stanton.locations, ''), []);
    assert.deepEqual(searchLocations(stanton.locations, '   '), []);
  });

  it('finds locations by name without returning the full list', () => {
    const stanton = systemOverview('stanton');
    const tressler = searchLocations(stanton.locations, 'tressler');
    assert.ok(tressler.length >= 2);
    assert.ok(tressler.length < stanton.locations.length);
    assert.ok(tressler.some((location) => location.name === 'Port Tressler'));
    assert.ok(tressler.some((location) => location.name === 'Port Tressler Clinic'));

    const area = searchLocations(stanton.locations, 'area');
    assert.ok(area.length > 1);
    assert.ok(area.some((location) => location.name === 'Area18'));
  });

  it('plots search matches, including parent fallbacks', () => {
    const stanton = systemOverview('stanton');
    const tressler = stanton.locations.find((location) => location.name === 'Port Tressler');
    const clinic = stanton.locations.find((location) => location.name === 'Port Tressler Clinic');
    const area = stanton.locations.find((location) => location.name === 'Area18');
    const tresslerPoint = catalogPointFor(stanton.layout, tressler);
    const clinicPoint = catalogPointFor(stanton.layout, clinic);
    const areaPoint = catalogPointFor(stanton.layout, area);
    const station = stanton.layout.stations.find((item) => item.name === 'Port Tressler');
    const city = stanton.layout.places.find((item) => item.name === 'Area18');
    assert.equal(tresslerPoint.x, station.x);
    assert.equal(clinicPoint.x, station.x);
    assert.equal(areaPoint.x, city.x);
    assert.ok(focusZoomFor(tresslerPoint) > focusZoomFor({ kind: 'planet' }));
  });

  it('plots Pyro outposts that have station positions', () => {
    const pyro = systemOverview('pyro');
    const rustville = pyro.locations.find((location) => location.name === 'Rustville');
    const point = catalogPointFor(pyro.layout, rustville);
    const station = pyro.layout.stations.find((item) => item.name === 'Rustville');
    assert.ok(point);
    assert.equal(point.x, station.x);
    assert.equal(point.y, station.y);
  });
});
