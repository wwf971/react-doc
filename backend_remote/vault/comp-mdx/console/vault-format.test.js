import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	DOC_PAGE_STATE_LIST,
	aliasBuild,
	aliasNext,
	aliasProblemGet,
	contentTypeText,
	hashShort,
	isImageType,
	mountedByText,
	pathDir,
	pathJoin,
	pathName,
	pathProblemGet,
	rootPlaceBuild,
	rootStateBeforeGet,
	rootStateGet,
	templateHeadGet,
	templateHoldText,
	templateOwnerText,
	templatePlaceBuild,
	templateUsageText,
	templateUseReasonGet,
	vaultPlaceBuild,
	vaultPlaceRead,
} from './vault-format.js';
// what the console says of versions and of push keys
import {
	ACTION_LABEL_BY_KIND, docPageVersionText, keyGrantTextGet, pushKeyChoiceListBuild, pushLineListBuild, versionFreezeReasonGet, versionOriginText,
	versionOriginTitle, versionRemoveReasonGet, versionShortText,
} from './vault-format.js';

test('a place is read from its path and written back', () => {
	assert.deepEqual(vaultPlaceRead('/'), { top: '', vaultId: '', section: '', id: '', rest: [] });
	assert.deepEqual(vaultPlaceRead('/action'), { top: 'action', vaultId: '', section: '', id: '', rest: [] });
	assert.deepEqual(vaultPlaceRead('/vault/v1'), { top: 'vault', vaultId: 'v1', section: '', id: '', rest: [] });
	assert.deepEqual(vaultPlaceRead('/vault/v1/doc-page/p1/guide/part'), { top: 'vault', vaultId: 'v1', section: 'doc-page', id: 'p1', rest: ['guide', 'part'] });
	assert.equal(vaultPlaceBuild(), '/');
	assert.equal(vaultPlaceBuild('v1'), '/vault/v1');
	assert.equal(vaultPlaceBuild('v1', 'snapshot'), '/vault/v1/snapshot');
	assert.equal(vaultPlaceBuild('v1', 'doc-page', 'p1', ['guide', 'part']), '/vault/v1/doc-page/p1/guide/part');
	assert.equal(rootPlaceBuild('v1', 'workspace', 'w1'), '/vault/v1/workspace/w1');
	assert.equal(rootPlaceBuild('v1', 'docPage', 'p1', ['.doc-page']), '/vault/v1/doc-page/p1/.doc-page');
});

test('a path is made of the folder shown and what was typed there', () => {
	assert.equal(pathJoin('guide', 'a.md'), 'guide/a.md');
	assert.equal(pathJoin('', 'a.md'), 'a.md');
	assert.equal(pathJoin('guide', ' new / a.md '), 'guide/new/a.md');
	assert.equal(pathJoin('guide', '/top.md'), 'top.md');
	assert.equal(pathName('guide/part/a.md'), 'a.md');
	assert.equal(pathDir('guide/part/a.md'), 'guide/part');
	assert.equal(pathDir('a.md'), '');
});

test('what the service refuses of a path is said before it is asked', () => {
	assert.equal(pathProblemGet('guide/a.md'), '');
	assert.equal(pathProblemGet('guide/名前.md'), '');
	assert.match(pathProblemGet(''), /not empty/);
	assert.match(pathProblemGet('guide/../a.md'), /inside its root/);
	assert.match(pathProblemGet('a\\b.md'), /control character/);
	assert.match(pathProblemGet('x'.repeat(1001)), /1000 bytes/);
});

test('an alias is one word, made of a name, free among the mounts', () => {
	assert.equal(aliasBuild('Sample page'), 'sample-page');
	assert.equal(aliasBuild('営業 Report 2'), 'report-2');
	assert.equal(aliasBuild('データベース'), 'page');
	assert.equal(aliasNext('guide', []), 'guide');
	assert.equal(aliasNext('guide', ['guide', 'guide-2']), 'guide-3');
	assert.equal(aliasProblemGet('guide.v2'), '');
	assert.match(aliasProblemGet('two words'), /one word/);
	assert.match(aliasProblemGet('guide', ['guide']), /Another mount/);
});

test('a doc page says where it is filed; a workspace has no state and counts as active', () => {
	assert.deepEqual(DOC_PAGE_STATE_LIST.map((state) => state.id), ['active', 'archived', 'trashed']);
	assert.equal(rootStateGet({ kind: 'docPage', state: 'archived' }), 'archived');
	assert.equal(rootStateGet({ kind: 'workspace' }), 'active');
	assert.equal(rootStateGet({ kind: 'docPage', state: 'elsewhere' }), 'active');
	assert.equal(rootStateGet(undefined), 'active');
	assert.equal(DOC_PAGE_STATE_LIST[0].lock, '');
	assert.match(DOC_PAGE_STATE_LIST[1].lock, /unarchive it first/);
	assert.match(DOC_PAGE_STATE_LIST[2].lock, /restore it first/);
});

test('a doc page of the trash is restored to where it was filed before', () => {
	const entry = (state) => ({ state, time: '20261129_10000000+09', actor: { userId: 'u1', clientInstanceId: '' } });
	assert.equal(rootStateBeforeGet({ state: 'trashed', stateHistory: [entry('active'), entry('archived'), entry('trashed')] }), 'archived');
	assert.equal(rootStateBeforeGet({ state: 'trashed', stateHistory: [entry('active'), entry('trashed')] }), 'active');
	assert.equal(rootStateBeforeGet({ state: 'trashed', stateHistory: [entry('trashed')] }), 'active');
	assert.equal(rootStateBeforeGet({ state: 'trashed' }), 'active');
});

test('the workspaces that mount a doc page are said by name', () => {
	assert.equal(mountedByText([]), '');
	assert.equal(mountedByText(['Site']), '1 workspace mounts it: Site');
	assert.equal(mountedByText(['Site', 'Docs']), '2 workspaces mount it: Site, Docs');
});

test('a hash is said by its first characters; a type without its charset; a picture is told', () => {
	assert.equal(hashShort('2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824'), '2cf24dba5f');
	assert.equal(contentTypeText('text/markdown; charset=utf-8'), 'text/markdown');
	assert.equal(isImageType('image/png'), true);
	assert.equal(isImageType('image/svg+xml'), true);
	assert.equal(isImageType('application/zip'), false);
});

test('the places of the templates are read and built', () => {
	assert.deepEqual(vaultPlaceRead('/template'), { top: 'template', vaultId: '', section: '', id: '', rest: [] });
	assert.equal(vaultPlaceRead('/template/w7k2').id, 'w7k2');
	assert.equal(templatePlaceBuild(), '/template');
	assert.equal(templatePlaceBuild('w7k2'), '/template/w7k2');
});

test('why no instance of a template is made now is said in words', () => {
	const template = {
		kind: 'workspace', version: 2, isOwn: false, owner: { userId: 'u1', userName: 'ada' },
		versionList: [{ version: 2, rootList: [{ kind: 'workspace' }, { kind: 'docPage' }, { kind: 'docPage' }] }],
		usage: { isAllowed: true, instanceCount: 0, instanceCountMax: 1 },
	};
	assert.equal(templateUseReasonGet(template), '');
	assert.equal(templateHoldText(template), 'a workspace with 2 doc pages');
	assert.equal(templateUsageText(template), '0 of 1');
	assert.equal(templateOwnerText(template), 'ada');
	assert.equal(templateOwnerText({ ...template, isOwn: true }), 'you');
	assert.match(templateUseReasonGet({ ...template, usage: { isAllowed: true, instanceCount: 1, instanceCountMax: 1 } }), /holds 1 of the 1 instance it may hold/);
	assert.match(templateUseReasonGet({ ...template, usage: { isAllowed: true, instanceCount: 0, instanceCountMax: 0 } }), /may hold no instance/);
	assert.match(templateUseReasonGet({ ...template, version: 0, versionList: [], actionIdActive: 'a1' }), /being frozen/);
	assert.match(templateUseReasonGet({ ...template, version: 0, versionList: [], actionIdActive: '' }), /no version yet/);
	assert.match(templateUseReasonGet({ ...template, usage: { isAllowed: false } }), /not offered/);
	assert.equal(templateHoldText({ kind: 'docPage', version: 1, versionList: [] }), 'a doc page');
	assert.equal(templateHeadGet(template).version, 2);
});

test('a doc page says the version it holds, long and short, and whether one is frozen now', () => {
	assert.equal(docPageVersionText({ last: 2, at: 2, isChanged: false }), 'version 2');
	assert.equal(docPageVersionText({ last: 2, at: 0, isChanged: true }), 'version 2, changed since');
	assert.equal(docPageVersionText({ last: 2, at: 1, isChanged: false }), 'version 1 (the latest is 2)');
	assert.equal(docPageVersionText({ last: 0, at: 0, isChanged: true }), 'no version yet');
	assert.equal(docPageVersionText(undefined), 'no version yet');
	assert.deepEqual([versionShortText({ last: 2, at: 2 }), versionShortText({ last: 2, at: 0, isChanged: true }), versionShortText({ last: 0 })], ['v2', 'v2+', '']);
	assert.equal(versionFreezeReasonGet({ state: 'active', version: { last: 2, at: 2, isChanged: false } }), 'It holds version 2 as it is: there is nothing new to freeze');
	assert.equal(versionFreezeReasonGet({ state: 'active', version: { last: 2, at: 0, isChanged: true } }), '');
	assert.equal(versionFreezeReasonGet({ state: 'active', version: { last: 0, at: 0, isChanged: true } }), '', 'a doc page with no version yet freezes its first');
	assert.match(versionFreezeReasonGet({ state: 'trashed', version: { last: 0 } }), /trash/);
});

test('a version says where it came from, and the latest is not removed', () => {
	assert.equal(versionOriginText({ origin: { kind: 'console' } }), 'console');
	const pushed = { origin: { kind: 'cli', tool: { name: 'react-doc', version: '0.1.0' }, git: { commit: '7ddbff8745aa', branch: 'main', isDirty: true } } };
	assert.equal(versionOriginText(pushed), 'cli · 7ddbff8 +changes');
	assert.equal(versionOriginTitle(pushed), 'pushed by the command line, with a key, by react-doc 0.1.0, of the commit 7ddbff8745aa on main, with files not committed');
	assert.match(versionRemoveReasonGet({ isLatest: true }), /latest/);
	assert.equal(versionRemoveReasonGet({ isLatest: false }), '');
	assert.equal(ACTION_LABEL_BY_KIND.versionFreeze, 'Freeze a version');
});

test('a push key says what it opens in words of the vault, and what a desk runs with it', () => {
	const nameGet = (kind, id) => ({ 'vault:v1': 'Main vault', 'docPage:p1': 'Guide' })[`${kind}:${id}`] ?? '';
	assert.equal(keyGrantTextGet({ permission: 'version.push', vaultId: 'v1', docPageId: 'p1' }, nameGet), 'push versions of Guide');
	assert.equal(keyGrantTextGet({ permission: 'version.push', vaultId: 'v1' }, nameGet), 'push versions of every doc page of Main vault');
	assert.equal(keyGrantTextGet({ permission: 'version.push', vaultId: 'v1', docPageId: 'p9' }, nameGet), 'push versions of a doc page gone since');
	const choiceList = pushKeyChoiceListBuild({ name: 'Main vault' }, { vaultId: 'v1', rootId: 'p1', name: 'Guide' });
	assert.deepEqual(choiceList.map((one) => one.grantList), [[{ permission: 'version.push', vaultId: 'v1', docPageId: 'p1' }], [{ permission: 'version.push', vaultId: 'v1' }]]);
	assert.deepEqual(pushLineListBuild({ url: 'https://vault.example.com', vaultId: 'v1', docPageId: 'p1' }), [
		'react-doc remote set . --url https://vault.example.com --vault v1 --doc-page p1',
		'react-doc remote key .',
		'react-doc remote push . --note "what this version is"',
	]);
	assert.deepEqual(vaultPlaceRead('/key'), { top: 'key', vaultId: '', section: '', id: '', rest: [] });
});
