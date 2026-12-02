// The places of the console (migdoc-console-model.js). Run (README.md#tests):
//   node --import /path/to/cv/test/react-doc-resolve.js --test .doc-page/comp-mdx/diagrams/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	migDocArrangeFolderAdd, migDocArrangeFolderRemove, migDocArrangeFolderRename, migDocArrangeItemPlace, migDocArrangeMove, migDocArrangeRootMove, migDocConsoleBuild, migDocConsoleFind,
	migDocFigureNameOf, migDocMoveProblemGet,
} from './migdoc-console-model.js';

const partitionList = [{ id: 'main', label: 'Main' }, { id: 'playground', label: 'Playground', isGitIgnored: true }];
const itemList = [
	{ key: 'a', kind: 'animation', name: 'Check run', pathList: ['/main/diagram/check-run'], partition: 'main' },
	{ key: 'b', kind: 'canvas', name: '', pathList: ['/main/diagram/tables'], partition: 'main' },
	{ key: 'o', kind: 'scenes', name: '', pathList: ['/main/overview'], partition: 'main' },
	{ key: 't', kind: 'tutorial', name: 'Tutorial', pathList: ['/main/tutorial'], partition: 'main' },
	{ key: 'r', kind: 'arrange', name: '', pathList: ['/main/arrange/console'], partition: 'main' },
	{ key: 'p', kind: 'canvas', name: 'Try', pathList: ['/playground/diagram/try'], partition: 'playground' },
];

test('a partition holds its figures, the overview and the tutorial first, the arrange never', () => {
	const console_ = migDocConsoleBuild({ partitionList, itemList });
	assert.deepEqual(console_.partitionList.map((place) => place.path), ['/main', '/playground']);
	assert.deepEqual(console_.childListGet('/main').map((place) => place.path), ['/main/overview', '/main/tutorial', '/main/diagram/check-run', '/main/diagram/tables']);
	assert.equal(console_.placeGet('/main/diagram/tables').label, 'tables');
	assert.equal(console_.placeGet('/main/overview').label, 'Overview');
	assert.equal(console_.countGet('/'), 5);
	assert.equal(console_.countGet('/playground'), 1);
});

test('folders file figures, nested, in the order of their ranks (the unranked after, folders first); a folder in itself lies at the top', () => {
	const arrange = {
		folderList: [{ id: 'f2', name: 'Inner', parent: 'f1', rank: 'k' }, { id: 'f1', name: 'Check', rank: 'a' }, { id: 'loop', name: 'Loop', parent: 'loop' }],
		placeByKey: { a: { folder: 'f2', rank: 'h' }, b: { folder: 'f1', rank: 'b' } },
	};
	const console_ = migDocConsoleBuild({ partitionList, itemList, arrangeByPartition: { main: arrange } });
	assert.deepEqual(console_.childListGet('/main').map((place) => place.label), ['Check', 'Loop', 'Overview', 'Tutorial']);
	assert.deepEqual(console_.childListGet('/main/folder:f1').map((place) => place.label), ['tables', 'Inner']);
	assert.deepEqual(console_.ancestorListGet('/main/diagram/check-run').map((place) => place.path), ['/', '/main', '/main/folder:f1', '/main/folder:f2', '/main/diagram/check-run']);
	assert.equal(console_.countGet('/main/folder:f1'), 2);
	assert.deepEqual(migDocConsoleFind(console_, 'check inner').map((place) => place.path), ['/main/diagram/check-run']);
});

test('moving: within a partition only, never a folder into itself; ranks follow the order shown', () => {
	const arrange = { folderList: [{ id: 'f1', name: 'Check' }], placeByKey: {} };
	const console_ = migDocConsoleBuild({ partitionList, itemList, arrangeByPartition: { main: arrange } });
	assert.match(migDocMoveProblemGet(console_, ['/playground/diagram/try'], '/main/folder:f1'), /within their partition/);
	assert.match(migDocMoveProblemGet(console_, ['/main/folder:f1'], '/main/folder:f1'), /into itself/);
	const moved = migDocArrangeMove(console_, arrange, ['/main/diagram/tables'], { parentPath: '/main/folder:f1' });
	assert.equal(moved.arrange.placeByKey.b.folder, 'f1');
	const after = migDocConsoleBuild({ partitionList, itemList, arrangeByPartition: { main: moved.arrange } });
	assert.deepEqual(after.childListGet('/main/folder:f1').map((place) => place.path), ['/main/diagram/tables']);
	// to the top, before the overview
	const first = migDocArrangeMove(after, moved.arrange, ['/main/diagram/check-run'], { parentPath: '/main', index: 0 });
	const top = migDocConsoleBuild({ partitionList, itemList, arrangeByPartition: { main: first.arrange } });
	assert.equal(top.childListGet('/main')[0].path, '/main/diagram/check-run');
});

test('a folder made, named, taken away: what it held goes up', () => {
	const console_ = migDocConsoleBuild({ partitionList, itemList });
	const added = migDocArrangeFolderAdd(console_, { folderList: [], placeByKey: {} }, '/main', 'n1');
	assert.equal(added.path, '/main/folder:n1');
	const filed = migDocArrangeItemPlace(migDocConsoleBuild({ partitionList, itemList, arrangeByPartition: { main: added.arrange } }), added.arrange, 'a', '/main/folder:n1');
	const named = migDocArrangeFolderRename(filed, 'n1', '  Runs ');
	assert.equal(named.folderList[0].name, 'Runs');
	const removed = migDocArrangeFolderRemove(named, 'n1');
	assert.equal(removed.folderList.length, 0);
	assert.equal(removed.placeByKey.a.folder, undefined);
});

test('the name of a figure path: ascii words, numbered when taken', () => {
	assert.equal(migDocFigureNameOf('Check run: a plan'), 'check-run-a-plan');
	assert.equal(migDocFigureNameOf('移行検証', new Set(['figure'])), 'figure-2');
	assert.equal(migDocFigureNameOf('New canvas', new Set(['new-canvas', 'new-canvas-2'])), 'new-canvas-3');
});

test('nothing is ranked before someone drags; a move ranks only what has to be (lexorank)', () => {
	const arrange = { folderList: [], placeByKey: {} };
	const console_ = migDocConsoleBuild({ partitionList, itemList });
	assert.deepEqual(console_.childListGet('/main').map((place) => place.rank), ['', '', '', '']);
	// the last to the top: that one rank alone
	const top = migDocArrangeMove(console_, arrange, ['/main/diagram/tables'], { parentPath: '/main', index: 0 });
	assert.deepEqual(Object.keys(top.arrange.placeByKey), ['b']);
	assert.equal(top.arrange.placeByKey.b.folder, undefined);
	// the first moved below the third: the two it passes are ranked for the first time, the rest not
	const down = migDocArrangeMove(console_, arrange, ['/main/overview'], { parentPath: '/main', index: 2 });
	assert.deepEqual(Object.keys(down.arrange.placeByKey).sort(), ['a', 'o', 't']);
	const after = migDocConsoleBuild({ partitionList, itemList, arrangeByPartition: { main: down.arrange } });
	assert.deepEqual(after.childListGet('/main').map((place) => place.path), ['/main/tutorial', '/main/diagram/check-run', '/main/overview', '/main/diagram/tables']);
	// among the ranked: the moved alone is written
	const again = migDocArrangeMove(after, down.arrange, ['/main/overview'], { parentPath: '/main', index: 0 });
	const changedList = Object.keys(again.arrange.placeByKey).filter((key) => again.arrange.placeByKey[key].rank !== down.arrange.placeByKey[key]?.rank);
	assert.deepEqual(changedList, ['o']);
});

test('every figure has an order of its own across partitions, written into the arrange of each', () => {
	const console_ = migDocConsoleBuild({ partitionList, itemList });
	const shown = console_.itemList.map((place) => place.path);
	assert.deepEqual(shown, ['/main/diagram/check-run', '/main/diagram/tables', '/main/overview', '/main/tutorial', '/playground/diagram/try']);
	// the figure of the playground to the top: its partition's arrange alone
	const byPartition = migDocArrangeRootMove(console_, {}, { pathList: shown, movedPathList: ['/playground/diagram/try'], index: 0 });
	assert.deepEqual(Object.keys(byPartition), ['playground']);
	assert.ok(byPartition.playground.placeByKey.p.rankRoot);
	// a figure of main below the second: main's arrange, its place in its partition kept
	const arrangeMain = { folderList: [{ id: 'f1', name: 'Check' }], placeByKey: { a: { folder: 'f1', rank: 'k' } } };
	const filed = migDocConsoleBuild({ partitionList, itemList, arrangeByPartition: { main: arrangeMain } });
	const moved = migDocArrangeRootMove(filed, { main: arrangeMain }, { pathList: shown, movedPathList: ['/main/diagram/check-run'], index: 1 });
	assert.deepEqual(moved.main.placeByKey.a, { folder: 'f1', rank: 'k', rankRoot: moved.main.placeByKey.a.rankRoot });
	assert.ok(moved.main.placeByKey.b.rankRoot < moved.main.placeByKey.a.rankRoot);
	const after = migDocConsoleBuild({ partitionList, itemList, arrangeByPartition: { main: moved.main } });
	assert.equal(after.placeGet('/main/diagram/check-run').rankRoot, moved.main.placeByKey.a.rankRoot);
	assert.equal(after.placeGet('/main/diagram/check-run').parentPath, '/main/folder:f1');
});

test('a folder made or a figure filed goes to the end, ranking what lies before it', () => {
	const console_ = migDocConsoleBuild({ partitionList, itemList });
	const added = migDocArrangeFolderAdd(console_, { folderList: [], placeByKey: {} }, '/main', 'n1');
	const withFolder = migDocConsoleBuild({ partitionList, itemList, arrangeByPartition: { main: added.arrange } });
	assert.equal(withFolder.childListGet('/main').at(-1).path, '/main/folder:n1');
	const placed = migDocArrangeItemPlace(withFolder, added.arrange, 'p2', '/main');
	assert.ok(placed.placeByKey.p2.rank > added.arrange.folderList[0].rank);
});

test('a chapter is written with its partition, and a chapter alone is read as one of the default partition', async () => {
	const { migDocTutorialPlaceRead, migDocTutorialPlaceResolve, migDocTutorialPlaceWrite } = await import('./migdoc-tutorial.js');
	const partitionIdList = ['main', 'playground'];
	// the tool opens the portal with a language alone; a chapter clicked keeps the partition shown
	const opened = migDocTutorialPlaceResolve(migDocTutorialPlaceRead('?lang=ja'), partitionIdList, 'main');
	assert.deepEqual(opened, { partition: 'main', chapter: '' });
	const at = migDocTutorialPlaceWrite({ partition: opened.partition, chapter: 'migration-check-run', lang: 'ja' });
	assert.equal(at, '/main/migration-check-run?lang=ja');
	assert.deepEqual(migDocTutorialPlaceResolve(migDocTutorialPlaceRead(at), partitionIdList, 'main'), { partition: 'main', chapter: 'migration-check-run' });
	// an address with a chapter alone: a chapter of the default partition, never a partition
	assert.deepEqual(migDocTutorialPlaceResolve(migDocTutorialPlaceRead('/migration-check-run'), partitionIdList, 'main'), { partition: 'main', chapter: 'migration-check-run' });
	assert.deepEqual(migDocTutorialPlaceResolve(migDocTutorialPlaceRead('/playground'), partitionIdList, 'main'), { partition: 'playground', chapter: '' });
	// the partitions not known yet: the place as written
	assert.deepEqual(migDocTutorialPlaceResolve(migDocTutorialPlaceRead('/playground/x'), [], 'main'), { partition: 'playground', chapter: 'x' });
});
