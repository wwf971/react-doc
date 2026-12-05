import { useEffect, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { NodeResizeControl, ViewportPortal, useInternalNode, useUpdateNodeInternals } from '@xyflow/react';

// The resize handles of the node selected in the editor (card-diagram-impl.md#resizing), drawn from
// its policy (DiagramNodeResize.js nodeResizePolicyOf: which axes, which handles, what each does, why
// one is greyed out), on the frame that marks the selection, which is the box of the node itself
// (DiagramVisualEdit.css: data-selected); drawn by DiagramNode beside the content of the card, never
// inside it, so nothing of them is scrolled or clipped by the card. At the size of the screen whatever
// the zoom.
//
//   a corner     a circle at each corner, always. Both dimensions: the ratio of the box kept or not,
//                Shift held swapping the two, also in the middle of a drag (the component config key
//                DiagramResizeCorner: ratio, the default, or free); one where the other is not resized
//                (drawn at its corner, acting as the side of that axis, so the place never moves along
//                the other); greyed out where none is
//   a bar        a pill a little outside the middle of an edge, along it: one dimension. A pair per
//                axis resized (left and right: the width; top and bottom: the height), none for an
//                axis that is not. A double click on a bar of a size given lets it go (onAxisFollow),
//                where the kind has the mode without it
//   greyed out   a handle that cannot act (nothing to resize, the diagram not changed here, a node
//                locked in place whose place it would move): drawn grey, cursor not-allowed, the reason
//                as its title; it starts nothing, neither a resize nor a drag of the node
//
//   live, drop   how the box follows the handle (mode, DiagramNodeResize.js nodeResizeModeOf): live, React
//                Flow resizing the node as the pointer moves; drop, the node left as it is while an outline
//                of the box to be stands over it, its size said beside it, and the box written once when the
//                pointer is let go (React Flow told not to resize: shouldResize, what it would have made kept)
//
// They stand in a layer over every node (DiagramResizeLayer: the viewport portal of React Flow, a box
// following the node's place and size), never in the node itself: a bar outside the edge would else lie
// under the cards around it, which are drawn after it, and could not be taken.
//
// An axis given a size by a handle (givable: its box follows what it holds there now) is written only
// when the drag changed it; a press that changes nothing gives nothing. A resize handle is never a
// node handle (where a line attaches): the bars stand outside the edges, clear of the node handles at
// their middles. The box is written when the pointer goes up, as one step, only the axes that change
// and the place only when it moved (editor.nodeResize: a feature placing the node writes it its own
// way); while the drag lasts, the editor's interaction is a resize (the edit card hides).
//
// The node is measured again once the resize is over and the node is drawn at its new box. React Flow
// ends a resize by giving the node, as its measured size, the box the handle made, and a box following
// what it holds along an axis the handle did not set (a picture's height following its width) is drawn
// otherwise; the node then draws no other box, so nothing would measure it again, and every thing
// placed by its measured size (this layer, the handles of its lines, what takes it in) would keep a box
// it no longer has.
const RESIZE_BAR_WORD = { width: 'width', height: 'height' };

export const DiagramResizeHandles = observer(function DiagramResizeHandles({ nodeId, editor, policy, onAxisFollow, sizeMin = {}, cornerMode = 'ratio', mode = 'live' }) {
	const isShift = useShiftHeld();
	const isRatioKept = (cornerMode === 'free') === isShift;
	const startRef = useRef(null);
	// the node measured again as drawn, after React Flow gave it the box of the handle (above): two
	// frames on, so the box it was given and the change written are drawn first
	const nodeInternalsUpdate = useUpdateNodeInternals();
	const measureAgain = () => requestAnimationFrame(() => requestAnimationFrame(() => nodeInternalsUpdate(nodeId)));
	// drop: the box the pointer would make, drawn as an outline, written when it is let go
	const isDrop = mode === 'drop';
	const [preview, previewSet] = useState(null);
	const previewRef = useRef(null);
	// what a handle changes: its axes; an axis given a size by it is written only when it changed
	const handlersOf = axisList => ({
		minWidth: sizeMin.width ?? 12, minHeight: sizeMin.height ?? 12,
		onResizeStart: (_event, params) => {
			startRef.current = params;
			previewRef.current = null;
			editor.store.interactionSet({ type: 'resize', nodeId });
		},
		...(isDrop ? {
			shouldResize: (_event, params) => {
				previewRef.current = params;
				previewSet({ start: startRef.current, box: params });
				return false;
			},
		} : {}),
		onResizeEnd: (_event, paramsLive) => {
			const start = startRef.current;
			// drop: what the pointer made is the outline's, the node never changed
			const params = isDrop ? previewRef.current : paramsLive;
			previewRef.current = null;
			previewSet(null);
			editor.store.interactionSet(null);
			measureAgain();
			if (!params) return;
			const isMoved = !start || Math.abs(params.x - start.x) > 0.5 || Math.abs(params.y - start.y) > 0.5;
			const axisWritten = axisList.filter(axis => policy.axis[axis].state === 'given' || !start || Math.abs(params[axis] - start[axis]) >= 0.5);
			if (axisWritten.length && (!isDrop || isMoved || axisWritten.some(axis => Math.abs(params[axis] - start[axis]) >= 0.5))) editor.nodeResize(nodeId, { x: params.x, y: params.y, width: params.width, height: params.height, isMoved, axisList: axisWritten });
		},
	});
	const cornerTitleOf = (corner) => {
		if (corner.isDisabled) return corner.reason;
		if (corner.axisList.length === 1) return `Drag: its ${RESIZE_BAR_WORD[corner.axisList[0]]}${policy.axis[corner.axisList[0]].state === 'givable' ? ', given a size' : ''}`;
		const isGiving = corner.axisList.some(axis => policy.axis[axis].state === 'givable');
		return `Drag: its width and its height${isGiving ? ', given a size' : ''} (${cornerMode === 'free' ? 'Shift keeps their ratio' : 'their ratio kept; Shift reshapes it'})`;
	};
	const barTitleOf = (bar) => {
		if (bar.isDisabled) return bar.reason;
		if (bar.isGiving) return `Drag: give it a ${RESIZE_BAR_WORD[bar.axis]} (it follows what it holds now)`;
		return `Drag: its ${RESIZE_BAR_WORD[bar.axis]}${bar.modeFollow ? `. Double-click: its ${RESIZE_BAR_WORD[bar.axis]} follows what it holds again` : ''}`;
	};
	// a handle that cannot act: drawn where it would stand, starting nothing: the pointer pressed on it
	// is kept by it (pointer capture), so letting go elsewhere clicks nothing there (the canvas would
	// let go of the node)
	const disabledOf = (key, className, cursor, title) => (
		<span key={key} className={`react-flow__resize-control handle nodrag nopan ${className} is-disabled`} style={{ cursor }} title={title} aria-disabled="true"
			onPointerDown={(event) => { event.stopPropagation(); event.currentTarget.setPointerCapture?.(event.pointerId); }}
			onClick={(event) => event.stopPropagation()} onDoubleClick={(event) => event.stopPropagation()} />
	);
	return <>
		{preview?.start ? (
			// the box to be, over the node as it is (its place and size in the units of the node)
			<div className="doc-vis-resize-preview nodrag nopan" aria-hidden="true"
				style={{ left: preview.box.x - preview.start.x, top: preview.box.y - preview.start.y, width: preview.box.width, height: preview.box.height }}>
				<span className="doc-vis-resize-preview-size">{Math.round(preview.box.width)} × {Math.round(preview.box.height)}</span>
			</div>
		) : null}
		{policy.barList.map((bar) => {
			const className = `${bar.position} doc-vis-resize-handle is-bar${bar.isGiving ? ' is-giving' : ''}`;
			if (bar.isDisabled) return disabledOf(`bar-${bar.position}`, className, bar.cursor, barTitleOf(bar));
			return (
				<NodeResizeControl key={`bar-${bar.position}`} nodeId={nodeId} position={bar.position} resizeDirection={bar.axis === 'width' ? 'horizontal' : 'vertical'} autoScale={false}
					className="doc-vis-resize-handle is-bar" style={{ cursor: bar.cursor }} {...handlersOf([bar.axis])}>
					<span className={`doc-vis-resize-hit${bar.isGiving ? ' is-giving' : ''}`} title={barTitleOf(bar)}
						onDoubleClick={bar.modeFollow && onAxisFollow ? (event) => { event.stopPropagation(); onAxisFollow(bar.axis, bar.modeFollow); } : undefined} />
				</NodeResizeControl>
			);
		})}
		{policy.cornerList.map((corner) => {
			const [vertical, horizontal] = corner.position.split('-');
			if (corner.isDisabled) return disabledOf(`corner-${corner.position}`, `${vertical} ${horizontal} doc-vis-resize-handle is-corner`, corner.cursor, cornerTitleOf(corner));
			const hit = <span className="doc-vis-resize-hit" title={cornerTitleOf(corner)} />;
			if (corner.axisList.length === 2) {
				return (
					<NodeResizeControl key={`corner-${corner.position}`} nodeId={nodeId} position={corner.position} keepAspectRatio={isRatioKept} autoScale={false}
						className="doc-vis-resize-handle is-corner" style={{ cursor: corner.cursor }} {...handlersOf(corner.axisList)}>{hit}</NodeResizeControl>
				);
			}
			// one axis: the side of that axis, drawn at its corner (a corner control would move the place
			// along the other axis)
			const isWidth = corner.axisList[0] === 'width';
			return (
				<NodeResizeControl key={`corner-${corner.position}`} nodeId={nodeId} position={isWidth ? horizontal : vertical} resizeDirection={isWidth ? 'horizontal' : 'vertical'} autoScale={false}
					className={`doc-vis-resize-handle is-corner is-at-${isWidth ? vertical : horizontal}`} style={{ cursor: corner.cursor }} {...handlersOf(corner.axisList)}>{hit}</NodeResizeControl>
			);
		})}
	</>;
});

// the layer of the handles of a node: over every node of the canvas (the viewport portal), a box at the
// place and the size React Flow has the node at now (while it is dragged or resized live too), the
// handles in it placed as on the node itself
export const DiagramResizeLayer = observer(function DiagramResizeLayer(props) {
	const internal = useInternalNode(props.nodeId);
	const width = internal?.measured?.width ?? internal?.width;
	const height = internal?.measured?.height ?? internal?.height;
	if (!internal || !width || !height) return null;
	const { x, y } = internal.internals.positionAbsolute;
	return (
		<ViewportPortal>
			<div className="doc-vis-resize-layer" style={{ transform: `translate(${x}px, ${y}px)`, width, height }}>
				<DiagramResizeHandles {...props} />
			</div>
		</ViewportPortal>
	);
});

// whether Shift is held: from the keys, and from the pointer as it moves (Shift pressed before the
// window had the focus); let go when the window loses it
function useShiftHeld() {
	const [isShift, isShiftSet] = useState(false);
	useEffect(() => {
		const take = event => isShiftSet(Boolean(event.shiftKey));
		const release = () => isShiftSet(false);
		window.addEventListener('keydown', take, true);
		window.addEventListener('keyup', take, true);
		window.addEventListener('pointermove', take, true);
		window.addEventListener('blur', release);
		return () => {
			window.removeEventListener('keydown', take, true);
			window.removeEventListener('keyup', take, true);
			window.removeEventListener('pointermove', take, true);
			window.removeEventListener('blur', release);
		};
	}, []);
	return isShift;
}
