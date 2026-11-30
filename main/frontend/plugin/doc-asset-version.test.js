import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { autorun } from 'mobx';
import { parse as yamlParse } from 'yaml';
import { assetStoreCreate } from './doc-asset-store.ts';
import { docAssetMiddlewareCreate } from './doc-asset-server.ts';
import { docAssetConfigLoad, loadConfigDoc } from './doc-source.ts';
import { objectFrontendConfigOfDocPageListGet } from './doc-object-frontend.ts';
import { DocAssetStore } from '../src/store/DocAssetStore.ts';
import { DocObjectFrontendStore } from '../src/store/DocObjectFrontendStore.ts';
import { objectFrontendServiceBuild } from '../../comp-doc/object-frontend/object-frontend-service.js';
import { assetVersionAliasCheck, assetVersionIdResolve, assetVersionListOf } from '../src/lib/doc-asset-version.js';

// the versions of an item named by people (doc_page_impl_asset.md#version-aliases), and the versions of
// an asset as a mode of a frontend object reads and writes them (doc_page_impl_obj_frontend.md#versions-of-an-asset)

function fixtureCreate() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'doc-asset-version-'));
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

function configGet(dir) {
  const configFile = path.join(dir, 'config.yaml');
  const configDoc = loadConfigDoc(configFile);
  const assetFolderByAlias = new Map(docAssetConfigLoad(configFile).docPageList.map((docPage) => [docPage.alias, docPage.folderDefault]));
  return objectFrontendConfigOfDocPageListGet(configDoc.docEntry.docPageList, dir, assetFolderByAlias, configDoc.typeDeclared.typeList);
}

function middlewareCreate(dir) {
  return docAssetMiddlewareCreate({
    endpoint: '/__doc-asset',
    storeGet: () => storeOf(dir),
    rootAbsPathByPathGet: () => new Map([['~page:docs', path.join(dir, 'page')]]),
    usageScan: () => [],
    objectFrontendConfigGet: () => configGet(dir),
  });
}

const errorOf = (work) => {
  try {
    work();
  } catch (error) {
    return error;
  }
  return undefined;
};

// an item of three versions: v1, v2, the head v3
function itemOfThree(store) {
  const { item } = store.itemCreate({ lang: 'yaml', data: Buffer.from('n: 1\n'), note: 'one' });
  let meta = item;
  for (const n of [2, 3]) {
    const head = store.versionDataGet(meta.itemId);
    meta = store.itemUpdate({ itemId: meta.itemId, hashBase: head.hash, data: Buffer.from(`n: ${n}\n`), mode: 'newVersion', note: `v${n}` }).item;
  }
  return meta;
}

test('the resolver and the check of an alias are one module', () => {
  const versionList = [{ versionId: 'a1', alias: 'draft' }, { versionId: 'b2' }];
  assert.equal(assetVersionIdResolve(versionList, 'b2', 'head'), 'b2');
  assert.equal(assetVersionIdResolve(versionList, 'b2', ''), 'b2');
  assert.equal(assetVersionIdResolve(versionList, 'b2', 'a1'), 'a1');
  assert.equal(assetVersionIdResolve(versionList, 'b2', 'draft'), 'a1');
  assert.equal(assetVersionIdResolve(versionList, 'b2', 'nothing'), '');
  assert.deepEqual(assetVersionAliasCheck('  sent  ', versionList, 'b2'), { alias: 'sent', message: '' });
  assert.deepEqual(assetVersionAliasCheck('', versionList, 'b2'), { alias: '', message: '' });
  assert.deepEqual(assetVersionAliasCheck(null, versionList, 'b2'), { alias: '', message: '' });
  assert.match(assetVersionAliasCheck('draft', versionList, 'b2').message, /names the version a1 already/);
  assert.equal(assetVersionAliasCheck('draft', versionList, 'a1').message, '', 'its own alias again');
  assert.match(assetVersionAliasCheck('a1', versionList, 'b2').message, /the id of a version/);
  assert.match(assetVersionAliasCheck('head', versionList, 'b2').message, /names the head/);
  assert.match(assetVersionAliasCheck('x'.repeat(65), versionList, 'b2').message, /at most 64/);
  assert.match(assetVersionAliasCheck(3, versionList, 'b2').message, /is a text/);
  assert.deepEqual(assetVersionListOf({ versionIdHead: 'b2', versionList: [{ versionId: 'a1', alias: 'draft', time: 't', note: 'n', size: 3, isLocked: true }, { versionId: 'b2' }] }), [
    { versionId: 'a1', number: 1, alias: 'draft', time: 't', note: 'n', isLocked: true, isHead: false, size: 3 },
    { versionId: 'b2', number: 2, alias: '', time: '', note: '', isLocked: false, isHead: true, size: 0 },
  ]);
});

test('an alias names one version of its item, wherever a version is named', () => {
  const dir = fixtureCreate();
  const store = storeOf(dir);
  const meta = itemOfThree(store);
  const [v1, v2, v3] = meta.versionList.map((one) => one.versionId);
  let item = store.versionAliasSet(meta.itemId, v1, '  first draft ');
  assert.equal(item.versionList[0].alias, 'first draft');
  assert.deepEqual(item.eventList.at(-1), { eventType: 'versionAliasSet', time: item.eventList.at(-1).time, versionId: v1 });
  // only the version named carries the key in item.yaml
  const file = yamlParse(fs.readFileSync(path.join(dir, 'page', '.doc-page', 'asset', meta.dirName, 'item.yaml'), 'utf-8'));
  assert.deepEqual(file.versionList.map((one) => one.alias), ['first draft', undefined, undefined]);
  // named by its alias: its data, the head moved to it, its lock, the version deleted
  assert.equal(store.versionDataGet(meta.itemId, 'first draft').text, 'n: 1\n');
  item = store.versionAliasSet(meta.itemId, v2, 'sent');
  assert.equal(store.versionCheckout(meta.itemId, 'sent').versionIdHead, v2);
  assert.equal(store.versionDataGet(meta.itemId).text, 'n: 2\n');
  assert.equal(store.versionLockSet(meta.itemId, 'first draft', true).versionList[0].isLocked, true);
  // a locked version takes an alias (it names it, its bytes untouched); its rename is refused nowhere
  item = store.versionAliasSet(meta.itemId, 'first draft', 'kept');
  assert.equal(item.versionList[0].alias, 'kept');
  // unique in the item, never an id of it nor head
  assert.match(errorOf(() => store.versionAliasSet(meta.itemId, v3, 'kept')).message, /names the version/);
  assert.equal(errorOf(() => store.versionAliasSet(meta.itemId, v3, v1)).code, -1);
  assert.equal(errorOf(() => store.versionAliasSet(meta.itemId, v3, 'head')).code, -1);
  // a name no version has: not found
  assert.equal(errorOf(() => store.versionDataGet(meta.itemId, 'nothing')).code, -3);
  assert.equal(errorOf(() => store.versionCheckout(meta.itemId, 'nothing')).code, -3);
  // the head cannot be deleted by its alias either; another version can
  assert.equal(errorOf(() => store.versionDelete(meta.itemId, 'sent')).code, -1);
  store.versionCheckout(meta.itemId, v3);
  assert.deepEqual(store.versionDelete(meta.itemId, 'sent').versionList.map((one) => one.versionId), [v1, v3]);
  // removed: '' and null
  assert.equal(store.versionAliasSet(meta.itemId, v1, '').versionList[0].alias, undefined);
  store.versionAliasSet(meta.itemId, v1, 'again');
  assert.equal(store.versionAliasSet(meta.itemId, 'again', null).versionList[0].alias, undefined);
  // a locked item takes no alias
  store.itemLockSet(meta.itemId, true);
  assert.match(errorOf(() => store.versionAliasSet(meta.itemId, v3, 'x')).message, /locked/);
});

test('the route sets an alias, and a built page reads a version by it', async () => {
  const dir = fixtureCreate();
  const meta = itemOfThree(storeOf(dir));
  const middleware = middlewareCreate(dir);
  const server = http.createServer((req, res) => middleware(req, res, () => { res.statusCode = 404; res.end('{}'); }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const endpoint = `http://127.0.0.1:${server.address().port}/__doc-asset`;
  try {
    const answer = await (await fetch(`${endpoint}/version/alias/set`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ store: 'local', itemId: meta.itemId, versionId: meta.versionList[0].versionId, alias: 'first' }),
    })).json();
    assert.equal(answer.code, 0, answer.message);
    assert.equal(answer.data.item.versionList[0].alias, 'first');
    const taken = await (await fetch(`${endpoint}/version/alias/set`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ store: 'local', itemId: meta.itemId, versionId: meta.versionList[1].versionId, alias: 'first' }),
    })).json();
    assert.equal(taken.code, -1);
  } finally {
    server.close();
  }
  // a build: the snapshot keeps the alias, and a reference by it reads its version
  const assetStore = new DocAssetStore({ snapshot: storeOf(dir).snapshotBuild() });
  assetStore.init();
  await assetStore.startPromise;
  const ref = { store: 'local', itemId: meta.itemId, versionId: 'first' };
  await assetStore.refLoad(ref);
  const query = assetStore.refQuery(ref);
  assert.equal(query.status, 'done');
  assert.equal(query.versionId, meta.versionList[0].versionId);
  assert.equal(query.version.text, 'n: 1\n');
  assert.equal(assetStore.versionGet('local', meta.itemId, 'first'), undefined, 'kept under its id alone');
});

test('a mode reads and writes the versions of an asset through its object', async () => {
  const dir = fixtureCreate();
  const middleware = middlewareCreate(dir);
  const server = http.createServer((req, res) => middleware(req, res, () => { res.statusCode = 404; res.end('{}'); }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const endpoint = `http://127.0.0.1:${server.address().port}/__doc-asset`;
  const post = async (route, body) => (await fetch(`${endpoint}${route}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
  try {
    const created = await post('/object-frontend/create', { docPageAlias: 'page', typeId: 'frontend.object', name: 'Shelf' });
    assert.equal(created.code, 0, created.message);
    const id = created.data.id;
    const asset = await post('/object-frontend/asset/create', { id, kind: 'book', text: 'title: Dune\n' });
    assert.equal(asset.code, 0, asset.message);
    const assetStore = new DocAssetStore({ endpoint });
    assetStore.init();
    await assetStore.startPromise;
    const store = new DocObjectFrontendStore({ assetStore });
    await store.configLoad();
    const settle = async (read) => {
      for (let index = 0; index < 200; index += 1) {
        const dispose = autorun(() => read());
        dispose();
        const result = read();
        if (result?.status !== 'loading') return result;
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
      return read();
    };
    assert.equal((await settle(() => store.assetTextGet(id, 'book-1'))).text, 'title: Dune\n');
    assert.equal(store.assetVersionList(id, 'book-1').length, 1);
    // a new version: the head from then on, the one before kept
    const written = await store.assetWrite(id, 'book-1', 'title: Dune Messiah\n', { mode: 'newVersion', note: 'the second' });
    assert.equal(written.code, 0, written.message);
    let versionList = store.assetVersionList(id, 'book-1');
    assert.deepEqual(versionList.map((one) => [one.number, one.isHead]), [[1, false], [2, true]]);
    assert.equal(versionList[1].note, 'the second');
    assert.equal(written.data.versionId, versionList[1].versionId);
    // a note alone, as before: in place by the save mode of its item
    assert.equal((await store.assetWrite(id, 'book-1', 'title: Dune Messiah!\n', 'typed')).code, 0);
    assert.equal(store.assetVersionList(id, 'book-1').length, 2);
    // an alias, and a version read by it
    assert.equal((await store.assetVersionAliasSet(id, 'book-1', versionList[0].versionId, 'first')).code, 0);
    assert.equal(store.assetVersionList(id, 'book-1')[0].alias, 'first');
    const first = await settle(() => store.assetDataGet(id, 'book-1', { versionId: 'first' }));
    assert.equal(first.data.title, 'Dune');
    assert.equal(first.versionId, versionList[0].versionId);
    assert.equal(store.assetDataGet(id, 'book-1').data.title, 'Dune Messiah!', 'the head keeps its own parse');
    assert.equal(store.assetTextGet(id, 'book-1', { versionId: 'nothing' }).status, 'error');
    // the head locked: written in place, refused with the store's reason; as a new version, written
    assert.equal((await store.assetVersionLockSet(id, 'book-1', 'head', true)).code, 0);
    const refused = await store.assetWrite(id, 'book-1', 'title: X\n', { mode: 'inPlace' });
    assert.equal(refused.code, -1);
    assert.match(refused.message, /locked/);
    assert.equal((await store.assetWrite(id, 'book-1', 'title: Y\n', { mode: 'newVersion' })).code, 0);
    assert.equal(store.assetVersionList(id, 'book-1').length, 3);
    assert.match((await store.assetWrite(id, 'book-1', 'title: Z\n', { mode: 'sideways' })).message, /inPlace \| newVersion/);
    // checked out by its alias: what is read from then on
    assert.equal((await store.assetVersionCheckout(id, 'book-1', 'first')).code, 0);
    assert.equal((await settle(() => store.assetDataGet(id, 'book-1'))).data.title, 'Dune');
    versionList = store.assetVersionList(id, 'book-1');
    assert.equal(versionList.find((one) => one.isHead).alias, 'first');
    // a version that is not the head deleted
    assert.equal((await store.assetVersionDelete(id, 'book-1', versionList[2].versionId)).code, 0);
    assert.equal(store.assetVersionList(id, 'book-1').length, 2);
    // the facade a mode is given (config.objectFrontend) carries them
    const service = objectFrontendServiceBuild({ objectFrontendStore: store, ref: `frontend:${id}`, modeList: [], param: {} });
    assert.equal(service.assetVersionList('book-1').length, 2);
    assert.equal((await service.assetVersionAliasSet('book-1', 'head', 'now')).code, 0);
    assert.equal(service.assetTextGet('book-1', { versionId: 'now' }).status, 'done');
    const facadeWrite = await service.assetWrite('book-1', { title: 'Children of Dune' }, { mode: 'newVersion', note: 'by data' });
    assert.equal(facadeWrite.code, 0, facadeWrite.message);
    assert.equal(service.assetVersionList('book-1').at(-1).versionId, facadeWrite.data.versionId);
  } finally {
    server.close();
  }
});
