import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cellTokenDefine } from '../../../../main/comp-doc/cell/cell-define.js';
import { cellLinkMatchList, cellTextParse } from '../../../../main/frontend/src/lib/doc-cell.js';
import { CHAT_TOKEN_NAME, assetShownListGet, handBuild, handIsEmpty, tokenBodyBuild } from './chat-box-part.js';

// the kinds of a box as the page reads them: its own, taking every brace token, and a link of the page
const thingToken = cellTokenDefine({ name: CHAT_TOKEN_NAME, brace: { sigil: '' }, read: (body) => (body === '' ? undefined : {}) });
const linkToken = cellTokenDefine({ name: 'link', match: cellLinkMatchList, textGet: (token) => token.data.label });
const parse = (text) => cellTextParse(text, [thingToken, linkToken]);

const PIXEL = 'data:image/png;base64,iVBORw0KGgo=';
const referenceByBody = new Map([
	['Getting started', { type: 'reference', kind: 'doc', id: 'doc-1', label: 'Getting started', detail: 'guide/start.md' }],
	['Getting started 2', { type: 'reference', kind: 'person', id: 'p-7', label: 'Getting started' }],
]);
// the assets of the box: those in the text have the body of their token
const ASSET_IN_TEXT = [
	{ id: 'a1', kind: 'image', name: 'image.png', mime: 'image/png', size: 8, url: PIXEL, width: 4, height: 2, state: 'ready', body: 'image.png' },
	{ id: 'a2', kind: 'text', name: 'notes.md', mime: '', size: 5, text: 'alpha', state: 'ready', body: 'notes.md' },
	{ id: 'a3', kind: 'image', name: 'slow.png', mime: 'image/png', size: 8, state: 'reading', body: 'slow.png' },
];
const hand = (text, assetList = ASSET_IN_TEXT) => handBuild({
	partList: parse(text),
	thingGet: (body) => referenceByBody.get(body) ?? (assetList.find((asset) => asset.body === body) ? { type: 'asset', asset: assetList.find((asset) => asset.body === body) } : undefined),
	tokenTextGet: (part) => part.kind.textGet?.(part),
	assetList,
});

test('the body of a token: the name of its thing, writable between braces, one per thing', () => {
	assert.equal(tokenBodyBuild('Getting started'), 'Getting started');
	assert.equal(tokenBodyBuild('  a {b} | c\n d  '), 'a b c d');
	assert.equal(tokenBodyBuild('@home'), 'home');
	assert.equal(tokenBodyBuild(''), 'item');
	assert.equal(tokenBodyBuild('{}'), 'item');
	assert.equal(tokenBodyBuild('x'.repeat(80)).length, 48);
	const taken = new Set(['image.png', 'image.png 2']);
	assert.equal(tokenBodyBuild('image.png', (body) => taken.has(body)), 'image.png 3');
	// what it builds reads back as one token of that body
	const body = tokenBodyBuild('a {b} | c');
	const partList = parse(`see {{${body}}} now`);
	assert.deepEqual(partList.map((part) => part.type), ['text', 'token', 'text']);
	assert.equal(partList[1].body, body);
});

test('words alone are one text part', () => {
	assert.deepEqual(hand('  hello there \n'), { text: 'hello there', partList: [{ type: 'text', text: 'hello there' }], attachList: [], assetList: [], refList: [], textPartList: [{ type: 'text', text: 'hello there' }] });
	assert.equal(handIsEmpty(hand('   \n ')), true);
	assert.equal(handIsEmpty(hand('x')), false);
});

test('a thing referred to stands among the words as its name, and is listed once', () => {
	const result = hand('compare {{Getting started}} with {{Getting started 2}}, then {{Getting started}} again');
	assert.equal(result.text, 'compare Getting started with Getting started, then Getting started again');
	assert.deepEqual(result.partList, [{ type: 'text', text: result.text }]);
	assert.deepEqual(result.refList, [
		{ kind: 'doc', id: 'doc-1', label: 'Getting started' },
		{ kind: 'person', id: 'p-7', label: 'Getting started' },
	]);
	// drawn again with a label where each stood
	assert.deepEqual(result.textPartList.map((part) => part.type), ['text', 'ref', 'text', 'ref', 'text', 'ref', 'text']);
	assert.deepEqual(result.textPartList[1], { type: 'ref', kind: 'doc', id: 'doc-1', label: 'Getting started' });
});

test('a picture of the line is a part of its own, where it was typed', () => {
	const result = hand('look at {{image.png}} and say');
	assert.equal(result.text, 'look at image.png and say');
	assert.deepEqual(result.partList, [
		{ type: 'text', text: 'look at ' },
		{ type: 'image_url', image_url: { url: PIXEL }, id: 'a1', name: 'image.png' },
		{ type: 'text', text: ' and say' },
	]);
	// drawn again as a label where it stood; listed among the assets of the message, in the text
	assert.deepEqual(result.textPartList, [{ type: 'text', text: 'look at ' }, { type: 'asset', id: 'a1', name: 'image.png' }, { type: 'text', text: ' and say' }]);
	assert.deepEqual(result.assetList, [{ id: 'a1', kind: 'image', name: 'image.png', mime: 'image/png', size: 8, url: PIXEL, width: 4, height: 2, place: 'line' }]);
	// what the model reads with the message is none of it
	assert.deepEqual(result.attachList, []);
	// a picture alone: no words around it
	assert.deepEqual(hand(' {{image.png}} ').partList, [{ type: 'image_url', image_url: { url: PIXEL }, id: 'a1', name: 'image.png' }]);
	assert.equal(handIsEmpty(hand('{{image.png}}')), false);
	// twice in the line, twice a part
	assert.equal(hand('{{image.png}}{{image.png}}').partList.length, 2);
});

test('a text file of the line is its content under its name, among the words', () => {
	const result = hand('sum up {{notes.md}} please');
	assert.equal(result.text, 'sum up notes.md please');
	assert.deepEqual(result.partList, [{ type: 'text', text: 'sum up \n[notes.md]\nalpha\n please' }]);
});

test('a token naming nothing, and an asset not read yet, stay the words they are written as', () => {
	assert.deepEqual(hand('a {{nobody}} b').partList, [{ type: 'text', text: 'a {{nobody}} b' }]);
	assert.deepEqual(hand('a {{slow.png}} b').partList, [{ type: 'text', text: 'a {{slow.png}} b' }]);
	assert.deepEqual(hand('a {{nobody}} b').refList, []);
});

test('a token of a kind of the page is a thing referred to, of that kind', () => {
	const result = hand('read [Guide](~page:root/guide.md) first');
	assert.equal(result.text, 'read Guide first');
	assert.deepEqual(result.refList, [{ kind: 'link', id: '~page:root/guide.md', label: 'Guide' }]);
});

test('what is put with the message is handed once it is read, every asset in the order put in', () => {
	const assetList = [
		{ id: 'b1', kind: 'image', name: 'photo.jpg', mime: 'image/jpeg', size: 9, url: PIXEL, state: 'ready', body: '' },
		{ id: 'a1', kind: 'image', name: 'image.png', mime: 'image/png', size: 8, url: PIXEL, state: 'ready', body: 'image.png' },
		{ id: 'b2', kind: 'text', name: 'a.txt', mime: 'text/plain', size: 0, text: '', state: 'ready', body: '' },
		{ id: 'b3', kind: 'file', name: 'a.zip', mime: 'application/zip', size: 3, state: 'ready', body: '' },
		{ id: 'b4', kind: 'image', name: 'slow.png', mime: 'image/png', size: 3, state: 'reading', body: '' },
		// its token deleted from the text: no part of the message
		{ id: 'a9', kind: 'image', name: 'gone.png', mime: 'image/png', size: 3, url: PIXEL, state: 'ready', body: 'gone.png' },
	];
	const result = hand('see {{image.png}}', assetList);
	assert.deepEqual(result.attachList, [
		{ id: 'b1', kind: 'image', name: 'photo.jpg', mime: 'image/jpeg', size: 9, url: PIXEL, place: 'over' },
		{ id: 'b2', kind: 'text', name: 'a.txt', mime: 'text/plain', size: 0, place: 'over', text: '' },
		{ id: 'b3', kind: 'file', name: 'a.zip', mime: 'application/zip', size: 3, place: 'over' },
	]);
	assert.deepEqual(result.assetList.map((asset) => [asset.id, asset.place]), [['b1', 'over'], ['a1', 'line'], ['b2', 'over'], ['b3', 'over']]);
	assert.equal(handIsEmpty(hand('', assetList)), false);
	// the row over the text: with the message, and in the text while the token stands there
	assert.deepEqual(assetShownListGet(assetList, 'see {{image.png}}').map((asset) => asset.id), ['b1', 'a1', 'b2', 'b3', 'b4']);
	assert.deepEqual(assetShownListGet(assetList, 'see {{image.png}} {{gone.png}}').map((asset) => asset.id), ['b1', 'a1', 'b2', 'b3', 'b4', 'a9']);
	assert.deepEqual(assetShownListGet(assetList, 'see {{image.png 2}}').map((asset) => asset.id), ['b1', 'b2', 'b3', 'b4']);
});
