import assert from 'node:assert/strict';
import { test } from 'node:test';
import { switchDocWordsApply, switchWordsChangedOf, switchWordsFill, switchWordsFromOfText, switchWordsFromRead, switchWordsRead, switchWordsText, switchWordsUnfill } from './SwitchWords.js';
import { switchDocNormalize } from './SwitchData.js';

const docOf = (textA, textB) => ({
	version: 1,
	wordsFrom: { asset: { store: 'local', itemId: 'w1' } },
	sceneList: [{ path: '/a', diagram: { nodes: [
		{ id: 't1', renderer: { type: 'text' }, position: { x: 0, y: 0 }, data: { text: textA, textKey: 'a.title' }, handles: [] },
		{ id: 't2', renderer: { type: 'text' }, position: { x: 0, y: 40 }, data: { text: textB }, handles: [] },
	] } }],
});

test('words kept apart: read, shown by the nodes naming them, the document untouched', () => {
	assert.deepEqual(switchWordsFromRead({ asset: { store: 'local', name: 'words' } }), { asset: { store: 'local', name: 'words', itemId: '', versionId: 'head' } });
	assert.throws(() => switchWordsFromRead({ asset: { store: 'local' } }), /by name or by itemId/);
	assert.equal(switchWordsFromOfText('version: 1\nsceneList: []\n'), null);
	assert.equal(switchWordsFromOfText(': not yaml ['), null);
	assert.equal(switchDocNormalize(docOf('x', 'y')).wordsFrom.asset.itemId, 'w1');
	const words = switchWordsRead('words:\n  a.title: STEP 1：初期処理\n  b: other\n');
	assert.deepEqual(words, { 'a.title': 'STEP 1：初期処理', b: 'other' });
	assert.throws(() => switchWordsRead('words:\n  "a b": x\n'), /other letters/);
	assert.throws(() => switchWordsRead('words:\n  a: 3\n'), /are a text/);
	const doc = docOf('old', 'free');
	const shown = switchDocWordsApply(doc, words);
	assert.equal(shown.sceneList[0].diagram.nodes[0].data.text, 'STEP 1：初期処理');
	assert.equal(shown.sceneList[0].diagram.nodes[1].data.text, 'free');
	assert.equal(doc.sceneList[0].diagram.nodes[0].data.text, 'old');
});

test('words typed on a node naming a key go to the item, in its order, new keys after', () => {
	const before = docOf('STEP 1', 'free');
	const after = docOf('STEP 1：初期処理', 'free, changed');
	assert.deepEqual(switchWordsChangedOf(before, after), { 'a.title': 'STEP 1：初期処理' });
	assert.deepEqual(switchWordsChangedOf(before, before), {});
	assert.equal(switchWordsText({ c: 'C', 'a.title': 'A' }, { 'a.title': 'old', b: 'B' }), 'words:\n  a.title: A\n  c: C\n');
});

test('a word made of data: its values filled in where it is shown, written back as {name} when typed', () => {
	assert.equal(switchWordsFill('移行元の「{source}」と移行先の「{target}」', { source: '物件名', target: '物件名' }), '移行元の「物件名」と移行先の「物件名」');
	assert.equal(switchWordsFill('{unknown} stays', {}), '{unknown} stays');
	assert.equal(switchWordsUnfill('移行元の「物件名」を、移行先の「物件名称」と比べる', { source: '物件名', target: '物件名称' }), '移行元の「{source}」を、移行先の「{target}」と比べる');
	const node = (text, title) => ({ id: 'n', renderer: { type: 'scene-link' }, position: { x: 0, y: 0 }, data: { text, textKey: 'k', textValues: { n: '3' }, title, titleKey: 't', titleValues: { sheet: '02' } }, handles: [] });
	const doc = (text, title) => ({ version: 1, sceneList: [{ path: '/a', diagram: { nodes: [node(text, title)] } }] });
	const shown = switchDocWordsApply(doc('x', 'y'), { k: '接続{n}', t: '※ シート{sheet}' });
	assert.deepEqual([shown.sceneList[0].diagram.nodes[0].data.text, shown.sceneList[0].diagram.nodes[0].data.title], ['接続3', '※ シート02']);
	assert.deepEqual(switchWordsChangedOf(doc('接続3', '※ シート02'), doc('DB接続 3', '※ シート02 を参照')), { k: 'DB接続 {n}', t: '※ シート{sheet} を参照' });
});

test('two names of one value keep their places, found in the order the word held them', () => {
	const template = '移行元の「{source}」と移行先の「{target}」が同じなら一致';
	assert.equal(switchWordsUnfill('移行元の「状態」と移行先の「状態」が同じなら一致（例）', { source: '状態', target: '状態' }, template), '移行元の「{source}」と移行先の「{target}」が同じなら一致（例）');
	assert.equal(switchWordsUnfill('「状態」だけ', { source: '状態', target: '状態' }, template), '「{source}」だけ');
	const doc = (text) => ({ version: 1, sceneList: [{ path: '/a', diagram: { nodes: [{ id: 'n', renderer: { type: 'text' }, position: { x: 0, y: 0 }, data: { text, textKey: 'k', textValues: { source: '状態', target: '状態' } }, handles: [] }] } }] });
	assert.deepEqual(switchWordsChangedOf(doc('「状態」と「状態」'), doc('「状態」と「状態」！'), { k: '「{source}」と「{target}」' }), { k: '「{source}」と「{target}」！' });
});

test('a part of a node\'s data bound to a word: the cell of a sheet', () => {
	const sheet = (text) => ({ version: 1, sceneList: [{ path: '/a', diagram: { nodes: [{ id: 's', renderer: { type: 'card-sheet' }, position: { x: 0, y: 0 }, handles: [],
		data: { rowList: [{ kind: 'body', cellList: [{ text, textKey: 'sheet.r0c0', textValues: { value: '物件名 A' } }, '固定'] }] } }] } }] });
	const shown = switchDocWordsApply(sheet('物件名 A'), { 'sheet.r0c0': '{value}（例）' });
	assert.equal(shown.sceneList[0].diagram.nodes[0].data.rowList[0].cellList[0].text, '物件名 A（例）');
	assert.equal(shown.sceneList[0].diagram.nodes[0].data.rowList[0].cellList[1], '固定');
	assert.deepEqual(switchWordsChangedOf(sheet('物件名 A'), sheet('物件名 A です')), { 'sheet.r0c0': '{value} です' });
});
