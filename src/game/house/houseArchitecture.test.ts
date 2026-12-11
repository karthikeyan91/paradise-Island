import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HOUSE_ARCH,
  computeFoundationPiers,
  generateThatchRoofBundles,
  generateWallClapboardSpans,
  getHouseWallOpenings,
} from './houseArchitecture';

test('foundation stone piers anchor solidly below local sculpted terrain with zero floating gaps', () => {
  const piers = computeFoundationPiers();
  assert.ok(piers.length >= 12, 'house should have perimeter and porch foundation piers');
  for (const p of piers) {
    assert.ok(
      p.pierBottomY < p.terrainLocalY - 0.3,
      `pier at (${p.localX}, ${p.localZ}) must sink deeply below terrain`,
    );
    assert.ok(
      p.pierTopY > p.pierBottomY + 0.4,
      `pier at (${p.localX}, ${p.localZ}) must have positive vertical height`,
    );
  }
});

test('front wall clapboard plank spans leave clean unobstructed doorway and window openings', () => {
  const openings = getHouseWallOpenings();
  const spans = generateWallClapboardSpans(HOUSE_ARCH.width, HOUSE_ARCH.wallH, openings.front, 11);
  assert.ok(spans.length > 40, 'front wall should consist of many individual timber clapboard planks');

  const door = openings.front.find((o) => o.kind === 'door')!;
  assert.ok(door.width >= 1.38 && door.height >= 2.28, 'front doorway must allow comfortable player entry');

  for (const s of spans) {
    const sLeft = s.u - s.length / 2;
    const sRight = s.u + s.length / 2;
    const sBot = s.y - s.height * 0.42;
    const sTop = s.y + s.height * 0.42;

    for (const op of openings.front) {
      const opLeft = op.uCenter - op.width / 2 + 0.02;
      const opRight = op.uCenter + op.width / 2 - 0.02;
      const opBot = op.yBottom + 0.03;
      const opTop = op.yBottom + op.height - 0.03;
      const overlapsX = sRight > opLeft && sLeft < opRight;
      const overlapsY = sTop > opBot && sBot < opTop;
      assert.equal(
        overlapsX && overlapsY,
        false,
        `clapboard plank at u=${s.u.toFixed(2)}, y=${s.y.toFixed(2)} must not block ${op.kind}`,
      );
    }
  }
});

test('layered palm-thatch roof courses overlap physically and cover full roof span with overhangs', () => {
  const roof = generateThatchRoofBundles();
  assert.ok(roof.courseCount >= 7, 'roof should have multiple stepped overlapping thatch courses');
  assert.ok(roof.bundles.length >= 250, 'roof should use hundreds of instanced 3D palm-thatch bundles');

  const stepSlope = (roof.slopeLen + 0.28) / roof.courseCount;
  for (const b of roof.bundles) {
    assert.ok(
      b.lenSlope > stepSlope * 1.25,
      'each thatch bundle course must physically overlap the course below it',
    );
    assert.ok(b.thickness >= 0.11, 'thatch bundles must have genuine 3D thickness');
  }
});
