import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AssetFeatureError, assetFeatureHas, assetFeatureNormalize, assetFeatureRead, assetFeatureStateListGet,
} from './doc-asset-feature.js';

const DECLARED = {
  index: {
    fieldList: [
      { name: 'title', type: 'text', value: 'Quarterly report' },
      { name: 'body', from: 'data' },
      { name: 'label', type: 'text', from: 'name' },
      { name: 'tag', type: 'exact', value: ['finance', 2026, true] },
    ],
  },
};

test('a field is given or taken; its type is text when none is said', () => {
  assert.deepEqual(assetFeatureNormalize(DECLARED), {
    index: {
      fieldList: [
        { name: 'title', type: 'text', value: 'Quarterly report' },
        { name: 'body', type: 'text', from: 'data' },
        { name: 'label', type: 'text', from: 'name' },
        { name: 'tag', type: 'exact', value: ['finance', 2026, true] },
      ],
    },
  });
});

test('no feature, and a feature turned off, is none', () => {
  assert.deepEqual(assetFeatureNormalize(null), {});
  assert.deepEqual(assetFeatureNormalize(undefined), {});
  assert.deepEqual(assetFeatureNormalize({}), {});
  assert.deepEqual(assetFeatureNormalize({ index: null }), {});
});

test('a declaration that does not read is refused, with where', () => {
  const badList = [
    { sparkle: {} },
    { index: {} },
    { index: { fieldList: [{ name: 'a b', value: 'x' }] } },
    { index: { fieldList: [{ name: 'a', value: 'x' }, { name: 'a', value: 'y' }] } },
    { index: { fieldList: [{ name: 'a' }] } },
    { index: { fieldList: [{ name: 'a', value: 'x', from: 'data' }] } },
    { index: { fieldList: [{ name: 'a', from: 'owner' }] } },
    { index: { fieldList: [{ name: 'a', type: 'exact', from: 'data' }] } },
    { index: { fieldList: [{ name: 'a', type: 'text', value: ['x'] }] } },
    { index: { fieldList: [{ name: 'a', type: 'exact', value: { x: 1 } }] } },
    { index: { fieldList: [{ name: 'a', value: 'x'.repeat(20000) }] } },
    'index',
    ['index'],
  ];
  for (const bad of badList) assert.throws(() => assetFeatureNormalize(bad), AssetFeatureError, JSON.stringify(bad).slice(0, 80));
});

test('what was read from a file and does not read is left out', () => {
  assert.deepEqual(assetFeatureRead({ sparkle: {} }), {});
  assert.deepEqual(assetFeatureRead(DECLARED).index.fieldList.length, 4);
});

test('a feature is served where the storage point promises its api set', () => {
  const item = { feature: assetFeatureNormalize(DECLARED) };
  assert.equal(assetFeatureHas(item, 'index'), true);
  assert.equal(assetFeatureHas({}, 'index'), false);
  assert.deepEqual(assetFeatureStateListGet(item, ['item', 'partition', 'search']), [{ id: 'index', label: 'Search', isServed: true }]);
  assert.deepEqual(assetFeatureStateListGet(item, ['item', 'partition']), [{ id: 'index', label: 'Search', isServed: false }]);
  assert.deepEqual(assetFeatureStateListGet({}, ['search']), []);
});
