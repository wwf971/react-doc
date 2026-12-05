import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	CARD_SHEET_BELOW_GAP, CARD_SHEET_NOTE_ROW, cardSheetLayout, cardSheetLetterOf, cardSheetNormalize, cardSheetNoteArrowPath, cardSheetNoteGroupList, cardSheetNoteRouteList,
	cardSheetNoteRowCount, cardSheetRowMiddle, cardSheetSizeEstimate, cardSheetTabOffset,
} from './CardSheetData.js';

test('cells are placed after the one before, past what a cell above takes down; rest spans to the last column', () => {
	const { columnCount, cellList } = cardSheetLayout({ rowList: [
		{ kind: 'head', cellList: ['No', 'Column', 'How', 'Note'] },
		{ cellList: [{ text: '1', down: 2 }, 'a', { text: 'steps', down: 2 }, 'n'] },
		{ cellList: ['b', 'm'] },
		null,
		{ kind: 'title', cellList: ['A title'] },
		{ cellList: ['Many', { text: 'x:y:z', span: 'rest' }] },
	] });
	const at = (row, column) => cellList.find((cell) => cell.row === row && cell.column === column);
	assert.equal(columnCount, 4);
	assert.equal(at(2, 1).text, 'b');
	assert.equal(at(2, 3).text, 'm');
	assert.equal(at(4, 0).span, 4);
	assert.equal(at(5, 1).span, 3);
});

test('two cells in one place, a note on no cell and a tab not listed are refused', () => {
	assert.throws(() => cardSheetLayout({ rowList: [{ cellList: [{ text: 'a', down: 2 }] }, { cellList: [{ text: 'b', column: 0 }] }] }), /one place/);
	assert.throws(() => cardSheetNormalize({ rowList: [{ cellList: ['a', 'b'] }], noteList: [{ row: 0, column: 3, title: 't', itemList: [] }] }), /does not have/);
	assert.throws(() => cardSheetNormalize({ rowList: [], tabList: ['a'], tabActive: 'b' }), /tabList/);
	assert.throws(() => cardSheetNormalize({ rowList: [{ kind: 'footer', cellList: [] }] }), /kind of a row/);
});

test('letters go on past Z; a value repeated (or left empty) is written once over its rows', () => {
	assert.deepEqual([0, 25, 26, 27, 701, 702].map(cardSheetLetterOf), ['A', 'Z', 'AA', 'AB', 'ZZ', 'AAA']);
	const groupList = cardSheetNoteGroupList({ title: 'T', itemList: [{ value: 'a', meaning: '1' }, { value: 'a', meaning: '2' }, { meaning: '3' }, { value: 'b', meaning: '4' }] });
	assert.deepEqual(groupList, [{ first: 0, count: 3, value: 'a' }, { first: 3, count: 1, value: 'b' }]);
	assert.throws(() => cardSheetNormalize({ rowList: [{ cellList: ['a'] }], noteList: [{ row: 0, column: 0, title: 't', itemList: [], turnRow: -1 }] }), /turnRow/);
	// another cell it explains: one the sheet has, entering a row of the note under its title
	const note = { row: 0, column: 0, title: 't', itemList: [{ value: 'a', meaning: 'b' }] };
	assert.doesNotThrow(() => cardSheetNormalize({ rowList: [{ cellList: ['a', 'b'] }], noteList: [{ ...note, moreList: [{ row: 0, column: 1, rowOffset: 2 }] }] }));
	assert.throws(() => cardSheetNormalize({ rowList: [{ cellList: ['a', 'b'] }], noteList: [{ ...note, moreList: [{ row: 1, column: 1, rowOffset: 2 }] }] }), /does not have/);
	assert.throws(() => cardSheetNormalize({ rowList: [{ cellList: ['a', 'b'] }], noteList: [{ ...note, moreList: [{ row: 0, column: 1, rowOffset: 3 }] }] }), /rowOffset/);
	assert.throws(() => cardSheetNormalize({ rowList: [{ cellList: [{ text: 'a', link: 5 }] }] }), /link/);
	// a note selecting rows under its cell, its foot a further row
	assert.throws(() => cardSheetNormalize({ rowList: [{ cellList: ['a'] }], noteList: [{ ...note, down: 0 }] }), /rows a note/);
	assert.equal(cardSheetNoteRowCount({ ...note, foot: '※ x' }), 4);
});

test('an arrow turns in the row whose path crosses least: no words, no cell another arrow leaves; notes never overlap', () => {
	// ten rows, a cell of words across the sheet's right half in rows 3 and 4; the note's cell at row 5, its arrow at x 90
	const words = (row) => ({ r0: row, r1: row, x0: 100, x1: 200, extent: [104, 190], isBox: true });
	const thingList = [words(3), words(4), { key: 'n', r0: 5, r1: 5, x0: 0, x1: 100, extent: [4, 40], isBox: true }];
	const [turn] = cardSheetNoteRouteList([{ key: 'n', row: 5, x: 90, size: 3 }], thingList, { rowCount: 10, right: 200 });
	assert.equal(turn, 6);
	// two notes: the second's own row and the first's rows are taken; placed in the other order they cost less in all
	// (the note at row 6 turns just under it, the one at row 5 above the words, rows 2 to 4)
	const two = cardSheetNoteRouteList([{ key: 'n', row: 5, x: 90, size: 3 }, { key: 'm', row: 6, x: 90, size: 2 }], thingList, { rowCount: 10, right: 200 });
	assert.deepEqual(two, [2, 7]);
	// in the order given alone, the first takes the row under it
	assert.deepEqual(cardSheetNoteRouteList([{ key: 'n', row: 5, x: 90, size: 3 }, { key: 'm', row: 6, x: 90, size: 2 }], thingList, { rowCount: 10, right: 200, orderMax: 1 }), [6, 2]);
	// a cell another arrow leaves weighs more than a row of words
	const source = { key: 's', r0: 6, r1: 6, x0: 100, x1: 200, extent: null, isSource: true, isBox: true };
	assert.equal(cardSheetNoteRouteList([{ key: 'n', row: 5, x: 90, size: 1 }], [...thingList, source], { rowCount: 10, right: 200 })[0], 7);
});

test('a row past the sheet is a row of the height of a row under the window; the arrow leaves the cell up or down', () => {
	assert.equal(cardSheetRowMiddle(1, [0, 22, 52], 80, 22), 37);
	assert.equal(cardSheetRowMiddle(3, [0, 22, 52], 80, 22), 80 + 12 + 22 + 11);
	assert.equal(cardSheetNoteArrowPath({ x: 0, y: 100, width: 90, height: 20 }, 300, 50), 'M76,100 V58 Q76,50 84,50 H300');
	assert.equal(cardSheetNoteArrowPath({ x: 0, y: 100, width: 90, height: 20 }, 300, 130), 'M76,120 V122 Q76,130 84,130 H300');
	// out of its middle, where that crosses less
	assert.equal(cardSheetNoteArrowPath({ x: 0, y: 100, width: 90, height: 20 }, 300, 50, 8, 0.5), 'M45,100 V58 Q45,50 53,50 H300');
});

test('the tab shown is moved into view', () => {
	assert.equal(cardSheetTabOffset(200, 500, 800), 0);
	assert.equal(cardSheetTabOffset(700, 500, 800), 224);
	assert.equal(cardSheetTabOffset(800, 500, 800), 324);
});

test('a note placed below the window: read, refused with what a note beside it has, and the card as tall as it takes', () => {
	const sheet = { columnList: [{ width: 80 }, { width: 120 }], rowList: [{ kind: 'head', cellList: ['種類', '説明'] }, { cellList: ['a', 'b'] }] };
	const note = { row: 0, column: 0, down: 2, title: '種類', itemList: [{ value: 'x', meaning: 'y' }], place: 'below' };
	assert.doesNotThrow(() => cardSheetNormalize({ ...sheet, noteList: [note] }));
	assert.throws(() => cardSheetNormalize({ ...sheet, noteList: [{ ...note, place: 'above' }] }), /place of a note/);
	assert.throws(() => cardSheetNormalize({ ...sheet, noteList: [{ ...note, turnRow: 1 }] }), /no turnRow/);
	const bare = cardSheetSizeEstimate(sheet);
	const below = cardSheetSizeEstimate({ ...sheet, noteList: [note] });
	assert.equal(below.height, bare.height + CARD_SHEET_BELOW_GAP + cardSheetNoteRowCount(note) * CARD_SHEET_NOTE_ROW + 2);
	// below the window, not beside it: no column of notes at its right
	assert.ok(below.width < bare.width + 56);
	// the arrow down out of the cell's bottom, a turn, level into the note right of it
	assert.equal(cardSheetNoteArrowPath({ x: 0, y: 0, width: 100, height: 40 }, 60, 90, 8, 0.2), 'M20,40 V82 Q20,90 28,90 H60');
});

