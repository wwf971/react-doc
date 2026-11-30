import { useLayoutEffect, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { Ellipsis, LoaderCircle } from 'lucide-react';
import { FolderView } from '@wwf971/react-comp-misc';

// The table of a place of a console, and the small pieces its cells are made of. The table is
// FolderView of react-comp-misc (columns resized and moved, the head staying on top while the rows
// scroll), in the look of the page (.doc-console-table of the shared css): this file only says what
// a place gives it.
//
//   <RemoteTable store tableId columnList rowList onRowClick onRowMenu emptyText />
//     store        the store of the console: it keeps the widths and the order of the columns
//     columnList   [{ id, label, width, minWidth?, align?, render(row) }]
//     rowList      the rows, each with an id (rowIdGet when it is not row.id)
//     onRowClick   what a click on a row does: the main thing of the row (enter it, open it)
//     onRowMenu    (row, point) the menu of a row: its ⋯ button and a right click
//     emptyText    what is said when there are no rows
//
// It fills the height its place gives it (a place of a console is as high as its window or its
// block allows, and only the rows scroll), measured before the browser paints.

// the ⋯ of a row: the last column, which takes the room the others leave, its button at the end of the row
const COLUMN_MENU = { id: '__menu', label: '', width: 38, minWidth: 38, isFixed: true, align: 'right' };

export const RemoteTable = observer(function RemoteTable({ store, tableId, columnList, rowList, rowIdGet = (row) => row.id, onRowClick, onRowMenu, emptyText = '' }) {
	const wrapRef = useRef(null);
	const [bodyHeight, bodyHeightSet] = useState(0);
	useLayoutEffect(() => {
		const element = wrapRef.current;
		if (!element) return undefined;
		const measure = () => bodyHeightSet(Math.max(96, Math.floor(element.clientHeight)));
		measure();
		const observerResize = new ResizeObserver(measure);
		observerResize.observe(element);
		return () => observerResize.disconnect();
	}, []);
	const columnAllList = onRowMenu ? [...columnList, COLUMN_MENU] : columnList;
	const view = store.tableViewGet(tableId);
	const columnIdList = columnAllList.map((column) => column.id);
	const order = [...view.order.filter((id) => columnIdList.includes(id)), ...columnIdList.filter((id) => !view.order.includes(id))];
	const rowById = new Map(rowList.map((row) => [String(rowIdGet(row)), row]));
	const columnById = new Map(columnAllList.map((column) => [column.id, column]));
	const cellRender = (row, colId) => {
		if (colId === COLUMN_MENU.id) return <RowMenuButton onOpen={(point) => onRowMenu(row, point)} />;
		return columnById.get(colId)?.render?.(row) ?? null;
	};
	const folderData = {
		columns: Object.fromEntries(columnAllList.map((column) => [column.id, { data: column.label, align: column.align ?? 'left' }])),
		colsOrder: order,
		rows: [...rowById.keys()].map((id) => ({ id, data: {} })),
		rowIdsSelected: [],
		getRowData: (rowId) => ({ row: rowById.get(String(rowId)), cellRender }),
	};
	const folderConfig = {
		colSizeById: Object.fromEntries(columnAllList.map((column) => [column.id, { width: column.width, minWidth: column.minWidth ?? 48, resizable: !column.isFixed }])),
		colWidthById: Object.fromEntries(columnAllList.map((column) => [column.id, column.isFixed ? column.width : view.widthById[column.id] ?? column.width])),
		isColReorderAllowed: true,
		isLastColFilled: true,
		isListOnly: true,
		isStatusBarVisible: false,
		selectionMode: 'none',
		bodyHeight,
		compBodyByColId: remoteCellCompGet,
		colResizeDragMode: 'preview',
		isContextMenuBuiltInDisabled: true,
	};
	const onEvent = async (eventType, eventData) => {
		const row = eventData?.rowId !== undefined ? rowById.get(String(eventData.rowId)) : undefined;
		if (eventType === 'colResize' && eventData?.colWidthByIdNext) store.tableWidthSet(tableId, eventData.colWidthByIdNext);
		else if (eventType === 'colReorder' && eventData?.colsOrderNext) store.tableOrderSet(tableId, eventData.colsOrderNext);
		else if (eventType === 'rowClick' && row && onRowClick) onRowClick(row);
		else if (eventType === 'rowContextMenu' && row && onRowMenu) {
			eventData.event?.preventDefault?.();
			onRowMenu(row, { x: eventData.event?.clientX ?? 0, y: eventData.event?.clientY ?? 0 });
		}
		return { code: 0 };
	};
	return (
		<div ref={wrapRef} className={`doc-console-table${onRowClick ? ' is-clickable' : ''}`}>
			{bodyHeight > 0 ? <FolderView data={folderData} config={folderConfig} onEvent={onEvent} /> : null}
			{rowList.length === 0 && emptyText ? <div className="doc-console-table-empty">{emptyText}</div> : null}
		</div>
	);
});

// one cell component for every column: it draws what the place says of its row
const RemoteCell = observer(function RemoteCell({ data, colId }) {
	if (!data?.row) return null;
	return data.cellRender(data.row, colId) ?? null;
});
const remoteCellCompGet = () => RemoteCell;

// the ⋯ of a row, in its own slot at the end of the row: its menu at the button
function RowMenuButton({ onOpen }) {
	return (
		<button
			type="button"
			className="doc-console-row-menu"
			title="More"
			aria-label="More actions"
			onClick={(event) => {
				event.stopPropagation();
				const box = event.currentTarget.getBoundingClientRect();
				onOpen({ x: box.left, y: box.bottom + 2 });
			}}
		>
			<Ellipsis size={15} aria-hidden="true" />
		</button>
	);
}

// ------------------------------------------------------------------ pieces of cells

// two lines of a cell: what the thing is, and one more thing about it below, smaller
export function CellTwoLine({ main, sub, title }) {
	return (
		<span className="doc-console-cell-two" title={title}>
			<span className="doc-console-cell-main">{main}</span>
			{sub ? <span className="doc-console-cell-sub">{sub}</span> : null}
		</span>
	);
}

export function CellText({ text, isMuted = false, title }) {
	return <span className={`doc-console-cell-text${isMuted ? ' is-muted' : ''}`} title={title ?? (typeof text === 'string' ? text : undefined)}>{text}</span>;
}

// a figure of a column of figures: its digits one under the other
export function CellNumber({ text, title }) {
	return <span className="doc-console-cell-number" title={title}>{text}</span>;
}

// an icon before the words of a cell; kind "dir": in the tint of what is entered
export function CellIcon({ Icon, kind, children }) {
	return <span className="doc-console-cell-icon" data-kind={kind}><Icon size={14} aria-hidden="true" />{children}</span>;
}

const STATUS_TONE = { ready: 'ok', done: 'ok', adding: 'busy', queued: 'busy', running: 'busy', removing: 'busy', failed: 'error' };

// the state of a thing in one word; a turning mark while something is at work on it. tone: the
// tone of a state only one console has (ok, busy, error, plain), said by that console
export function StatusBadge({ status, label, title, tone: toneGiven }) {
	const tone = toneGiven ?? STATUS_TONE[status] ?? 'plain';
	return (
		<span className="doc-status" data-tone={tone} title={title}>
			{tone === 'busy' ? <LoaderCircle size={11} aria-hidden="true" className="doc-spin" /> : <span className="doc-status-dot" aria-hidden="true" />}
			<span>{label ?? status}</span>
		</span>
	);
}

// a label and its value on one row, the value at the right of the row; several stand in a <FactGrid>
export function Fact({ label, children, title }) {
	return (
		<div className="doc-fact" title={title}>
			<span className="doc-fact-label">{label}</span>
			<span className="doc-fact-value">{children}</span>
		</div>
	);
}

export function FactGrid({ isSingle = false, children }) {
	return <div className={`doc-fact-grid${isSingle ? ' is-single' : ''}`}>{children}</div>;
}
