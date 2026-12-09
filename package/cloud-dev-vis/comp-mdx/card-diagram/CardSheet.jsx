import { useContext, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useCell } from '../../../../main/comp-doc/cell/use-cell.js';
import { CellField } from '../../../../main/comp-doc/cell/CellField.jsx';
import { DiagramRenderContext } from './DiagramRender.jsx';
import {
	CARD_SHEET_BELOW_GAP, CARD_SHEET_BELOW_INSET, CARD_SHEET_BELOW_LEAVE, CARD_SHEET_HEAD_HEIGHT, CARD_SHEET_NOTE_GAP, CARD_SHEET_NOTE_HEAD, CARD_SHEET_NOTE_ROW, CARD_SHEET_NUMBER_WIDTH, CARD_SHEET_ROW_HEIGHT,
	cardSheetLayout, cardSheetLetterOf, cardSheetNoteArrowPath, cardSheetNoteGroupList, cardSheetNoteRouteList, cardSheetNoteRowCount,
	cardSheetRowMiddle, cardSheetTabOffset,
} from './CardSheetData.js';
import './CardSheet.css';

// one sheet of a spreadsheet as the spreadsheet shows it (CardSheetData.js says what it holds). The cells are a CSS
// grid, placed by cardSheetLayout; the notes beside the window stand in the rows their arrows turn in (turnRow, or
// weighed from the cells as drawn: cardSheetNoteRouteList), a note placed below under the window, the tabs measured once drawn (the one shown in view). Lengths are read as laid out (offsetLeft, …), never
// as on the screen, so the zoom of the canvas changes nothing
const keyOf = (row, column) => `${row}|${column}`;
const laneOf = (note) => (note.lane === 1 ? 1 : 0);
const EDGED = new Set(['body', 'head']);
const TEXT = new Set(['text', 'title', 'section']);

// a note: a small table, its title across it, the heading of its two columns, a row a value and what it means, its foot
function NoteCells({ note }) {
	const head = note.head ?? CARD_SHEET_NOTE_HEAD;
	return <>
		<div className="doc-card-sheet-note-cell is-title" style={{ gridRow: 1, gridColumn: '1 / span 2' }}>{note.title}</div>
		<div className="doc-card-sheet-note-cell is-head" style={{ gridRow: 2, gridColumn: 1 }}>{head[0]}</div>
		<div className="doc-card-sheet-note-cell is-head" style={{ gridRow: 2, gridColumn: 2 }}>{head[1]}</div>
		{cardSheetNoteGroupList(note).map((group) => (
			<div key={`v${group.first}`} className="doc-card-sheet-note-cell" style={{ gridRow: `${3 + group.first} / span ${group.count}`, gridColumn: 1 }}>{group.value}</div>
		))}
		{note.itemList.map((item, itemIndex) => (
			<div key={`m${itemIndex}`} className="doc-card-sheet-note-cell" style={{ gridRow: 3 + itemIndex, gridColumn: 2 }}>{item.meaning ?? ''}</div>
		))}
		{note.foot ? <div className="doc-card-sheet-note-cell is-foot" style={{ gridRow: 3 + note.itemList.length, gridColumn: '1 / span 2' }}>{note.foot}</div> : null}
	</>;
}

function rectIn(element, root) {
	let x = 0;
	let y = 0;
	for (let current = element; current && current !== root; current = current.offsetParent) {
		x += current.offsetLeft;
		y += current.offsetTop;
	}
	return { x, y, width: element.offsetWidth, height: element.offsetHeight };
}

export const CardSheet = observer(function CardSheet({ node, nodeId, editor }) {
	// while the diagram is edited, the words of a cell are typed where they stand (a click on them; Enter or a click
	// elsewhere keeps them, Escape puts them back), each a step of the history; the rest of the sheet is its generator's
	const { config } = useContext(DiagramRenderContext);
	const cellKit = useCell({ tokenList: [], tokenIdList: [], isStyled: false, config });
	const isEditable = Boolean(editor) && !editor.isLocked && !editor.store.isStructureFixed && !node.isDerived;
	const data = (isEditable ? editor.store.nodeGet(nodeId)?.data : null) ?? node.data;
	const wordsCommit = (cell, text) => editor.change(() => editor.store.nodeDataSet(nodeId, ['rowList', cell.row, 'cellList', cell.cellIndex, ...(cell.isObject ? ['text'] : [])], text));
	const layout = useMemo(() => cardSheetLayout(data), [data]);
	const arrowId = `doc-card-sheet-arrow-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
	const rootRef = useRef(null);
	const windowRef = useRef(null);
	const gridRef = useRef(null);
	const notesRef = useRef(null);
	const laneRefList = useRef([]);
	const belowRefList = useRef([]);
	const stripRef = useRef(null);
	const tabsRef = useRef(null);
	const cellRefMap = useRef(new Map());
	const [geometry, geometrySet] = useState(null);

	const isHead = !data.isGridHeadHidden;
	const rowHeight = data.rowHeight ?? CARD_SHEET_ROW_HEIGHT;
	const rowList = data.rowList ?? [];
	const heightOf = (index) => rowList[index]?.height ?? rowHeight;
	const columnStart = isHead ? 2 : 1;
	const rowStart = isHead ? 2 : 1;
	// the notes beside the window, and those placed below it (from the left)
	const noteList = useMemo(() => [...(data.noteList ?? [])].filter((note) => note.place !== 'below').sort((a, b) => a.row - b.row), [data.noteList]);
	const belowList = useMemo(() => [...(data.noteList ?? [])].filter((note) => note.place === 'below').sort((a, b) => a.column - b.column), [data.noteList]);
	const laneCount = noteList.some((note) => laneOf(note) === 1) ? 2 : 1;
	const tabList = data.tabList ?? [];

	useLayoutEffect(() => {
		const root = rootRef.current;
		if (!root) return undefined;
		const measure = () => {
			const cellOf = (note) => layout.cellList.find((cell) => cell.row === note.row && cell.column === note.column);
			const wordsOf = (element) => element?.querySelector('.doc-card-sheet-words');
			// a cell as drawn; words running on over the cells after it as wide as they run
			const frameOf = (cell) => {
				const element = cellRefMap.current.get(keyOf(cell.row, cell.column));
				if (!element) return null;
				const rect = rectIn(element, root);
				const words = TEXT.has(cell.kind) ? wordsOf(element) : null;
				return words ? { ...rect, width: Math.max(rect.width, words.offsetWidth + 8) } : rect;
			};
			// what a note selects: its cell, and the cells under it to its row down - 1 (cells of a column, the whole column)
			const selectionOf = (note) => {
				const cell = cellOf(note);
				const first = cell ? frameOf(cell) : null;
				if (!first || !(note.down > 1)) return first;
				const lastRow = note.row + note.down - 1;
				const last = layout.cellList.find((one) => one.row <= lastRow && lastRow < one.row + one.down && one.column <= note.column && note.column < one.column + one.span);
				const end = last ? frameOf(last) : null;
				return end ? { ...first, height: Math.max(first.height, end.y + end.height - first.y) } : first;
			};
			const frameList = noteList.map(selectionOf);
			// the other cells a note explains, an arrow from each
			const moreFrameList = noteList.map((note) => (note.moreList ?? []).map((more) => { const cell = cellOf(more); return cell ? frameOf(cell) : null; }));
			const notes = notesRef.current ? rectIn(notesRef.current, root) : null;
			const window = windowRef.current ? rectIn(windowRef.current, root) : null;
			const grid = gridRef.current ? rectIn(gridRef.current, root) : null;
			const gridTop = grid ? grid.y + (isHead ? CARD_SHEET_HEAD_HEIGHT : 0) : 0;
			const rowTopList = [gridTop];
			rowList.forEach((_, index) => rowTopList.push(rowTopList[index] + heightOf(index)));
			let turnList = noteList.map((note) => note.turnRow);
			if (turnList.some((turn) => turn === undefined)) {
				// weighed from the cells as drawn: where each one's words stand
				const sourceSet = new Set(noteList.map((note) => keyOf(note.row, note.column)));
				const thingList = layout.cellList.map((cell) => {
					const element = cellRefMap.current.get(keyOf(cell.row, cell.column));
					const rect = frameOf(cell) ?? { x: 0, width: 0 };
					const words = wordsOf(element);
					const wordsRect = words && cell.text ? rectIn(words, root) : null;
					const extent = wordsRect ? [wordsRect.x, wordsRect.x + Math.min(wordsRect.width, TEXT.has(cell.kind) ? Infinity : rect.width)] : null;
					return { key: keyOf(cell.row, cell.column), r0: cell.row, r1: cell.row + cell.down - 1, x0: rect.x, x1: rect.x + rect.width, extent,
						wordRowList: cell.isWrap ? Array.from({ length: cell.down }, (_, index) => cell.row + index) : [cell.row],
						isSource: sourceSet.has(keyOf(cell.row, cell.column)), isBox: EDGED.has(cell.kind) };
				});
				const routeList = cardSheetNoteRouteList(noteList.map((note, index) => {
					const frame = frameList[index] ?? { x: 0, width: 0 };
					return { key: keyOf(note.row, note.column), row: note.row, down: Math.max(note.down ?? 1, cellOf(note)?.down ?? 1), x: frame.x + frame.width - Math.min(14, frame.width / 3), size: cardSheetNoteRowCount(note) };
				}), thingList, { rowCount: rowList.length, right: grid ? grid.x + grid.width : 0 });
				turnList = turnList.map((turn, index) => turn ?? routeList[index]);
			}
			const levelYList = turnList.map((turn) => cardSheetRowMiddle(turn, rowTopList, window ? window.y + window.height : 0, rowHeight));
			// a note's rows as tall as the rows of the sheet beside it (as a workbook's are its rows), so an arrow into any
			// row of it meets the middle of a row of the sheet; past the sheet, rows of CARD_SHEET_NOTE_ROW
			const noteRowHeightList = noteList.map((note, index) => Array.from({ length: cardSheetNoteRowCount(note) },
				(_, k) => (turnList[index] + k < rowList.length ? Math.max(CARD_SHEET_NOTE_ROW, heightOf(turnList[index] + k)) : CARD_SHEET_NOTE_ROW)));
			const rowMiddleIn = (index, k) => levelYList[index] - noteRowHeightList[index][0] / 2
				+ noteRowHeightList[index].slice(0, k).reduce((sum, height) => sum + height, 0) + noteRowHeightList[index][k] / 2;
			const moreYList = noteList.map((note, index) => (note.moreList ?? []).map((more) => rowMiddleIn(index, Math.min(more.rowOffset, noteRowHeightList[index].length - 1))));
			// the notes of each column one under another (the rows they take never overlap), each its title level with its
			// row; the left of each column, where its arrows end
			const order = noteList.map((_, index) => index).sort((x, y) => levelYList[x] - levelYList[y]);
			const marginList = noteList.map(() => 0);
			const bottomByLane = [notes?.y ?? 0, notes?.y ?? 0];
			for (const index of order) {
				const lane = laneOf(noteList[index]);
				const top = levelYList[index] - noteRowHeightList[index][0] / 2;
				marginList[index] = Math.round(top - bottomByLane[lane]);
				bottomByLane[lane] = top + noteRowHeightList[index].reduce((sum, height) => sum + height, 0) + 1;
			}
			const laneLeftList = [0, 1].map((lane) => (laneRefList.current[lane] ? rectIn(laneRefList.current[lane], root).x : notes?.x ?? 0));
			let tab = { offset: 0, isBefore: false, isAfter: false };
			const strip = stripRef.current;
			const active = tabsRef.current?.querySelector('.is-active');
			if (strip && tabsRef.current) {
				const contentWidth = tabsRef.current.scrollWidth;
				const offset = active ? cardSheetTabOffset(active.offsetLeft + active.offsetWidth, strip.clientWidth, contentWidth) : 0;
				tab = { offset, isBefore: offset > 0, isAfter: contentWidth - offset > strip.clientWidth + 1 };
			}
			// a note below: under the window, a little right of where its arrow leaves its cell, never over the one before it
			const belowFrameList = belowList.map(selectionOf);
			const belowLeaveList = belowFrameList.map((frame, index) => (frame ? frame.x + frame.width * (belowList[index].leaveAt ?? CARD_SHEET_BELOW_LEAVE) : 0));
			const belowTop = window ? window.y + window.height + CARD_SHEET_BELOW_GAP : 0;
			const belowMarginList = [];
			const belowLeftList = [];
			let cursor = window ? window.x : 0;
			belowList.forEach((note, index) => {
				const left = Math.max(cursor, belowLeaveList[index] + CARD_SHEET_BELOW_INSET);
				belowMarginList.push(Math.round(left - cursor));
				belowLeftList.push(Math.round(left));
				cursor = Math.round(left) + (belowRefList.current[index]?.offsetWidth ?? 0);
			});
			const belowTitleY = belowTop + CARD_SHEET_NOTE_ROW / 2;
			const next = { frameList, moreFrameList, levelYList, moreYList, noteRowHeightList, order, marginList, laneLeftList, tab, belowFrameList, belowMarginList, belowLeftList, belowTitleY };
			geometrySet((previous) => (JSON.stringify(previous) === JSON.stringify(next) ? previous : next));
		};
		measure();
		// the grid's size alone (the notes move with what is measured, so watching them would go round)
		const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
		if (gridRef.current) observer?.observe(gridRef.current);
		document.fonts?.ready?.then(measure);
		return () => observer?.disconnect();
	}, [layout, noteList, belowList, data.tabActive, tabList.length, isHead, rowHeight]); // eslint-disable-line react-hooks/exhaustive-deps

	const columnTemplate = [
		...(isHead ? [`${CARD_SHEET_NUMBER_WIDTH}px`] : []),
		...Array.from({ length: layout.columnCount }, (_, index) => (data.columnList?.[index]?.width ? `${data.columnList[index].width}px` : 'max-content')),
	].join(' ');
	const rowTemplate = [...(isHead ? [`${CARD_SHEET_HEAD_HEIGHT}px`] : []), ...rowList.map((_, index) => `${heightOf(index)}px`)].join(' ');
	const style = {
		'--doc-card-sheet-accent': data.accent || undefined,
		'--doc-card-sheet-row': `${rowHeight}px`,
	};
	const tab = geometry?.tab ?? { offset: 0, isBefore: false, isAfter: false };

	return (
		<div ref={rootRef} data-node-id={nodeId} className="doc-card-sheet" style={style}>
			{/* the window, and the notes placed below it */}
			<div className="doc-card-sheet-main">
			<div ref={windowRef} className="doc-card-sheet-window">
				{data.fileName ? (
					<div className="doc-card-sheet-bar">
						{/* as Excel's window on Windows: its icon at the left, the name of the file, the window's buttons at the right */}
						<span className="doc-card-sheet-app" aria-hidden="true">X</span>
						<span className="doc-card-sheet-file">{data.fileName}</span>
						<span className="doc-card-sheet-buttons" aria-hidden="true"><span>─</span><span>□</span><span>✕</span></span>
					</div>
				) : null}
				<div ref={gridRef} className="doc-card-sheet-grid nodrag nopan" style={{ gridTemplateColumns: columnTemplate, gridTemplateRows: rowTemplate }}>
					{isHead ? <>
						<div className="doc-card-sheet-corner" style={{ gridRow: 1, gridColumn: 1 }} />
						{Array.from({ length: layout.columnCount }, (_, index) => (
							<div key={`letter${index}`} className="doc-card-sheet-letter" style={{ gridRow: 1, gridColumn: columnStart + index }}>{data.columnList?.[index]?.letter ?? cardSheetLetterOf(index)}</div>
						))}
						{rowList.map((_, index) => (
							<div key={`number${index}`} className="doc-card-sheet-number" style={{ gridRow: rowStart + index, gridColumn: 1, lineHeight: `${heightOf(index)}px` }}>{index + 1}</div>
						))}
					</> : null}
					{/* the grid: a line a column, a line a row, under the cells */}
					{Array.from({ length: layout.columnCount - 1 }, (_, index) => (
						<div key={`v${index}`} className="doc-card-sheet-line is-column" style={{ gridRow: `${rowStart} / -1`, gridColumn: columnStart + index + 1 }} />
					))}
					{rowList.slice(1).map((_, index) => (
						<div key={`h${index}`} className="doc-card-sheet-line is-row" style={{ gridRow: rowStart + index + 1, gridColumn: `${columnStart} / -1` }} />
					))}
					{layout.cellList.map((cell) => {
						const isFree = TEXT.has(cell.kind);
						const isWrap = Boolean(cell.isWrap) && !isFree;
						const className = `doc-card-sheet-cell is-${cell.kind}${EDGED.has(cell.kind) ? ' is-edged' : ''}${cell.down > 1 ? ' is-tall' : ''}${isWrap ? ' is-wrap' : ''}`;
						const cellStyle = {
							gridRow: `${rowStart + cell.row} / span ${cell.down}`,
							gridColumn: `${columnStart + cell.column} / span ${cell.span}`,
							...(isWrap ? {} : { lineHeight: `${heightOf(cell.row)}px` }),
							textAlign: cell.kind === 'head' ? 'center' : cell.align ?? 'left',
							...(cell.fill ? { background: cell.fill } : {}),
							...(cell.isBold ? { fontWeight: 700 } : {}),
						};
						return (
							<div key={keyOf(cell.row, cell.column)} ref={(element) => { if (element) cellRefMap.current.set(keyOf(cell.row, cell.column), element); else cellRefMap.current.delete(keyOf(cell.row, cell.column)); }}
								className={className} style={cellStyle}>
								{/* words running on over the empty cells after them widen no column; a cell with a link opens it
								    (the canvas reads data-switch-link: a scene, or box:{region} of this scene) */}
								{isEditable
									? <CellField as="span" className={`doc-card-sheet-words${isFree ? ' is-free' : ''} nodrag nopan`} cell={cellKit} value={cell.text} isEditable
										onCommit={(text) => wordsCommit(cell, text)} fieldKey={`sheet-words:${nodeId}:${cell.row}:${cell.column}`} ariaLabel="The words of the cell" />
									: <span className={`doc-card-sheet-words${isFree ? ' is-free' : ''}${cell.link ? ' is-link' : ''}`} {...(cell.link ? { 'data-switch-link': cell.link } : {})}>{cell.text}</span>}
							</div>
						);
					})}
				</div>
				{tabList.length ? (
					<div ref={stripRef} className="doc-card-sheet-tabs">
						<div ref={tabsRef} className="doc-card-sheet-tab-strip" style={{ transform: `translateX(${-tab.offset}px)` }}>
							{tabList.map((name) => <span key={name} className={`doc-card-sheet-tab${name === data.tabActive ? ' is-active' : ''}`}>{name}</span>)}
						</div>
						{tab.isBefore ? <span className="doc-card-sheet-tab-more is-before">…</span> : null}
						{tab.isAfter ? <span className="doc-card-sheet-tab-more is-after">…</span> : null}
					</div>
				) : null}
			</div>
			{belowList.length ? (
				<div className="doc-card-sheet-below" style={{ marginTop: CARD_SHEET_BELOW_GAP }}>
					{belowList.map((note, index) => (
						<div key={keyOf(note.row, note.column)} ref={(element) => { belowRefList.current[index] = element; }} className="doc-card-sheet-note nodrag nopan"
							style={{ marginLeft: geometry?.belowMarginList?.[index] ?? 0, gridTemplateRows: `repeat(${cardSheetNoteRowCount(note)}, ${CARD_SHEET_NOTE_ROW}px)` }}>
							<NoteCells note={note} />
						</div>
					))}
				</div>
			) : null}
			</div>
			{noteList.length ? (
				// the column of the notes lets a press through (the room between the notes pans the canvas, as the canvas
				// does); only a note itself is words to select
				<div ref={notesRef} className="doc-card-sheet-notes" style={{ marginLeft: CARD_SHEET_NOTE_GAP, gap: CARD_SHEET_NOTE_GAP }}>
					{Array.from({ length: laneCount }, (_, lane) => (
					// a column of notes (a second one further right: its arrows pass the first between its notes)
					<div key={lane} ref={(element) => { laneRefList.current[lane] = element; }} className="doc-card-sheet-note-lane">
					{(geometry?.order ?? noteList.map((_, index) => index)).filter((index) => laneOf(noteList[index]) === lane).map((index) => {
						const note = noteList[index];
						// a small table: its title across it, the heading of its two columns, a row a value and what it means
						return (
							<div key={keyOf(note.row, note.column)} className="doc-card-sheet-note nodrag nopan" style={{ marginTop: geometry?.marginList[index] ?? 0, gridTemplateRows: geometry?.noteRowHeightList?.[index]?.map((height) => `${height}px`).join(' ') ?? `repeat(${cardSheetNoteRowCount(note)}, ${CARD_SHEET_NOTE_ROW}px)` }}>
								<NoteCells note={note} />
							</div>
						);
					})}
					</div>
					))}
				</div>
			) : null}
			{(noteList.length || belowList.length) && geometry ? (
				<svg className="doc-card-sheet-arrows" aria-hidden="true">
					<defs>
						<marker id={arrowId} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
							<path d="M0,0 L10,5 L0,10 z" fill="currentColor" />
						</marker>
					</defs>
					{noteList.map((note, index) => {
						const frame = geometry.frameList[index];
						if (!frame) return null;
						// out of the cell up or down, never along a line of the grid (the user, 2026-12-05); the arrows of the
						// other cells it explains into the rows of their values (rowOffset rows of the note under its title, each
						// as tall as the row of the sheet beside it)
						const arrowList = [{ frame, y: geometry.levelYList[index], leaveAt: note.leaveAt },
							...(note.moreList ?? []).map((more, moreIndex) => ({ frame: geometry.moreFrameList?.[index]?.[moreIndex], y: geometry.moreYList?.[index]?.[moreIndex], leaveAt: more.leaveAt }))];
						return (
							<g key={keyOf(note.row, note.column)}>
								{arrowList.filter((arrow) => arrow.frame && arrow.y !== undefined && geometry.laneLeftList).map((arrow, arrowIndex) => (
									<g key={arrowIndex}>
										<rect x={arrow.frame.x - 1} y={arrow.frame.y - 1} width={arrow.frame.width + 2} height={arrow.frame.height + 2} fill="none" stroke="currentColor" strokeWidth="2" />
										<path d={cardSheetNoteArrowPath(arrow.frame, geometry.laneLeftList[laneOf(note)] - 1, arrow.y, 8, arrow.leaveAt)} fill="none" stroke="currentColor" strokeWidth="1.2" markerEnd={`url(#${arrowId})`} />
									</g>
								))}
							</g>
						);
					})}
					{/* a note below: straight down out of its cell, a rounded turn, level into its title */}
					{belowList.map((note, index) => {
						const frame = geometry.belowFrameList?.[index];
						if (!frame || geometry.belowLeftList?.[index] === undefined) return null;
						return (
							<g key={`below${keyOf(note.row, note.column)}`}>
								<rect x={frame.x - 1} y={frame.y - 1} width={frame.width + 2} height={frame.height + 2} fill="none" stroke="currentColor" strokeWidth="2" />
								<path d={cardSheetNoteArrowPath(frame, geometry.belowLeftList[index] - 1, geometry.belowTitleY, 8, note.leaveAt ?? CARD_SHEET_BELOW_LEAVE)} fill="none" stroke="currentColor" strokeWidth="1.2" markerEnd={`url(#${arrowId})`} />
							</g>
						);
					})}
				</svg>
			) : null}
		</div>
	);
});
