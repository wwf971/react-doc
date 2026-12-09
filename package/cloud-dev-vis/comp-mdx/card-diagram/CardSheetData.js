// The sheet card (CardSheet.jsx, card-diagram-impl.md#node-registries): one sheet of a spreadsheet as the
// spreadsheet shows it, for a figure that explains a workbook (a file a person fills in, a report a tool writes).
// Its window (the bar with the file's name), the letters of the columns and the numbers of the rows, a grid, the
// cells (a table's heading filled, every cell of a table edged, a cell over several columns and rows), the tabs of
// the workbook under it (the one shown white, scrolled into view); and notes beside it: what a cell may hold, its
// values and what each means, a box with an arrow out of the cell. It knows nothing of what the sheet is.
//
//   fileName?        the words of its bar (a workbook's file); none: no bar
//   columnList?      [{ width?, letter? }]: the columns, a width in pixels (none: as wide as what they hold) and the
//                    letter over it (A, B, … by default). More columns than it lists are as wide as what they hold
//   rowList          [row]: a row is null (an empty row) or { kind?, height?, cellList: [cell] }
//                    kind: body (default, its cells edged) | head (a table's heading: filled, bold, centred) |
//                          text (words running on over the empty cells after them, no edge) |
//                          title (one cell, larger and bold) | section (one cell, bold)
//   cell             words, or { text, column?, span?, down?, align?, isBold?, isWrap?, fill?, link? }
//                    column: the column it starts at (0 the first); none: after the cell before it in its row,
//                      past the columns a cell above takes down
//                    span: how many columns it takes (1), or 'rest': to the last column
//                    down: how many rows it takes (1): an item over several rows, its words at its top
//                    align: left (default) | center | right; fill: a color behind it
//                    isWrap: its words wrap within it (lines of 15 pixels), its row given the height they take
//                    link: what a click on its words opens, as a hyperlink shows (blue, underlined): a scene of a
//                      switch canvas, or box:{region} (the camera fits that region of this scene: a sheet of the same
//                      workbook drawn beside it)
//   tabList?, tabActive?   the tabs of the workbook, the one this sheet is (shown white, in view)
//   noteList?        [{ row, column, down?, title, head?, itemList: [{ value?, meaning? }], foot?, turnRow?, leaveAt?, moreList?, lane?, place? }]: a note on the
//                    cell starting at (row, column): a small table at the right of the window, its title (a row
//                    across it), the heading of its two columns (head: ['値', '説明'] by default), a row a value
//                    and what it means (a value written once over the rows after it that repeat it, or leave it
//                    empty); an arrow out of the cell (framed): up (or down) from its top (or bottom) edge inside
//                    the cell near its right, a rounded turn at the middle of a row, then level to the note's
//                    title, which stands in that row. It crosses the lines of the grid and never runs along one,
//                    so its path is easy to follow. turnRow: the row it turns in (rowList.length or more: past the
//                    sheet, a row of rowHeight each under the window); none: the card weighs every row
//                    (cardSheetNoteRouteList) and takes the one whose path crosses least. leaveAt: where the
//                    arrow leaves the cell, a fraction of its width (none: near its right). moreList: [{ row,
//                    column, rowOffset, leaveAt? }]: other cells it explains, an arrow from each into the row of the
//                    note rowOffset under its title (the row of the value that cell holds); routed by whoever gives
//                    them (the card's own weighing leaves them out). down: the rows it selects from its cell
//                    down (the cells of a column under its heading: the whole column), framed as one. foot: words
//                    under its rows (※ …), no edge. lane: 1, the note stands in a second column
//                    further right, its arrows passing the first between its notes (the rows they turn in kept free of
//                    notes of the first: whoever places them sees to it). place: 'below', the note stands under the
//                    window instead, a little right of where its arrow leaves its cell (leaveAt, 0.2 of its width by
//                    default): the arrow straight down out of the cell's bottom edge, a rounded turn at the middle of the
//                    note's title, then level into it (notes below one after another from the left, never over one
//                    another); no turnRow, lane or moreList
//   isGridHeadHidden?   no letters, no numbers
//   rowHeight?       of every row, in pixels (22)
//   accent?          the color of the tab shown and of the edge of a note (#217346, #595959)
//
// The canvas measures the card (a kind as wide as what it holds); cardSheetSizeEstimate says about how large it is
// for whoever places it without drawing it, with the measures of its CSS (CardSheet.css).
export const CARD_SHEET_ROW_HEIGHT = 22;
export const CARD_SHEET_HEAD_HEIGHT = 20;
export const CARD_SHEET_NUMBER_WIDTH = 30;
export const CARD_SHEET_BAR_HEIGHT = 32;
export const CARD_SHEET_TAB_HEIGHT = 26;
export const CARD_SHEET_NOTE_GAP = 56;
// a note below the window: this far under it, its left this far right of where its arrow leaves its cell
export const CARD_SHEET_BELOW_GAP = 28;
export const CARD_SHEET_BELOW_INSET = 28;
export const CARD_SHEET_BELOW_LEAVE = 0.2;
// a row of a note (its title, its heading, an item); the rows under the window a note past the sheet stands in begin
// this far under it
export const CARD_SHEET_NOTE_ROW = 22;
export const CARD_SHEET_BEYOND_GAP = 12;
export const CARD_SHEET_WRAP_LINE = 15;
export const CARD_SHEET_NOTE_HEAD = ['値', '説明'];
export const CARD_SHEET_KIND_LIST = ['body', 'head', 'text', 'title', 'section'];
export const CARD_SHEET_ALIGN_LIST = ['left', 'center', 'right'];

const isCount = (value) => Number.isInteger(value) && value >= 1;

const isMappingCell = (cell) => cell !== null && typeof cell === 'object';

function cellRead(cell, where) {
	if (typeof cell === 'string' || typeof cell === 'number') return { text: String(cell) };
	if (!cell || typeof cell !== 'object') throw new Error(`A cell of a sheet is words or { text, … }: ${where}.`);
	if (cell.text !== undefined && typeof cell.text !== 'string' && typeof cell.text !== 'number') throw new Error(`The text of a cell of a sheet is words: ${where}.`);
	if (cell.column !== undefined && !(Number.isInteger(cell.column) && cell.column >= 0)) throw new Error(`The column of a cell of a sheet is 0 or more: ${where}.`);
	if (cell.span !== undefined && cell.span !== 'rest' && !isCount(cell.span)) throw new Error(`The span of a cell of a sheet is 1 or more, or rest: ${where}.`);
	if (cell.down !== undefined && !isCount(cell.down)) throw new Error(`The rows a cell of a sheet takes down are 1 or more: ${where}.`);
	if (cell.align !== undefined && !CARD_SHEET_ALIGN_LIST.includes(cell.align)) throw new Error(`The align of a cell of a sheet is ${CARD_SHEET_ALIGN_LIST.join(', ')}: ${where}.`);
	if (cell.link !== undefined && !(typeof cell.link === 'string' && cell.link)) throw new Error(`The link of a cell of a sheet is words: ${where}.`);
	return { ...cell, text: cell.text === undefined ? '' : String(cell.text) };
}

// the cells placed: each { text, row, column, span, down, align, isBold, fill, kind, cellIndex, isObject }, the number of
// columns; a cell over another is refused
export function cardSheetLayout(data) {
	const taken = new Set();
	const placedList = [];
	let columnCount = data.columnList?.length ?? 0;
	(data.rowList ?? []).forEach((row, rowIndex) => {
		if (!row) return;
		const kind = row.kind ?? 'body';
		if (kind === 'title' || kind === 'section') {
			const cell = cellRead(row.cellList?.[0] ?? '', `row ${rowIndex + 1}`);
			placedList.push({ ...cell, row: rowIndex, column: 0, span: 'rest', down: 1, kind, cellIndex: 0, isObject: isMappingCell(row.cellList?.[0]) });
			return;
		}
		let next = 0;
		row.cellList.forEach((value, cellIndex) => {
			const cell = cellRead(value, `row ${rowIndex + 1}, cell ${cellIndex + 1}`);
			let column = cell.column ?? next;
			if (cell.column === undefined) while (taken.has(`${rowIndex}|${column}`)) column += 1;
			const down = cell.down ?? 1;
			const span = cell.span ?? 1;
			const width = span === 'rest' ? 1 : span;
			for (let r = rowIndex; r < rowIndex + down; r += 1) {
				for (let c = column; c < column + width; c += 1) {
					if (taken.has(`${r}|${c}`)) throw new Error(`Two cells of a sheet take one place: row ${r + 1}, column ${c + 1}.`);
					taken.add(`${r}|${c}`);
				}
			}
			// where it is written (cellIndex in its row; isObject: written { text, … }, not words alone), to type its words
			placedList.push({ ...cell, row: rowIndex, column, span, down, kind, cellIndex, isObject: isMappingCell(value) });
			next = column + width;
			columnCount = Math.max(columnCount, column + width);
		});
	});
	for (const cell of placedList) if (cell.span === 'rest') cell.span = Math.max(1, columnCount - cell.column);
	return { columnCount: Math.max(1, columnCount), cellList: placedList };
}

export function cardSheetNormalize(data) {
	if (!Array.isArray(data.rowList)) throw new Error('A sheet needs rowList.');
	data.rowList.forEach((row, index) => {
		if (row === null || row === undefined) return;
		if (typeof row !== 'object') throw new Error(`A row of a sheet is null or { kind?, cellList }: row ${index + 1}.`);
		if (row.kind !== undefined && !CARD_SHEET_KIND_LIST.includes(row.kind)) throw new Error(`The kind of a row of a sheet is one of ${CARD_SHEET_KIND_LIST.join(', ')}: row ${index + 1}.`);
		if (!Array.isArray(row.cellList)) throw new Error(`A row of a sheet needs cellList: row ${index + 1}.`);
		if (row.height !== undefined && !(typeof row.height === 'number' && row.height > 0)) throw new Error(`The height of a row of a sheet is a number of pixels: row ${index + 1}.`);
	});
	for (const column of data.columnList ?? []) {
		if (!column || typeof column !== 'object') throw new Error('A column of a sheet is { width?, letter? }.');
		if (column.width !== undefined && !(typeof column.width === 'number' && column.width > 0)) throw new Error('The width of a column of a sheet is a number of pixels.');
	}
	if (data.tabList !== undefined && !Array.isArray(data.tabList)) throw new Error('The tabs of a sheet are a list of words.');
	if (data.tabActive !== undefined && !(data.tabList ?? []).includes(data.tabActive)) throw new Error(`The tab of a sheet is one of its tabList: ${data.tabActive}.`);
	if (data.rowHeight !== undefined && !(typeof data.rowHeight === 'number' && data.rowHeight > 0)) throw new Error('The rowHeight of a sheet is a number of pixels.');
	const { cellList } = cardSheetLayout(data);
	const startSet = new Set(cellList.map((cell) => `${cell.row}|${cell.column}`));
	for (const note of data.noteList ?? []) {
		if (!note || typeof note.title !== 'string' || !Array.isArray(note.itemList)) throw new Error('A note of a sheet is { row, column, title, itemList }.');
		if (!startSet.has(`${note.row}|${note.column}`)) throw new Error(`A note of a sheet names a cell it does not have: row ${note.row + 1}, column ${note.column + 1}.`);
		if (note.head !== undefined && !(Array.isArray(note.head) && note.head.length === 2)) throw new Error(`The head of a note of a sheet is its two columns' words: ${note.title}.`);
		if (note.turnRow !== undefined && !(Number.isInteger(note.turnRow) && note.turnRow >= 0)) throw new Error(`The turnRow of a note of a sheet is a row, 0 or more: ${note.title}.`);
		if (note.leaveAt !== undefined && !(typeof note.leaveAt === 'number' && note.leaveAt > 0 && note.leaveAt < 1)) throw new Error(`The leaveAt of a note of a sheet is a fraction of its cell's width: ${note.title}.`);
		if (note.lane !== undefined && note.lane !== 0 && note.lane !== 1) throw new Error(`The lane of a note of a sheet is 0 or 1: ${note.title}.`);
		if (note.down !== undefined && !isCount(note.down)) throw new Error(`The rows a note of a sheet selects are 1 or more: ${note.title}.`);
		if (note.foot !== undefined && typeof note.foot !== 'string') throw new Error(`The foot of a note of a sheet is words: ${note.title}.`);
		if (note.place !== undefined && note.place !== 'below') throw new Error(`The place of a note of a sheet is below (or none: beside the window): ${note.title}.`);
		if (note.place === 'below' && (note.turnRow !== undefined || note.lane !== undefined || note.moreList?.length)) throw new Error(`A note below a sheet has no turnRow, lane or moreList: ${note.title}.`);
		for (const more of note.moreList ?? []) {
			if (!startSet.has(`${more?.row}|${more?.column}`)) throw new Error(`A note of a sheet points from a cell it does not have: ${note.title}, row ${more?.row + 1}, column ${more?.column + 1}.`);
			if (!(Number.isInteger(more.rowOffset) && more.rowOffset >= 1 && more.rowOffset < cardSheetNoteRowCount(note))) throw new Error(`The rowOffset of an arrow of a note of a sheet is a row of the note under its title: ${note.title}.`);
		}
	}
	return data;
}

// A, B, …, Z, AA, AB, …
export function cardSheetLetterOf(index) {
	let letter = '';
	for (let rest = index + 1; rest > 0; rest = Math.floor((rest - 1) / 26)) letter = String.fromCharCode(65 + ((rest - 1) % 26)) + letter;
	return letter;
}

// the words of a note, for a search: its title, its heading, then a value and what it means a line
export function cardSheetNoteLineList(note) {
	return [note.title, ...(note.head ?? []), ...note.itemList.map(({ value, meaning }) => (value && meaning ? `${value}：${meaning}` : value || meaning || '')), ...(note.foot ? [note.foot] : [])];
}

// the rows a note takes: its title, its heading, an item a row, its foot
export const cardSheetNoteRowCount = (note) => 2 + note.itemList.length + (note.foot ? 1 : 0);

// the value cells of a note: a value written once over the rows after it that repeat it, or leave it empty:
// [{ first (its item), count, value }]
export function cardSheetNoteGroupList(note) {
	const groupList = [];
	note.itemList.forEach(({ value }, index) => {
		const last = groupList[groupList.length - 1];
		if (last && (!value || value === last.value)) last.count += 1;
		else groupList.push({ first: index, count: 1, value: value ?? '' });
	});
	return groupList;
}

// How much a path crosses, weighed: words (they read as struck out), a cell another arrow leaves, another arrow
// (crossed, or run beside), a cell edged; a row away from the cell
export const CARD_SHEET_ROUTE_COST = { words: 20, source: 150, cross: 40, along: 80, box: 0.3, row: 1, below: 0.1 };
// an arrow nearer than this (px) to another over rows they both pass runs along it
export const CARD_SHEET_ROUTE_ALONG_NEAR = 16;
export const CARD_SHEET_ROUTE_BEYOND = 30;
export const CARD_SHEET_ROUTE_ORDER_MAX = 5;

// Where each note's arrow turns (the user, 2026-12-05: through cells relatively empty, never through a cell another
// arrow leaves): every row but its cell's is weighed, the arrow going up or down at x inside its cell, then level to
// the right of the sheet (right) in that row, the note taking that row and the ones under it (size); a note never
// over another, a row between them. Rows past the sheet (rowCount or more, `beyond` of them) count as rows too. A note
// placed first may take the rows another needs: every order of placing them is tried (orderMax notes at most), the
// cheapest kept.
//   noteList    [{ key, row, down?, x, size }] (by their cell's row: the order kept when two orders cost the same)
//   thingList   [{ key?, r0, r1, x0, x1, extent?: [left, right] (its words), wordRowList?: rows its words stand in
//               (r0 by default), isSource?, isBox? }]: what stands in the sheet: cells (key: the note's cell is not
//               weighed against its own arrow), words running on
// Answers [turnRow] in the order of noteList (the same weighing as migration_check_figures.py note_routes)
export function cardSheetNoteRouteList(noteList, thingList, { rowCount, right, beyond = CARD_SHEET_ROUTE_BEYOND, cost: weight = CARD_SHEET_ROUTE_COST, orderMax = CARD_SHEET_ROUTE_ORDER_MAX }) {
	const atRow = (row) => thingList.filter((thing) => thing.r0 <= row && row <= thing.r1);
	const rowThingList = Array.from({ length: rowCount }, (_, row) => atRow(row));
	const hasWords = (thing, row) => Boolean(thing.extent) && (thing.wordRowList ?? [thing.r0]).includes(row);
	const between = (t, top, bottom, turn) => (turn < top ? turn < t && t < top : bottom < t && t < turn);
	// the notes placed one after another in this order, each where its path costs least: the total, the turn of each
	const place = (order) => {
		const occupiedList = [];
		const arrowList = [];
		const turnList = [];
		let total = 0;
		for (const index of order) {
			const note = noteList[index];
			const a = note.row;
			const b = note.row + (note.down ?? 1) - 1;
			const { x } = note;
			let best = null;
			for (let r = 0; r < rowCount + beyond; r += 1) {
				if (r >= a && r <= b) continue;
				if (occupiedList.some(([first, last]) => !(r + note.size - 1 < first - 1 || r > last + 1))) continue;
				let cost = (r < a ? a - r : r - b) * weight.row + (r > b ? weight.below : 0);
				for (const thing of rowThingList[r] ?? []) {
					if (thing.x1 <= x || thing.x0 >= right || (thing.key !== undefined && thing.key === note.key)) continue;
					if (thing.isSource) cost += weight.source;
					else if (hasWords(thing, r) && thing.extent[1] > x - 2) cost += weight.words;
					else if (thing.isBox) cost += weight.box;
				}
				const [from, to] = r < a ? [r + 1, a] : [b + 1, Math.min(r, rowCount)];
				for (let k = from; k < to; k += 1) {
					for (const thing of rowThingList[k]) {
						if (!(thing.x0 <= x && x <= thing.x1)) continue;
						if (thing.isSource) cost += weight.source;
						else if (hasWords(thing, k) && thing.extent[0] - 2 <= x && x <= thing.extent[1] + 2) cost += weight.words;
					}
				}
				// how far down the sheet each runs (in rows: from its cell's edge to the middle of the row it turns in)
				const extentOf = (top, bottom, turn) => (turn < top ? [turn + 0.5, top] : [bottom + 1, turn + 0.5]);
				const span = extentOf(a, b, r);
				for (const arrow of arrowList) {
					if (arrow.x > x && between(r, arrow.a, arrow.b, arrow.turn)) cost += weight.cross;
					if (x > arrow.x && between(arrow.turn, a, b, r)) cost += weight.cross;
					const other = extentOf(arrow.a, arrow.b, arrow.turn);
					if (Math.abs(arrow.x - x) < CARD_SHEET_ROUTE_ALONG_NEAR && Math.max(span[0], other[0]) < Math.min(span[1], other[1])) cost += weight.along;
				}
				if (!best || cost < best.cost) best = { cost, r };
			}
			const turn = best ? best.r : rowCount;
			occupiedList.push([turn, turn + note.size - 1]);
			arrowList.push({ x, a, b, turn });
			turnList[index] = turn;
			total += best ? best.cost : 0;
		}
		return { total, turnList };
	};
	// a note placed first takes the rows another would need: every order is tried (a few notes a sheet), the cheapest
	// kept (the order given first, when two cost the same)
	const identity = noteList.map((_, index) => index);
	const orderList = noteList.length <= orderMax ? permutationList(identity) : [identity];
	let best = null;
	for (const order of orderList) {
		const result = place(order);
		if (!best || result.total < best.total) best = result;
	}
	return best ? best.turnList : [];
}

function permutationList(list) {
	if (list.length <= 1) return [list];
	return list.flatMap((item, index) => permutationList([...list.slice(0, index), ...list.slice(index + 1)]).map((rest) => [item, ...rest]));
}

// the middle of a row (past the sheet: rows of rowHeight under the window), from the tops of the sheet's rows
// (rowTopList, one more: the bottom of the last)
export function cardSheetRowMiddle(row, rowTopList, windowBottom, rowHeight) {
	const count = rowTopList.length - 1;
	if (row < count) return (rowTopList[row] + rowTopList[row + 1]) / 2;
	return windowBottom + CARD_SHEET_BEYOND_GAP + (row - count) * rowHeight + rowHeight / 2;
}

// the arrow from a cell ({ x, y, width, height }) to its note's left edge at (tx, ty), ty the middle of another row:
// up (or down) from the cell's edge inside it, near its right (or at leaveAt, a fraction of its width), a rounded
// turn, then level to the note; an SVG path
export function cardSheetNoteArrowPath(cell, tx, ty, round = 8, leaveAt = undefined) {
	const sx = cell.x + (leaveAt === undefined ? cell.width - Math.min(14, cell.width / 3) : cell.width * leaveAt);
	const isUp = ty < cell.y;
	const sy = isUp ? cell.y : cell.y + cell.height;
	const r = Math.min(round, Math.abs(ty - sy), Math.max(0, tx - sx));
	const sign = isUp ? -1 : 1;
	return `M${sx},${sy} V${ty - sign * r} Q${sx},${ty} ${sx + r},${ty} H${tx}`;
}

// how far the strip of tabs moves left so the tab shown is in view, a little room after it (0: as it is)
export function cardSheetTabOffset(tabRight, stripWidth, contentWidth, room = 24) {
	if (tabRight <= stripWidth - room) return 0;
	return Math.max(0, Math.min(tabRight - stripWidth + room, contentWidth - stripWidth + room));
}

function textWidth(words) {
	let width = 0;
	for (const letter of String(words ?? '')) width += letter.codePointAt(0) >= 0x2000 ? 10.9 : 6;
	return width;
}

// about its size: the columns as wide as their widest words, the rows, the bar and the tabs; the notes beside it, where
// they turn (turnRow), else weighed as if every cell's words filled it
export function cardSheetSizeEstimate(data) {
	const { columnCount, cellList } = cardSheetLayout(data);
	const widthList = Array.from({ length: columnCount }, (_, index) => data.columnList?.[index]?.width ?? 24);
	for (const cell of cellList) {
		if (cell.kind === 'text' || cell.kind === 'title' || cell.kind === 'section' || cell.span !== 1 || data.columnList?.[cell.column]?.width) continue;
		widthList[cell.column] = Math.max(widthList[cell.column], textWidth(cell.text) + 12);
	}
	const isHead = !data.isGridHeadHidden;
	const rowHeight = data.rowHeight ?? CARD_SHEET_ROW_HEIGHT;
	const gridWidth = (isHead ? CARD_SHEET_NUMBER_WIDTH : 0) + widthList.reduce((sum, width) => sum + width, 0);
	const gridTop = (data.fileName ? CARD_SHEET_BAR_HEIGHT : 0) + (isHead ? CARD_SHEET_HEAD_HEIGHT : 0);
	const rowTopList = [gridTop];
	for (const row of data.rowList ?? []) rowTopList.push(rowTopList[rowTopList.length - 1] + (row?.height ?? rowHeight));
	const height = rowTopList[rowTopList.length - 1] + (data.tabList?.length ? CARD_SHEET_TAB_HEIGHT : 0) + 2;
	const noteAllList = [...(data.noteList ?? [])].sort((a, b) => a.row - b.row);
	const noteList = noteAllList.filter((note) => note.place !== 'below');
	const belowList = noteAllList.filter((note) => note.place === 'below');
	const widthOf = (note) => {
		const [first, second] = note.head ?? CARD_SHEET_NOTE_HEAD;
		const valueWidth = Math.max(textWidth(first), ...note.itemList.map((item) => textWidth(item.value))) + 14;
		const meaningWidth = Math.max(textWidth(second), ...note.itemList.map((item) => textWidth(item.meaning))) + 14;
		return Math.max(valueWidth + meaningWidth, textWidth(note.title) + 14) + 2;
	};
	const left = isHead ? CARD_SHEET_NUMBER_WIDTH : 0;
	const leftList = widthList.reduce((list, width) => [...list, list[list.length - 1] + width], [left]);
	const cellOf = (note) => cellList.find((cell) => cell.row === note.row && cell.column === note.column);
	// the notes below the window: one after another from the left, each a little right of where its arrow leaves
	let belowRight = 0;
	for (const note of [...belowList].sort((a, b) => a.column - b.column)) {
		const cell = cellOf(note);
		const leave = leftList[cell.column] + (leftList[cell.column + cell.span] - leftList[cell.column]) * (note.leaveAt ?? CARD_SHEET_BELOW_LEAVE);
		belowRight = Math.max(belowRight, leave + CARD_SHEET_BELOW_INSET) + widthOf(note);
	}
	const belowHeight = belowList.length ? CARD_SHEET_BELOW_GAP + Math.max(...belowList.map((note) => cardSheetNoteRowCount(note) * CARD_SHEET_NOTE_ROW + 2)) : 0;
	const mainWidth = Math.max(gridWidth + 2, belowRight);
	if (!noteList.length) return { width: mainWidth, height: height + belowHeight };
	// each column of notes as wide as its widest; a second column after a gap
	const laneWidthList = [0, 1].map((lane) => Math.max(0, ...noteList.filter((note) => (note.lane === 1 ? 1 : 0) === lane).map(widthOf)));
	const noteWidth = laneWidthList[0] + (laneWidthList[1] ? CARD_SHEET_NOTE_GAP + laneWidthList[1] : 0);
	const thingList = cellList.map((cell) => ({ key: `${cell.row}|${cell.column}`, r0: cell.row, r1: cell.row + cell.down - 1, x0: leftList[cell.column],
		x1: leftList[cell.column + cell.span], extent: cell.text ? [leftList[cell.column], leftList[cell.column + cell.span]] : null,
		isSource: noteList.some((note) => note.row === cell.row && note.column === cell.column), isBox: cell.kind === 'body' || cell.kind === 'head' }));
	const routeList = cardSheetNoteRouteList(noteList.map((note) => {
		const cell = cellOf(note);
		const x1 = leftList[cell.column + cell.span];
		return { key: `${note.row}|${note.column}`, row: note.row, down: Math.max(note.down ?? 1, cell.down), x: x1 - Math.min(14, (x1 - leftList[cell.column]) / 3), size: cardSheetNoteRowCount(note) };
	}), thingList, { rowCount: rowTopList.length - 1, right: leftList[leftList.length - 1] });
	const bottomList = noteList.map((note, index) => {
		const turn = note.turnRow ?? routeList[index];
		return cardSheetRowMiddle(turn, rowTopList, height, rowHeight) - CARD_SHEET_NOTE_ROW / 2 + cardSheetNoteRowCount(note) * CARD_SHEET_NOTE_ROW + 1;
	});
	return { width: mainWidth + CARD_SHEET_NOTE_GAP + noteWidth, height: Math.max(height + belowHeight, ...bottomList) };
}

// found by the words of its cells, its notes, its tabs and its file
export function cardSheetSearchMatch(node, helper) {
	const data = node.data ?? {};
	const wordList = [data.fileName, ...(data.tabList ?? []), ...(data.noteList ?? []).flatMap(cardSheetNoteLineList),
		...(data.rowList ?? []).flatMap((row) => (row?.cellList ?? []).map((cell) => (typeof cell === 'object' && cell ? cell.text : cell)))];
	return wordList.some((words) => words !== undefined && words !== null && helper.test(String(words))) ? { partList: [], childList: [], isWhole: true } : null;
}
