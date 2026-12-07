import { observer } from 'mobx-react-lite';
import { LoaderCircle } from 'lucide-react';
import { DocTable } from '../../../../main/comp-doc/kit/DocTable.jsx';

// The table of a place of a console, and the small pieces its cells are made of. The table is the
// table of the page (DocTable: FolderView of react-comp-misc, columns resized and moved, the head
// staying on top while the rows scroll, in the look of the page): this file only says what a place
// gives it, and keeps its widths and the order of its columns in the store of the console.
//
//   <RemoteTable store tableId columnList rowList onRowClick onRowMenu emptyText />
//     store        the store of the console: it keeps the widths and the order of the columns
//     columnList   [{ id, label, width, minWidth?, align?, render(row) }]
//     rowList      the rows, each with an id (rowIdGet when it is not row.id)
//     onRowClick   what a click on a row does: the main thing of the row (enter it, open it)
//     onRowMenu    (row, point) the menu of a row: its ⋯ button and a right click
//     emptyText    what is said when there are no rows
//     isFill       false: as high as its rows, up to rowCountMax of them (a short list above the
//                  table of a place: the kinds of things made there), the rest scrolled inside
//     rowIdChosen  the row lit
//
// It fills the height its place gives it (a place of a console is as high as its window or its
// block allows, and only the rows scroll), measured before the browser paints. Its class
// doc-console-table is what a console says of its place (its height in a box of its own).

export const RemoteTable = observer(function RemoteTable({ store, tableId, columnList, rowList, rowIdGet = (row) => row.id, onRowClick, onRowMenu, emptyText = '', isFill = true, rowCountMax, rowIdChosen }) {
	const view = store.tableViewGet(tableId);
	const onViewChange = (next) => {
		if (next.widthById !== view.widthById) store.tableWidthSet(tableId, next.widthById);
		if (next.order !== view.order) store.tableOrderSet(tableId, next.order);
	};
	return (
		<DocTable
			tableId={tableId} columnList={columnList} rowList={rowList} rowIdGet={rowIdGet} onRowClick={onRowClick} onRowMenu={onRowMenu} emptyText={emptyText}
			isFill={isFill} rowCountMax={rowCountMax} rowIdChosen={rowIdChosen} className="doc-console-table" view={view} onViewChange={onViewChange}
		/>
	);
});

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
