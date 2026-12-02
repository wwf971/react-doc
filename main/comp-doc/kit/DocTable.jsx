import { useLayoutEffect, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { FolderView } from '@wwf971/react-comp-misc';
import { Ellipsis } from '../../frontend/UICommon.js';

// The table of the page (./index.js, the page's kit): rows in columns, FolderView of react-comp-misc
// wired as a table of items is and drawn in the look of the page (.doc-table, css/table.css), so a
// mode, a console or a portal takes it and restyles nothing. The reader drags the border between two
// heads to resize a column and drags a head to move it; both are kept under the id of the table.
//
//   <DocTable tableId columnList rowList rowIdGet rowIdChosen onRowClick onRowMenu emptyText isFill />
//     tableId        names the table: the widths and the order of its columns a reader gave are kept
//                    under it (in this visit, and in the browser of this viewer)
//     columnList     [{ id, label, width, minWidth?, align?, isFixed?, render(row) }]
//                    isFixed: never resized (a column of buttons)
//     rowList        the rows; rowIdGet(row) their id (row.id by default)
//     rowIdChosen    the row lit: the thing chosen, '' none
//     onRowClick     (row) the main thing of the row: choose it, open it, enter it
//     onRowMenu      (row, { x, y }) the menu of a row: a ⋯ button at its end, and a right click
//     emptyText      what is said when there are no rows
//     isFill         as high as its place gives (a console, a panel of one height): the rows scroll
//                    inside it. Otherwise as high as its rows, up to rowCountMax, each of one height
//                    (rowHeight) and one line; past that the rows scroll inside
//     view, onViewChange   the widths and the order kept by the caller ({ widthById, order }; a
//                    console keeps them in its store) instead of by the table
//     className      the caller's own class beside doc-table (its place, never the look of the table)

// the ⋯ of a row: the last column, its button at the end of the row
const COLUMN_MENU = { id: '__menu', label: '', width: 38, minWidth: 38, isFixed: true, align: 'right' };
const ROW_HEIGHT = 34;
const ROW_COUNT_MAX = 12;

// the widths and the order of the columns a reader gave, by the id of the table: kept for the visit,
// and in the storage of the browser where there is one (a convenience of this viewer, never needed)
const STORAGE_PREFIX = 'doc-table-view.';
const viewByTableId = new Map();
const VIEW_EMPTY = { widthById: {}, order: [] };

function viewRead(tableId) {
	if (!tableId) return VIEW_EMPTY;
	if (viewByTableId.has(tableId)) return viewByTableId.get(tableId);
	let view = VIEW_EMPTY;
	try {
		const text = window.localStorage.getItem(`${STORAGE_PREFIX}${tableId}`);
		const value = text ? JSON.parse(text) : null;
		if (value && typeof value === 'object') {
			view = {
				widthById: value.widthById && typeof value.widthById === 'object' ? value.widthById : {},
				order: Array.isArray(value.order) ? value.order.filter((id) => typeof id === 'string') : [],
			};
		}
	} catch {
		view = VIEW_EMPTY;
	}
	viewByTableId.set(tableId, view);
	return view;
}

function viewWrite(tableId, view) {
	if (!tableId) return;
	viewByTableId.set(tableId, view);
	try {
		window.localStorage.setItem(`${STORAGE_PREFIX}${tableId}`, JSON.stringify(view));
	} catch {
		// the storage is closed (a private window, a preview): kept for the visit only
	}
}

export const DocTable = observer(function DocTable({
	tableId = '', columnList, rowList, rowIdGet = (row) => row.id, rowIdChosen = '', onRowClick, onRowMenu, emptyText = '',
	isFill = false, rowHeight = ROW_HEIGHT, rowCountMax = ROW_COUNT_MAX, view: viewGiven, onViewChange, className = '',
}) {
	const wrapRef = useRef(null);
	const [heightFill, heightFillSet] = useState(0);
	const [viewOwn, viewOwnSet] = useState(() => viewRead(tableId));
	// a table filling its place is measured before the browser paints, so nothing jumps
	useLayoutEffect(() => {
		if (!isFill) return undefined;
		const element = wrapRef.current;
		if (!element) return undefined;
		const measure = () => heightFillSet(Math.max(96, Math.floor(element.clientHeight)));
		measure();
		const observerResize = new ResizeObserver(measure);
		observerResize.observe(element);
		return () => observerResize.disconnect();
	}, [isFill]);

	const view = viewGiven ?? viewOwn;
	const viewSet = (next) => {
		if (onViewChange) {
			onViewChange(next);
			return;
		}
		viewOwnSet(next);
		viewWrite(tableId, next);
	};
	const columnAllList = onRowMenu ? [...columnList, COLUMN_MENU] : columnList;
	const columnIdList = columnAllList.map((column) => column.id);
	const order = [...view.order.filter((id) => columnIdList.includes(id)), ...columnIdList.filter((id) => !view.order.includes(id))];
	const rowById = new Map(rowList.map((row) => [String(rowIdGet(row)), row]));
	const columnById = new Map(columnAllList.map((column) => [column.id, column]));
	const cellRender = (row, colId) => {
		if (colId === COLUMN_MENU.id) return <RowMenuButton onOpen={(point) => onRowMenu(row, point)} />;
		return columnById.get(colId)?.render?.(row) ?? null;
	};
	// rows of one height: the head and the rows it shows, and the border of the frame
	const heightRows = (Math.max(1, Math.min(rowList.length, rowCountMax)) + 1) * rowHeight;
	const bodyHeight = isFill ? heightFill : heightRows;
	const folderData = {
		columns: Object.fromEntries(columnAllList.map((column) => [column.id, { data: column.label, align: column.align ?? 'left' }])),
		colsOrder: order,
		rows: [...rowById.keys()].map((id) => ({ id, data: {} })),
		rowIdsSelected: rowIdChosen && rowById.has(String(rowIdChosen)) ? [String(rowIdChosen)] : [],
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
		compBodyByColId: docTableCellCompGet,
		colResizeDragMode: 'preview',
		isContextMenuBuiltInDisabled: true,
	};
	const onEvent = async (eventType, eventData) => {
		const row = eventData?.rowId !== undefined ? rowById.get(String(eventData.rowId)) : undefined;
		if (eventType === 'colResize' && eventData?.colWidthByIdNext) viewSet({ ...view, widthById: { ...view.widthById, ...eventData.colWidthByIdNext } });
		else if (eventType === 'colReorder' && eventData?.colsOrderNext) viewSet({ ...view, order: eventData.colsOrderNext });
		else if (eventType === 'rowClick' && row && onRowClick) onRowClick(row);
		else if (eventType === 'rowContextMenu' && row && onRowMenu) {
			eventData.event?.preventDefault?.();
			onRowMenu(row, { x: eventData.event?.clientX ?? 0, y: eventData.event?.clientY ?? 0 });
		}
		return { code: 0 };
	};
	const classList = ['doc-table', isFill ? 'is-fill' : 'is-rows', onRowClick ? 'is-clickable' : '', className].filter(Boolean);
	return (
		<div ref={wrapRef} className={classList.join(' ')} style={isFill ? undefined : { '--doc-table-row-height': `${rowHeight}px` }}>
			{bodyHeight > 0 ? <FolderView data={folderData} config={folderConfig} onEvent={onEvent} /> : null}
			{rowList.length === 0 && emptyText ? <div className="doc-table-empty">{emptyText}</div> : null}
		</div>
	);
});

// one cell component for every column: it draws what the caller says of its row
const DocTableCell = observer(function DocTableCell({ data, colId }) {
	if (!data?.row) return null;
	return data.cellRender(data.row, colId) ?? null;
});
const docTableCellCompGet = () => DocTableCell;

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
