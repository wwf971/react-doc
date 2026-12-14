import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { parse as yamlParse } from 'yaml';
import { assetStoreCreate } from './doc-asset-store.ts';
import { docAssetConfigLoad } from './doc-source.ts';
import { ASSET_STORAGE_API_SET_LIST, assetStorageTypeApiSetListGet } from './doc-asset-storage.ts';
import { assetFeatureStateListGet } from '../src/lib/doc-asset-feature.js';

// the features an item turns on, as the local store keeps them (doc_page_impl_asset.md#item-features)

function fixtureCreate() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'doc-asset-feature-'));
  const pageDir = path.join(dir, 'page');
  fs.mkdirSync(path.join(pageDir, '.doc-page'), { recursive: true });
  fs.writeFileSync(path.join(pageDir, 'a.md'), '# A\n');
  fs.writeFileSync(path.join(pageDir, '.doc-page', 'entry.yaml'), [
    'docEntry:', '  title: Fixture', 'source:', '  - action: addFolder', '    alias: docs', '    path: ..', '    collect: recursive',
    'sidePanelById:', '  main:', '    tree:', '      - doc: ~docs/a.md', '',
  ].join('\n'));
  fs.writeFileSync(path.join(dir, 'config.yaml'), ['docEntry:', '  dir: ./page', ''].join('\n'));
  return dir;
}

const storeOf = (dir) => assetStoreCreate(docAssetConfigLoad(path.join(dir, 'config.yaml')));
const FEATURE = { index: { fieldList: [{ name: 'title', value: 'Quarterly report' }, { name: 'body', from: 'data' }] } };
const FEATURE_KEPT = { index: { fieldList: [{ name: 'title', type: 'text', value: 'Quarterly report' }, { name: 'body', type: 'text', from: 'data' }] } };

function itemFileRead(dir, item) {
  const found = [];
  const walk = (folder) => {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      const full = path.join(folder, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name === 'item.yaml' && full.includes(item.itemId)) found.push(full);
    }
  };
  walk(dir);
  return yamlParse(fs.readFileSync(found[0], 'utf8'));
}

test('an item is made with the features it turns on, and its file says them', () => {
  const dir = fixtureCreate();
  const store = storeOf(dir);
  const made = store.itemCreate({ name: 'report', lang: 'md', data: Buffer.from('hello'), feature: FEATURE });
  assert.deepEqual(made.item.feature, FEATURE_KEPT);
  assert.deepEqual(itemFileRead(dir, made.item).feature, FEATURE_KEPT);
  assert.deepEqual(storeOf(dir).itemGet(made.item.itemId).feature, FEATURE_KEPT);
  const plain = store.itemCreate({ name: 'plain', lang: 'md', data: Buffer.from('hello') });
  assert.equal(plain.item.feature, undefined);
  assert.equal('feature' in itemFileRead(dir, plain.item), false);
});

test('the features are set whole: a change of other metadata keeps them, null turns them off', () => {
  const dir = fixtureCreate();
  const store = storeOf(dir);
  const made = store.itemCreate({ name: 'report', lang: 'md', data: Buffer.from('hello'), feature: FEATURE });
  assert.deepEqual(store.itemMetaSet(made.item.itemId, { contentType: 'text/plain' }).feature, FEATURE_KEPT);
  const narrowed = store.itemMetaSet(made.item.itemId, { feature: { index: { fieldList: [{ name: 'body', from: 'data' }] } } });
  assert.deepEqual(narrowed.feature, { index: { fieldList: [{ name: 'body', type: 'text', from: 'data' }] } });
  const off = store.itemMetaSet(made.item.itemId, { feature: null });
  assert.equal(off.feature, undefined);
  assert.equal('feature' in itemFileRead(dir, off), false);
  assert.equal(storeOf(dir).itemGet(made.item.itemId).eventList.at(-1).eventType, 'metaSet');
});

test('a declaration that does not read is a bad request; one in a file written by hand is left out', () => {
  const dir = fixtureCreate();
  const store = storeOf(dir);
  assert.throws(() => store.itemCreate({ name: 'bad', lang: 'md', data: Buffer.from('x'), feature: { sparkle: {} } }), (error) => error.code === -1);
  const made = store.itemCreate({ name: 'report', lang: 'md', data: Buffer.from('hello') });
  assert.throws(() => store.itemMetaSet(made.item.itemId, { feature: { index: { fieldList: [] } } }), (error) => error.code === -1);
  assert.equal(storeOf(dir).itemGet(made.item.itemId).feature, undefined);
});

test('a feature is served by the api set of a storage point: the local types keep it, a type that adds search serves it', () => {
  assert.ok(ASSET_STORAGE_API_SET_LIST.some((one) => one.id === 'search' && one.apiList.includes('itemSearch')));
  const item = { feature: FEATURE_KEPT };
  assert.deepEqual(assetFeatureStateListGet(item, assetStorageTypeApiSetListGet('file-tree')), [{ id: 'index', label: 'Search', isServed: false }]);
  assert.deepEqual(assetFeatureStateListGet(item, [...assetStorageTypeApiSetListGet('remote'), 'search']), [{ id: 'index', label: 'Search', isServed: true }]);
});
