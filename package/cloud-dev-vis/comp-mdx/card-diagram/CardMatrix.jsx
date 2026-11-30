import { useMemo } from 'react';
import { observer } from 'mobx-react-lite';
import { CARD_MATRIX_CELL_SIZE, CARD_MATRIX_ROW_HEAD_WIDTH, cardMatrixBandOf, cardMatrixCellOf } from './CardMatrixData.js';

// data-switch-link: what a click on this part of a card opens, on a canvas that switches
// scenes (card-diagram-flexible-switch.md). this card knows nothing of that layer.
const linkPropsOf = (item) => (item.link ? { 'data-switch-link': item.link } : {});
// the shading of a band (a cross where a row and a column of one band meet), and the line before a group
const bandPropsOf = (band) => (band ? { 'data-band': band.tone, ...(band.isCross ? { 'data-band-cross': '' } : {}) } : {});
const groupClassOf = (item) => (item.isGroupStart ? ' is-group-start' : '');

// a cell where a row meets itself (isLoop: a table looking itself up): a small arrow going round the dot,
// in the cell, never past its edges
function MatrixLoop() {
	return (
		<svg className="doc-card-matrix-loop" viewBox="0 0 20 20" aria-hidden="true">
			<path d="M13.5 3.94 A7 7 0 1 1 7.6 3.42" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
			<path d="M10.2 2.5 L7.0 6.0 L6.6 1.1 Z" fill="currentColor" />
		</svg>
	);
}

export const CardMatrix = observer(function CardMatrix({ node, nodeId }) {
	const { data } = node;
	const rowList = data.rowList ?? [];
	const columnList = data.columnList ?? [];
	const cellOf = useMemo(() => cardMatrixCellOf(data), [data]);
	const cellSize = data.cellSize ?? CARD_MATRIX_CELL_SIZE;
	const style = { '--doc-card-matrix-cell': `${cellSize}px`, '--doc-card-matrix-row-head': `${data.rowHeadWidth ?? CARD_MATRIX_ROW_HEAD_WIDTH}px` };
	return (
		<div data-node-id={nodeId} data-tone={data.tone || 'blue'} className={`doc-er-table doc-card-matrix is-head-${data.columnHeadDirection ?? 'vertical'}`} style={style}>
			{data.title ? (
				<div className="doc-er-table-title">
					<span className="doc-er-table-title-name">{data.title}</span>
					{data.subtitle ? <span className="doc-er-table-title-logical">{data.subtitle}</span> : null}
				</div>
			) : null}
			<div className="doc-card-matrix-body">
			<table className="doc-card-matrix-table">
				<colgroup>
					<col className="doc-card-matrix-col-head" />
					{columnList.map((column) => <col key={column.id} className="doc-card-matrix-col" />)}
				</colgroup>
				<thead>
					<tr>
						<th scope="col" className="doc-card-matrix-corner">
							{data.columnAxisLabel ? <span className="doc-card-matrix-axis is-column">{data.columnAxisLabel} →</span> : null}
							{data.rowAxisLabel ? <span className="doc-card-matrix-axis is-row">{data.rowAxisLabel} ↓</span> : null}
						</th>
						{columnList.map((column) => (
							<th key={column.id} scope="col" data-tone={column.tone || undefined} title={column.title ?? column.label} className={`doc-card-matrix-column${column.link ? ' is-link' : ''}${groupClassOf(column)}`} {...bandPropsOf(cardMatrixBandOf(null, column))} {...linkPropsOf(column)}>
								<span>{column.label}</span>
							</th>
						))}
					</tr>
				</thead>
				<tbody>
					{rowList.map((row) => (
						<tr key={row.id} className={row.isGroupStart ? 'is-group-start' : undefined}>
							<th scope="row" data-tone={row.tone || undefined} title={row.title ?? row.label} className={`doc-card-matrix-row${row.link ? ' is-link' : ''}`} {...bandPropsOf(cardMatrixBandOf(row, null))} {...linkPropsOf(row)}>{row.label}</th>
							{columnList.map((column) => {
								const cell = cellOf(row.id, column.id);
								return (
									<td key={column.id} title={cell?.title} data-tone={cell?.tone || undefined} className={`doc-card-matrix-cell${data.isDiagonalMarked && row.id === column.id ? ' is-diagonal' : ''}${cell?.isLoop ? ' is-loop' : ''}${cell?.link ? ' is-link' : ''}${groupClassOf(column)}`} {...bandPropsOf(cardMatrixBandOf(row, column))} {...(cell ? linkPropsOf(cell) : {})}>
										{cell?.isLoop ? <MatrixLoop /> : null}
										{cell ? <span className="doc-card-matrix-dot" /> : null}
										{cell?.mark !== undefined ? <span className="doc-card-matrix-mark">{cell.mark}</span> : null}
									</td>
								);
							})}
						</tr>
					))}
				</tbody>
			</table>
			</div>
		</div>
	);
});
