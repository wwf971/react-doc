import { useContext, useEffect, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { EdgeLabelRenderer, useReactFlow } from '@xyflow/react';
import { legendKeyClassOf } from './CardLegendData.js';
import { Lock, LockOpen, Plus, Trash2 } from '../../../../main/frontend/UICommon.js';
import { StoreContext } from '../../../../main/frontend/src/store/context.js';
import { useCell } from '../../../../main/comp-doc/cell/use-cell.js';
import { CellField } from '../../../../main/comp-doc/cell/CellField.jsx';
import { CellValue } from '../../../../main/comp-doc/cell/CellValue.jsx';
import { EditButtonGroup } from '../../../../main/comp-doc/edit/EditButtonGroup.jsx';
import { cardIconToken } from './CardIconToken.jsx';
import { selectKeyOfConnection } from './DiagramSelect.js';
import { labelTransformOf } from './DiagramRoute.js';
import { EdgeLabelCard, labelCardClassOf, labelCardToneOf, labelIsCard } from './EdgeLabelCard.jsx';

// The label of a line on the canvas (card-diagram-impl.md#the-label-of-a-line), html over the lines at
// its place along the line (point, in the coordinates of the diagram), the same drawing read and
// edited: its words in a box with a solid edge.
//
// A line has a label or has none, and a label may have no words; the two states are kept apart:
//   read                  the words, if any (a label without words draws nothing)
//   edited, a label       its words typed where they stand, a cell of the cell editing kit (words and
//                         icons, /icon; no styles of words yet, as every label of a canvas): a click
//                         opens them and makes the line what is selected; Enter or a click elsewhere
//                         keeps them, Escape puts them back. Emptied, the label stays, an empty box
//   edited, a label dragged   it slides along its line, following the pointer to the nearest place
//                         of the line (a part of its length to a hundredth, a thousandth with Shift);
//                         dropped, its position is set there (label.isPositionSet), one step, and no
//                         arranger moves it any more. Nothing else is drawn anew while it slides
//   edited, the line selected, no label    a + where its label would stand: an empty label, open
//   edited, the line selected              above its label, the floating group of the edit layer:
//                         whether its position is set (pressed) or free (an arranger may place it),
//                         a click switching it (set: where it stands now), and the button taking the
//                         label away (the line keeps none)
// A right-click on it is a right-click on the line (its menu adds or takes away the label, frees its
// position). Nothing of it is typed or moved where the structure of the draft is given.
//
// Its words run along the line where it stands when the label says so (label.orientation: along; the
// point carries the angle): read so, and edited so until the line is selected, its words opened or
// it is dragged, when they stand level to be typed and moved.
//
// props: { connectionId, connection (normalized: label, hasLabel), point ({ x, y, angle? }), editor, config, isSelected,
//   searchState, labelPartGet() (its part of the line drawn now), labelPlaceOf(point, step) ({ part,
//   point } of the line nearest to a point of the diagram) }
export const DiagramEdgeLabel = observer(function DiagramEdgeLabel({ connectionId, connection, point, editor, config, isSelected, searchState, labelPartGet, labelPlaceOf }) {
	const store = editor?.store;
	const isEditable = Boolean(editor) && !editor.isLocked && !store.isStructureFixed;
	// edited: the draft as it is (a word typed reaches the line after a pause, the label at once)
	const raw = isEditable ? store.connectionGet(connectionId) : null;
	const hasLabel = isEditable ? raw?.label != null : connection.hasLabel;
	const text = isEditable ? String(raw?.label?.text ?? '') : connection.label?.text ?? '';
	// a line of a kind a legend shows or hides (legendKey): its label hidden with it
	const legendClass = legendKeyClassOf(connection?.legendKey);
	if (!point) return null;
	// drawn as a card label (its icon, a line under its words: EdgeLabelCard.jsx), read and edited alike
	const look = isEditable ? raw?.label : connection.label;
	if (!isEditable) return text ? <EdgeLabelRenderer><DiagramEdgeLabelRead connectionId={connectionId} text={text} look={look} point={point} config={config} searchState={searchState} isSelected={isSelected} legendClass={legendClass} /></EdgeLabelRenderer> : null;
	if (!hasLabel && !isSelected) return null;
	return <EdgeLabelRenderer><DiagramEdgeLabelEdit connectionId={connectionId} look={look} legendClass={legendClass} hasLabel={hasLabel} isPositionSet={raw?.label?.isPositionSet === true} text={text} point={point} editor={editor} config={config} isSelected={isSelected} searchState={searchState} labelPartGet={labelPartGet} labelPlaceOf={labelPlaceOf} /></EdgeLabelRenderer>;
});

const placeStyleOf = point => ({ transform: `translate(${point.x}px, ${point.y}px)` });
// how far the pointer goes before a press on a label is a drag (else it is a click: its words open)
const DRAG_THRESHOLD = 4;

// a label on a canvas is words and icons: the cards' own icon kind, no kind of the page, no styles
function useLabelCell(config) {
	return useCell({ tokenList: [cardIconToken], tokenIdList: [], isStyled: false, config });
}

const DiagramEdgeLabelRead = observer(function DiagramEdgeLabelRead({ connectionId, text, look, point, config, searchState, isSelected, legendClass = '' }) {
	const cell = useLabelCell(config);
	const words = <span className="doc-vis-edge-label-text"><CellValue cell={cell} text={text} /></span>;
	return <div className={`doc-vis-edge-label-at${legendClass ? ` ${legendClass}` : ''}`} style={placeStyleOf(point)}>
		<div className={`doc-vis-edge-label${isSelected ? ' is-selected' : ''}${labelCardClassOf(look)}`} data-tone={labelCardToneOf(look)} data-edge-id={connectionId} data-search={searchState ?? undefined} style={point.angle ? { transform: labelTransformOf(point.angle) } : undefined}>
			{labelIsCard(look) ? <EdgeLabelCard label={look}>{words}</EdgeLabelCard> : words}
		</div>
	</div>;
});

const DiagramEdgeLabelEdit = observer(function DiagramEdgeLabelEdit({ connectionId, look, legendClass = '', hasLabel, isPositionSet, text, point, editor, config, isSelected, searchState, labelPartGet, labelPlaceOf }) {
	const cell = useLabelCell(config);
	const cellStore = useContext(StoreContext)?.cellStore;
	const { screenToFlowPosition } = useReactFlow();
	const { store } = editor;
	const fieldKey = `diagram-line-label:${connectionId}`;
	// a drag along the line: where the label is drawn meanwhile ({ part, point, isDropped }); written
	// when it is dropped. pressRef: the press that may become a drag; a click ending a drag opens nothing
	const [drag, dragSet] = useState(null);
	const pressRef = useRef(null);
	const isClickTakenRef = useRef(false);
	// dropped, it is drawn where it was dropped until the line draws it there (or the drop was refused)
	useEffect(() => { if (drag?.isDropped) dragSet(null); }, [point]); // eslint-disable-line react-hooks/exhaustive-deps
	useEffect(() => {
		if (!drag?.isDropped) return undefined;
		const timer = setTimeout(() => dragSet(null), 400);
		return () => clearTimeout(timer);
	}, [drag]);
	// working on its label selects the line, as working in a card selects the card
	const select = () => { if (store.selection?.connectionId !== connectionId || store.selection?.nodeId) editor.selectConnection(connectionId); };
	const contextOpen = (event) => {
		if (editor.contextOpen?.({ kind: 'line', connectionId, position: screenToFlowPosition({ x: event.clientX, y: event.clientY }) })) { event.preventDefault(); event.stopPropagation(); }
	};
	if (!hasLabel) {
		return <div className={`doc-vis-edge-label-at is-selected${legendClass ? ` ${legendClass}` : ''}`} style={placeStyleOf(point)}>
			<button type="button" className="doc-vis-edge-label-add nodrag nopan" title="Add a label to the line, its words typed here" aria-label="Add a label"
				onPointerDown={event => event.stopPropagation()}
				onClick={(event) => { event.stopPropagation(); if (editor.lineLabelAdd) editor.lineLabelAdd(connectionId); else { editor.change(() => store.connectionLabelAdd(connectionId)); cellStore?.fieldOpen(fieldKey, ''); } }}>
				<Plus size={11} aria-hidden="true" /><span>Label</span>
			</button>
		</div>;
	}
	const commit = words => editor.change(() => store.connectionSet(connectionId, 'label', words));
	const isOpen = Boolean(cellStore?.fieldIsOpen?.(fieldKey));
	// a press on the label while its words are not open: a click types them, a drag slides it
	const pressHandlers = isOpen || !labelPlaceOf ? {} : {
		onPointerDown: (event) => {
			if (event.button !== 0) return;
			pressRef.current = { x: event.clientX, y: event.clientY, pointerId: event.pointerId, element: event.currentTarget, isDragging: false, part: null };
		},
		onPointerMove: (event) => {
			const press = pressRef.current;
			if (!press) return;
			if (!press.isDragging) {
				if (Math.hypot(event.clientX - press.x, event.clientY - press.y) < DRAG_THRESHOLD) return;
				press.isDragging = true;
				press.element.setPointerCapture?.(press.pointerId);
				window.getSelection?.()?.removeAllRanges();
				select();
			}
			const step = event.shiftKey ? 0.001 : 0.01;
			const place = labelPlaceOf(screenToFlowPosition({ x: event.clientX, y: event.clientY }), step);
			if (!place) return;
			press.part = place.part;
			dragSet({ ...place, step, isDropped: false });
		},
		onPointerUp: () => {
			const press = pressRef.current;
			pressRef.current = null;
			if (!press?.isDragging) return;
			isClickTakenRef.current = true;
			setTimeout(() => { isClickTakenRef.current = false; }, 0);
			let isChanged = false;
			if (press.part !== null) editor.change(() => { isChanged = store.connectionLabelPositionSet(connectionId, press.part); });
			if (isChanged) dragSet(previous => (previous ? { ...previous, isDropped: true } : null));
			else dragSet(null);
		},
		onPointerCancel: () => { pressRef.current = null; dragSet(null); },
	};
	const clickCapture = (event) => {
		// the click ending a drag opens nothing
		if (isClickTakenRef.current) { isClickTakenRef.current = false; event.stopPropagation(); event.preventDefault(); return; }
		// with Shift or Ctrl/⌘: the line in or out of what is selected, its words not opened (card-diagram-impl.md#selecting-many)
		if (!isOpen && (event.shiftKey || event.ctrlKey || event.metaKey) && editor.selectToggle) { event.stopPropagation(); event.preventDefault(); editor.selectToggle(selectKeyOfConnection(connectionId)); return; }
		select();
	};
	const positionToggle = isPositionSet
		? { id: 'position', Icon: Lock, isPressed: true, title: 'Its position is set: arrangers leave it. Click to free it (an arranger may place it)', act: () => editor.change(() => store.connectionLabelPositionFree(connectionId)) }
		: { id: 'position', Icon: LockOpen, isPressed: false, title: 'Its position is free: an arranger may place it. Click to set it where it stands (or drag the label along the line)', act: () => editor.change(() => store.connectionLabelPositionSet(connectionId, labelPartGet?.() ?? 0.5)) };
	const pointDrawn = drag ? drag.point : point;
	return <div className={`doc-vis-edge-label-at${isSelected || drag ? ' is-selected' : ''}${legendClass ? ` ${legendClass}` : ''}`} style={placeStyleOf(pointDrawn)}>
		<div className={`doc-vis-edge-label is-editable nodrag nopan${text ? '' : ' is-empty'}${isSelected ? ' is-selected' : ''}${drag && !drag.isDropped ? ' is-dragged' : ''}${labelCardClassOf(look)}`} data-tone={labelCardToneOf(look)} data-edge-id={connectionId} data-search={searchState ?? undefined}
			style={point.angle && !isSelected && !isOpen && !drag ? { transform: labelTransformOf(point.angle) } : undefined}
			title={isOpen ? undefined : 'Click to type its words; drag it along the line to set its position'}
			onClickCapture={clickCapture} onContextMenu={contextOpen} {...pressHandlers}>
			{labelIsCard(look)
				? <EdgeLabelCard label={look}><CellField as="span" className="doc-vis-edge-label-text" cell={cell} value={text} isEditable onCommit={commit} fieldKey={fieldKey} ariaLabel="The label of the line" placeholder="Label" /></EdgeLabelCard>
				: <CellField as="span" className="doc-vis-edge-label-text" cell={cell} value={text} isEditable onCommit={commit} fieldKey={fieldKey} ariaLabel="The label of the line" placeholder="Label" />}
			{isSelected && !(drag && !drag.isDropped) ? <EditButtonGroup className="doc-vis-edge-label-bar nodrag nopan" ariaLabel="Label"
				actionList={[positionToggle, { id: 'remove', Icon: Trash2, title: 'Remove the label: the line keeps none (emptied, a label stays)', isDanger: true, act: () => editor.change(() => store.connectionLabelRemove(connectionId)) }]} /> : null}
			{drag && !drag.isDropped ? <span className="doc-vis-edge-label-part" role="status">{drag.part.toFixed(drag.step < 0.01 ? 3 : 2)}</span> : null}
		</div>
	</div>;
});
