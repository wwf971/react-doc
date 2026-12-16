import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { BaseEdge, Handle, Position, ViewportPortal, getBezierPath, getSmoothStepPath, getStraightPath, useUpdateNodeInternals } from '@xyflow/react';
import { RegisteredComp } from '../../../../main/comp-doc/registry/RegisteredComp.jsx';
import { DiagramCreatePanel } from './DiagramCreatePanel.jsx';
import { cardSchemaGet } from './TableCardSchema.js';
import { anchorPointOnOutline, endpointIsDangling, handleAnchorDrawnOf } from './DiagramERData.js';
import { labelLengthOf, pathLabelPlaceOf, routeIsEmpty, routeResolve, routeTypeHasAnchors } from './DiagramRoute.js';
import { DiagramRouteControls } from './DiagramRouteControls.jsx';
import { AnchoredPopover } from '../../../../main/comp-doc/popup/AnchoredPopover.jsx';
import { CARD_FOOTER_ANCHOR } from './TableCardSchema.js';
import { cardFooterIsShown } from './TableCardData.js';
import { nodeStyleVarsOf } from './DiagramNodeStyle.js';
import { DiagramResizeLayer } from './DiagramResizeHandles.jsx';
import { nodeResizeModeOf, nodeResizePolicyOf } from './DiagramNodeResize.js';
import { useNodeOverflowWatch } from './DiagramNodeOverflow.js';
import { nodeTakeMarkText } from './DiagramNodeTake.js';
import { DiagramNodePendingMark } from './DiagramNodePendingMark.jsx';
import { DiagramEdgeLabel } from './DiagramEdgeLabel.jsx';
import { HANDLE_OFFSET_STEP, HANDLE_OFFSET_STEP_FINE, handleListOf, handleOffsetFreeOf, handlePlaceOfPoint } from './DiagramNodeHandle.js';
import { SELECT_GESTURE_LIST, selectKeyOfConnection, selectKeyOfNode } from './DiagramSelect.js';

// a click with Shift or Ctrl/⌘ puts a thing in or out of what is selected (card-diagram-impl.md#selecting-many),
// except in a text being typed, where it is the text's (a range of words)
const isClickToggle = event => (event.shiftKey || event.ctrlKey || event.metaKey) && !(event.target?.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target?.tagName));

// what every node and edge of a canvas shares: the component config, the
// node registry of the component (registry, node-registry.js: the card of
// each node type), the editor of the visual edit mode (undefined while reading), the measurement
// callback of the canvas store, and the geometry every edge reports as it
// draws (edgeGeometry: id -> { sourceX, sourceY, targetX, targetY,
// sourcePosition, targetPosition, midX, midY, d }), which the editor uses to
// place the edit card of a line, to draw a line being detached, and to find
// lines lying on top of each other
export const DiagramRenderContext = createContext({});

// search (card-diagram-impl.md#search): DiagramRenderContext.search is the search of the canvas
// (DiagramSearchStore), absent where nothing searches; the marks of a card and of its parts are
// read from it here
// the scene a card is drawn in, for its marks: '' in a diagram of one scene; the switch layer
// gives the path of the scene focused on the canvas, and of each scene drawn inside a card.
// a value, or a function read while rendering (an observable path)
export const DiagramSearchPathContext = createContext('');

// how a node (and its parts) is marked: 'match', 'current' or null. read in an observer
export function useDiagramSearchMark(nodeId) {
	const { search } = useContext(DiagramRenderContext);
	const pathValue = useContext(DiagramSearchPathContext);
	const path = typeof pathValue === 'function' ? pathValue() : pathValue;
	return {
		state: search?.stateOf(path, nodeId) ?? null,
		partStateOf: (partId) => search?.stateOf(path, nodeId, partId) ?? null,
		lineStateOf: (connectionId) => search?.lineStateOf(path, connectionId) ?? null,
	};
}

const positions = { left: Position.Left, right: Position.Right, top: Position.Top, bottom: Position.Bottom };

// the node component React Flow renders, around the card. while a node is
// dragged React Flow renders it every frame with its new position; the
// card inside is given the same props (node, anchorRef, visualization keep
// their identity), so it is not rendered again, and the other nodes are
// not touched at all (DiagramERStore: nodeList keeps their identity)
export const DiagramNode = observer(function DiagramNode({ id, data }) {
	const { node } = data;
	const { config = {}, registry, measurementSet, editor, canvasStore } = useContext(DiagramRenderContext);
	const root = useRef(null);
	// the box scrolls only what its card really holds beyond it (DiagramNodeOverflow.js)
	const contentRef = useRef(null);
	useNodeOverflowWatch(contentRef);
	const searchMark = useDiagramSearchMark(id);
	const anchors = useRef(new Map());
	const refs = useRef(new Map());
	const measureCurrent = useRef(() => {});
	const [geometry, geometrySet] = useState({ handles: [], missing: [] });
	// a handle being dragged in the mode of the node's handles: where it is drawn meanwhile ({ handleId,
	// side, offset, left, top, isDropped }); written when it is dropped (editor.handleMove)
	const [handleDrag, handleDragSet] = useState(null);
	const handlePressRef = useRef(null);
	const updateNodeInternals = useUpdateNodeInternals();
	const anchorRef = useCallback(anchorId => {
		if (!refs.current.has(anchorId)) refs.current.set(anchorId, element => {
			if (element) anchors.current.set(anchorId, element);
			else anchors.current.delete(anchorId);
			measureCurrent.current();
		});
		return refs.current.get(anchorId);
	}, []);
	useLayoutEffect(() => {
		let frame;
		const measure = () => {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(() => {
				const element = root.current;
				if (!element || !element.offsetWidth) return;
				const bounds = element.getBoundingClientRect();
				const scale = bounds.width / element.offsetWidth || 1;
				// a row left out by rowDisplay has no anchor drawn, which matters only if a handle is on it
				// a card of many views draws other rows in each: a handle on a row not drawn now stands on the side of the card
				const isViewed = Boolean(node.data?.viewList?.length);
				// the footer of a card is drawn only while it is shown (cardFooterIsShown)
				const isAnchorNeeded = anchor => !isViewed && (anchor.id !== CARD_FOOTER_ANCHOR || cardFooterIsShown(node)) && (!node.data?.rowDisplay || node.handles.some(handle => handle.anchor.target === anchor.id));
				const missing = node.anchors.filter(anchor => anchor.id !== 'body' && !anchors.current.has(anchor.id) && isAnchorNeeded(anchor)).map(anchor => anchor.id);
				const handles = node.handles.flatMap(handle => {
					const anchorDrawn = handleAnchorDrawnOf(node, handle);
					const target = anchorDrawn === 'body' ? element : anchors.current.get(anchorDrawn) ?? (isViewed || anchorDrawn !== handle.anchor.target ? element : null);
					if (!target) return [];
					observer.observe(target);
					const point = handlePointMeasure(target, handle.anchor);
					const left = (point.x - bounds.left) / scale;
					const top = (point.y - bounds.top) / scale;
					// hidden where its part is scrolled out of the box; a pixel spare either way, since the box
					// is measured to a whole pixel (offsetWidth, offsetHeight) and a handle on its edge stands where
					// the edge is (230.4 in a box said to be 230 high)
					return [{ ...handle, left, top, isHidden: top < -1 || top > element.offsetHeight + 1 || left < -1 || left > element.offsetWidth + 1 }];
				});
				geometrySet(previous => JSON.stringify(previous) === JSON.stringify({ handles, missing }) ? previous : { handles, missing });
				measurementSet?.(id, { width: element.offsetWidth, height: element.offsetHeight });
			});
		};
		const observer = new ResizeObserver(measure);
		measureCurrent.current = measure;
		observer.observe(root.current);
		root.current.addEventListener('scroll', measure, true);
		measure();
		return () => {
			measureCurrent.current = () => {};
			cancelAnimationFrame(frame);
			observer.disconnect();
			root.current?.removeEventListener('scroll', measure, true);
		};
	}, [id, node, measurementSet]);
	// a node a container holds: the wheel over it scrolls the container when what it holds does not fit
	// (card-diagram-impl.md#a-container); a card scrolling its own content keeps the wheel first
	useEffect(() => {
		const element = root.current;
		if (!element || !canvasStore?.containScrollBy) return undefined;
		const onWheel = (event) => {
			const containerId = event.ctrlKey ? null : canvasStore.containerOf?.get(id);
			if (!containerId || !canvasStore.containScrollBy(containerId, event.deltaY)) return;
			event.preventDefault();
			event.stopPropagation();
		};
		element.addEventListener('wheel', onWheel, { passive: false });
		return () => element.removeEventListener('wheel', onWheel);
	}, [canvasStore, id]);
	// the lines follow a handle dragged as it moves: React Flow measures the handles again
	useLayoutEffect(() => { updateNodeInternals(id); }, [geometry, handleDrag, id, updateNodeInternals]);
	// a handle dropped is drawn where it was dropped until it is measured there (or the drop was refused)
	useLayoutEffect(() => { if (handleDrag?.isDropped) handleDragSet(null); }, [geometry]);
	useEffect(() => {
		if (!handleDrag?.isDropped) return undefined;
		const timer = setTimeout(() => handleDragSet(null), 400);
		return () => clearTimeout(timer);
	}, [handleDrag]);
	const visualization = useMemo(() => ({ nodeId: id, size: node.size, isEdit: false, anchorRef }), [id, node.size, anchorRef]);
	// a node a feature derives (a copy a repeat spawns) is drawn like its source and is nobody's to
	// edit: its card gets no editor, and a click on it reaches the canvas, which focuses its source
	const editorContent = node.isDerived ? undefined : editor;
	const selection = editor?.store.selection;
	const connectionSelected = selection?.nodeId === id && selection.connectionId ? editor.store.connectionGet(selection.connectionId) : undefined;
	// the node is what is selected (not one of its lines): marked on its box, for every kind. A card
	// that draws its own selection (a table, an operator, a label) keeps its own (DiagramVisualEdit.css)
	// (a node its holder is making is not selected: DiagramNodePending.js)
	const isSelectedWhole = Boolean(editor) && selection?.nodeId === id && !selection.connectionId && !node.pending;
	// one of many selected at once: the same frame, no resize handles (card-diagram-impl.md#selecting-many)
	const isSelectedMany = Boolean(editor) && editor.store.selectManyHas(selectKeyOfNode(id));
	const isConnectable = Boolean(editor) && !editor.isLocked && !node.pending;
	// something dragged over it that it holds (DiagramNodeTake.js): it takes it, or why not; marked on
	// its box, for every kind, as the selection is
	const takeMark = editor?.store.nodeTakeMarkGet?.(id) ?? null;
	const contract = registry?.kindByType[node.renderer?.type]?.contract;
	// the mode of its handles (the tab Handles of its card, card-diagram-impl.md#the-handles-of-a-node):
	// { handleId } of the one open, or null when the mode is not shown. Its handles are then named, a
	// click opens one, a drag moves it along the edges of its part, a + stands where one may be added,
	// and nothing else of the node is grabbed: no line starts, no resize handle is drawn
	const handleMode = editor && !editor.isLocked && !editor.store.isStructureFixed && !node.isDerived ? editor.store.handleModeGet(id) : null;
	// how the node selected is resized (DiagramNodeResize.js nodeResizePolicyOf, card-diagram-impl.md#resizing):
	// under the rule of selecting (a node no gesture selects shows no handle) and what may be changed
	// here (handles greyed out, with the reason, where the diagram is not changed); its axes, less what
	// a feature placing it decides itself (a session's nodeResizeAxisListGet: between two lines of a
	// locator). Its handles are drawn while it is selected alone and no other mode of it is open
	const resizePolicy = isSelectedWhole ? nodeResizePolicyOf(node, contract, {
		isSelected: true,
		isSelectable: SELECT_GESTURE_LIST.some(gesture => editor.store.selectGestureIsAllowed(selectKeyOfNode(id), gesture)),
		isOtherMode: Boolean(handleMode),
		isEditable: !editor.isLocked && !editor.store.isStructureFixed,
		editReason: editor.store.isStructureFixed ? 'The structure of this diagram is given here: its nodes keep their size.' : 'Wait: the diagram is being saved.',
		axisAllowedListOf: axisList => (editor.featureList ?? []).reduce((list, session) => session.nodeResizeAxisListGet?.(id, list) ?? list, axisList),
	}) : null;
	// how its box follows a handle dragged: live, or an outline until the pointer is let go (the setting
	// of whoever edits, DiagramResizeMode, else what the host chooses for the node, config.resizeModeOf)
	const resizeMode = resizePolicy ? nodeResizeModeOf(node, { setting: config.compConfig?.DiagramResizeMode, modeOf: config.resizeModeOf }) : 'live';
	// a double click on a bar of a size given lets it go: the mode without that axis, its box as drawn
	const axisFollow = (axis, mode) => editor.change(() => editor.store.nodeSizeModeSet(id, mode, { ...(editor.nodeSizeGet?.(id) ?? {}), ...(editor.nodePositionGet?.(id) ?? {}) }));
	// where a handle stands on a part at a side and a place along it, in the box of the node: as
	// measure() places one (null before the node is drawn)
	const handlePointLocalOf = (target, side, offset) => {
		const element = root.current;
		if (!element?.offsetWidth) return null;
		const drawn = handleAnchorDrawnOf(node, { anchor: { target, side, offset } });
		const anchorElement = drawn === 'body' ? element : anchors.current.get(drawn) ?? element;
		const bounds = element.getBoundingClientRect();
		const scale = bounds.width / element.offsetWidth || 1;
		const point = handlePointMeasure(anchorElement, { side, offset });
		return { left: (point.x - bounds.left) / scale, top: (point.y - bounds.top) / scale };
	};
	const handleDroppedSet = () => handleDragSet(previous => (previous ? { ...previous, isDropped: true } : null));
	// working inside a node selects it (card-diagram-impl.md#working-inside-a-thing-selects-it): a click
	// anywhere in it, also one its content keeps for itself (a value of a component opened for typing,
	// which stops the click before the canvas sees it), makes it the thing selected: its frame, its edit
	// card, its row in the tree. Taken before the content (capture), and only when the node is not the
	// thing selected already, so a click on one of its parts (a row, a cell) still goes where it goes
	// With Shift or Ctrl/⌘ the click puts the node in or out of what is selected, and its content does
	// nothing with it. Of many selected, a plain click makes it the one selected
	const selectByClick = editorContent && !editor.isLocked && !node.pending ? (event) => {
		// a handle has a click of its own (its lines, its mode); a control of the editor over the node too
		if (event.target.closest?.('.react-flow__handle, .doc-vis-handle-add, .react-flow__resize-control')) return;
		// Alt + click: the group or container it is in, or one up from the one selected, round to the thing
		// again above the last (card-diagram-impl.md#holding-things), also from a text being typed in it
		// (Alt + click means nothing to a text)
		if (event.altKey) {
			event.stopPropagation();
			event.preventDefault();
			editor.selectGroupUp(id);
			return;
		}
		if (isClickToggle(event)) {
			event.stopPropagation();
			event.preventDefault();
			editor.selectToggle(selectKeyOfNode(id));
			return;
		}
		// a node the rule of selecting never selects is as the empty canvas: a click lets go of what is selected
		if (!editor.store.selectGestureIsAllowed(selectKeyOfNode(id), 'click')) { if (editor.store.display) editor.clearSelection(); return; }
		const selectionNow = editor.store.selection;
		if (selectionNow?.nodeId === id && !selectionNow.connectionId) return;
		editor.select(id);
	} : undefined;
	const handlePressHandlers = (handle) => ({
		onPointerDown: (event) => {
			if (event.button !== 0) return;
			// the press is the handle's: no text of the page is selected by the drag, no line starts
			event.preventDefault();
			event.stopPropagation();
			event.currentTarget.setPointerCapture?.(event.pointerId);
			handlePressRef.current = { handleId: handle.id, x: event.clientX, y: event.clientY, place: null };
		},
		onPointerMove: (event) => {
			const press = handlePressRef.current;
			if (!press || press.handleId !== handle.id) return;
			if (!press.place && Math.hypot(event.clientX - press.x, event.clientY - press.y) < 3) return;
			const element = handle.anchor.target === 'body' ? root.current : anchors.current.get(handle.anchor.target) ?? root.current;
			const sideList = node.anchors.find(anchor => anchor.id === handle.anchor.target)?.sideList ?? ['left', 'right', 'top', 'bottom'];
			const place = handlePlaceOfPoint(element.getBoundingClientRect(), { x: event.clientX, y: event.clientY }, sideList, event.shiftKey ? HANDLE_OFFSET_STEP_FINE : HANDLE_OFFSET_STEP);
			press.place = place;
			const point = handlePointLocalOf(handle.anchor.target, place.side, place.offset);
			if (point) handleDragSet({ handleId: handle.id, ...place, ...point, isDropped: false });
		},
		onPointerUp: (event) => {
			const press = handlePressRef.current;
			handlePressRef.current = null;
			if (!press || press.handleId !== handle.id) return;
			event.stopPropagation();
			if (press.place && editor.handleMove(id, handle.id, { side: press.place.side, offset: press.place.offset })) { handleDroppedSet(); editor.handleModeOpen(id, handle.id); }
			else { handleDragSet(null); if (!press.place) editor.handleModeOpen(id, handle.id); }
		},
		onPointerCancel: () => { handlePressRef.current = null; handleDragSet(null); },
		onClick: (event) => { event.stopPropagation(); },
	});
	const handleDrawnList = node.handles.map(handle => geometry.handles.find(item => item.id === handle.id) ?? { ...handle, left: '50%', top: '50%', isHidden: true })
		.map(handle => (handleDrag?.handleId === handle.id ? { ...handle, left: handleDrag.left, top: handleDrag.top, isHidden: false, anchor: { ...handle.anchor, side: handleDrag.side, offset: handleDrag.offset } } : handle));
	// in the mode: a + on each side of the node, at the middle of the widest gap between the handles there
	const handleAddList = handleMode ? (node.anchors.find(anchor => anchor.id === 'body')?.sideList ?? []).map((side) => {
		const offset = handleOffsetFreeOf(handleListOf(node), 'body', side);
		const point = handlePointLocalOf('body', side, offset);
		return point ? { side, offset, ...point } : null;
	}).filter(Boolean) : [];
	return (
		<div ref={root} className={`doc-vis-node${node.isBackground && !editor ? ' is-background' : ''}${node.group ? ' is-group' : ''}${node.size.height === 'auto' ? ' is-height-auto' : ''}${node.isDerived ? ' is-derived' : ''}`} data-search={searchMark.state ?? undefined} data-selected={isSelectedWhole ? '' : isSelectedMany ? 'many' : undefined} data-handle-mode={handleMode ? '' : undefined} data-take={takeMark ? (takeMark.reason ? 'refused' : 'taken') : undefined} data-pending={node.pending?.state} style={{ height: node.size.height === 'auto' ? 'auto' : '100%' }} onClickCapture={selectByClick}>
			{takeMark ? <div className="doc-vis-take-mark nodrag nopan" role="status">{nodeTakeMarkText(takeMark)}</div> : null}
			<div ref={contentRef} className="doc-vis-node-content not-prose" style={nodeStyleVarsOf(node)}>
				<DiagramNodeContent id={id} node={node} config={config} registry={registry} editor={editorContent} anchorRef={anchorRef} visualization={visualization} />
			</div>
			{geometry.missing.length ? <div className="doc-vis-node-error" role="alert">Missing anchors: {geometry.missing.join(', ')}</div> : null}
			{/* a node its holder is making: what it says of itself, what may be done about it (DiagramNodePending.js) */}
			{node.pending ? <DiagramNodePendingMark pending={node.pending} onAction={config.nodePendingAction ? (actionId) => config.nodePendingAction(id, actionId) : null} /> : null}
			{resizePolicy?.isShown ? <DiagramResizeLayer nodeId={id} editor={editor} policy={resizePolicy} onAxisFollow={axisFollow} sizeMin={contract?.sizeMin} cornerMode={config.compConfig?.DiagramResizeCorner} mode={resizeMode} /> : null}
			{handleDrawnList.map(handle => {
				const isSelected = Boolean(connectionSelected) && ['source', 'target'].some(role => !endpointIsDangling(connectionSelected[role]) && connectionSelected[role].nodeId === id && connectionSelected[role].handleId === handle.id);
				const count = editor ? editor.store.handleConnectionCountGet(id, handle.id) : 0;
				const style = { left: handle.left, top: handle.top, right: 'auto', bottom: 'auto', transform: 'translate(-50%, -50%)', visibility: handle.isHidden ? 'hidden' : 'visible' };
				if (handleMode) {
					return <Handle key={handle.id} id={handle.id} type={handle.direction === 'in' ? 'target' : 'source'} position={positions[handle.anchor.side]} isConnectable={false} isConnectableStart={false} isConnectableEnd={false}
						className={`doc-er-table-handle is-${handle.direction}${count ? ' is-occupied' : ''} is-editable is-mode${handleMode.handleId === handle.id ? ' is-open' : ''}${handleDrag?.handleId === handle.id && !handleDrag.isDropped ? ' is-dragged' : ''} nodrag nopan`}
						title={`${handle.id}: drag along the edge to move it, click to open it`} style={style} {...handlePressHandlers(handle)} />;
				}
				return <Handle key={handle.id} id={handle.id} type={handle.direction === 'in' ? 'target' : 'source'} position={positions[handle.anchor.side]} isConnectable={isConnectable}
					className={`doc-er-table-handle is-${handle.direction}${isSelected ? ' is-selected' : ''}${count ? ' is-occupied' : ''}${editor ? ' is-editable' : ''}${handle.isMarkerHidden && !editor ? ' is-marker-hidden' : ''}`}
					title={editor ? `${handle.id}: ${count === 0 ? 'drag to connect' : `${count} connection${count === 1 ? '' : 's'}; click to select one, drag to connect`}; double-click to edit the handles` : undefined}
					style={style}
					onClick={editor ? event => { event.stopPropagation(); editor.handleClick(id, handle.id); } : undefined}
					onDoubleClick={editorContent && !editor.isLocked && !editor.store.isStructureFixed ? event => { event.stopPropagation(); editor.handleModeOpen(id, handle.id); } : undefined} />;
			})}
			{handleMode ? handleDrawnList.filter(handle => !handle.isHidden).map(handle => (
				<span key={`name:${handle.id}`} className={`doc-vis-handle-name-at is-${handle.anchor.side} is-${handle.direction}${handleMode.handleId === handle.id ? ' is-open' : ''}`} style={{ left: handle.left, top: handle.top }} aria-hidden="true">
					<span className="doc-vis-handle-name">{handle.id}</span>
				</span>
			)) : null}
			{handleAddList.map(item => (
				<span key={`add:${item.side}`} className="doc-vis-handle-add-at" style={{ left: item.left, top: item.top }}>
					<button type="button" className="doc-vis-handle-add nodrag nopan" aria-label={`Add a handle on the ${item.side} edge`} title={`Add a handle here, on the ${item.side} edge`}
						onPointerDown={event => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); editor.handleAdd(id, { target: 'body', side: item.side, offset: item.offset }); }}>+</button>
				</span>
			))}
		</div>
	);
});

// where a handle is drawn on the element of its anchor, in the coordinates of the page: on its
// side at its offset, on the outline the element declares (data-anchor-outline: ellipse,
// cylinder), so a line ends where it touches a round mark (CardMark.jsx)
export function handlePointMeasure(element, anchor) {
	const rect = element.getBoundingClientRect();
	return anchorPointOnOutline({ left: rect.left, top: rect.top, width: rect.width, height: rect.height }, anchor.side, anchor.offset, element.dataset?.anchorOutline);
}

// the content of a node: a registered component (renderer.component), or the
// card of its kind in the node registry of the component
export const DiagramNodeContent = observer(function DiagramNodeContent({ id, node, config, registry, editor, anchorRef, visualization }) {
	if (node.renderer.component) return <RegisteredComp compName={node.renderer.component} placement="visualizationNode" input={{ data: node.data }} configRuntime={{ ...config, instanceId: `${config.instanceId ?? 'diagram'}:node:${id}`, isEdit: false, visualization }} />;
	const kind = registry?.kindByType[node.renderer.type];
	const Card = kind?.Card;
	if (!Card) return <div className="doc-vis-node-error" role="alert">No card draws a {node.renderer.type} node.</div>;
	return <Card node={node} schema={cardSchemaGet(node, registry)} anchorRef={anchorRef} editor={editor} nodeId={id} />;
});

// the node a dangling end of a connection ends on: one handle at the node's
// origin and no size. while reading it is invisible (the edge draws the end);
// in the editor it shows a dot that can be dragged, above the cards, to move
// the end or to drop it on a handle; a click on it selects the line
export const DiagramPointNode = observer(function DiagramPointNode({ data }) {
	const { editor } = useContext(DiagramRenderContext);
	return <div className="doc-vis-point">
		<Handle id="end" type="source" position={Position.Left} isConnectable={false} className="doc-vis-point-handle" />
		{editor ? <div className="doc-vis-point-dot" title="Drag the free end; drop it on a handle to attach it. Click to select the line" onClick={event => { event.stopPropagation(); editor.selectConnection(data.connectionId); }} /> : null}
	</div>;
});

// the temporary node of the create panel, at the canvas position that was double-clicked (or
// where a line was let go): the node is that point, and the panel stands in the top layer with a
// corner of it on the point (AnchoredPopover, placement 'corner'), at the scale of the screen
// whatever the zoom, following the point while the canvas moves. **It is not clipped by the
// canvas**: near an edge of the viewport it reaches beyond it, turned about the point only at
// the edge of the window. The node keeps a size of a pixel: React Flow hides a node it has not
// measured, and the panel would inherit that
export const DiagramCreateNode = observer(function DiagramCreateNode({ data }) {
	const { editor, config } = useContext(DiagramRenderContext);
	const rootRef = useRef(null);
	if (!editor) return null;
	// the panel of a thing (a right-click on a node or a line: create.target) lists what can be
	// done with it: the actions of the engine and the features built for it, those of the host that
	// say they are for it (DiagramCreateTarget.js), and nothing to add
	const target = editor.store.create?.target;
	const isOfThing = Boolean(target) && target.kind !== 'canvas';
	// the panel of a line let go there (create.connect): what can take the line, and nothing else to do
	const connect = editor.store.create?.connect ?? null;
	return <div ref={rootRef} className="doc-vis-create nodrag nopan nowheel" style={{ width: 1, height: 1 }}>
		<AnchoredPopover key={`${data.position.x}:${data.position.y}`} anchorRef={rootRef} placement="corner" isTracked isShownFirst className="doc-vis-create-popover">
		<DiagramCreatePanel position={data.position} editor={editor} objectService={config?.object} sessionKey={`diagram-create:${config?.instanceId ?? 'diagram'}`} sourceList={isOfThing ? undefined : config?.createSourceList} actionList={connect ? undefined : editor.createActionListGet?.(target) ?? config?.createActionList} actionIdInitial={editor.store.create?.actionId} actionParam={editor.store.create?.param}
			textTake={isOfThing || connect ? undefined : editor.createTextGet?.(target)} connect={connect}
			isActionOnly={isOfThing} {...(isOfThing ? { heading: target.label ?? 'Actions', placeholder: target.placeholder ?? 'What to do with it', ariaLabel: 'Actions' } : target?.label ? { heading: target.label, ...(target.placeholder ? { placeholder: target.placeholder } : {}) } : {})} />
		</AnchoredPopover>
	</div>;
});

// the path of a line: its route when it has one (DiagramRoute.js), else what React
// Flow's helper draws between the two ends
export function pathBuild(type, props) {
	if (routeTypeHasAnchors(type) && !routeIsEmpty(props.route)) return routeResolve(type, props.route, props).d;
	if (type === 'polyline') {
		const waypoints = props.waypoints ?? [];
		return `M ${props.sourceX},${props.sourceY} ${[...waypoints, { x: props.targetX, y: props.targetY }].map(point => `L ${point.x},${point.y}`).join(' ')}`;
	}
	const helper = type === 'straight' ? getStraightPath : type === 'bezier' ? getBezierPath : getSmoothStepPath;
	return helper({ ...props, ...(type === 'step' ? { borderRadius: 0 } : {}) })[0];
}

// the path of a connection between its two ends, wherever it is drawn: the canvas,
// a static view, a label placed along it
export function connectionPathBuild(connection, ends) {
	return pathBuild(connection.renderer.type, {
		...ends,
		route: connection.route,
		waypoints: connection.route?.waypoints,
		isSourceFree: endpointIsDangling(connection.source),
		isTargetFree: endpointIsDangling(connection.target),
	});
}

export const DiagramEdge = observer(function DiagramEdge(props) {
	const { config = {}, editor, edgeGeometry } = useContext(DiagramRenderContext);
	const { connection } = props.data;
	const searchState = useDiagramSearchMark('').lineStateOf(props.id);
	const pathRef = useRef(null);
	const [labelPoint, labelPointSet] = useState(null);
	// selected by itself (its route editable), or one of many (marked alone)
	const isSelectedOne = editor?.store.selection?.connectionId === props.id;
	const isSelected = isSelectedOne || Boolean(editor?.store.selectManyHas(selectKeyOfConnection(props.id)));
	// while an anchor or a handle of this line is dragged, the route being dragged
	// (the draft holds the route it had, until the drop)
	const routeDraft = isSelected && editor.store.routeDraft?.connectionId === props.id ? editor.store.routeDraft.route : undefined;
	const connectionDrawn = routeDraft === undefined ? connection : { ...connection, route: routeDraft };
	const pathValue = connectionPathBuild(connectionDrawn, props);
	useLayoutEffect(() => {
		if (!pathRef.current) return;
		// its point, and the angle its words are turned by when they run along the line
		labelPointSet(pathLabelPlaceOf(pathRef.current, connection.label));
		// the edit card stands at the middle of the two ends, not of the path: a
		// change of the route does not move it (the card never moves under the author)
		edgeGeometry?.set(props.id, { sourceX: props.sourceX, sourceY: props.sourceY, targetX: props.targetX, targetY: props.targetY, sourcePosition: props.sourcePosition, targetPosition: props.targetPosition, midX: (props.sourceX + props.targetX) / 2, midY: (props.sourceY + props.targetY) / 2, d: pathValue });
	}, [pathValue, connection.label.position, connection.label.distance, connection.label.orientation, props.id, edgeGeometry]);
	// the place of its label as a part of the line drawn now (0 at its start, 1 at its end), and the
	// place on the line nearest to a point of the diagram, to a step of the part (a label dragged
	// along it: DiagramEdgeLabel.jsx). Read off the path as drawn, whatever the line type and route
	const labelPartGet = () => {
		const path = pathRef.current;
		const length = path?.getTotalLength() ?? 0;
		return length > 0 ? Math.round((labelLengthOf(length, connection.label) / length) * 1000) / 1000 : connection.label?.position ?? 0.5;
	};
	const labelPlaceOf = (point, step = 0.01) => {
		const path = pathRef.current;
		const length = path?.getTotalLength() ?? 0;
		if (!(length > 0)) return null;
		const distanceOf = at => { const on = path.getPointAtLength(at); return (on.x - point.x) ** 2 + (on.y - point.y) ** 2; };
		const sampleCount = Math.min(400, Math.max(40, Math.round(length / 4)));
		let atBest = 0;
		for (let index = 0; index <= sampleCount; index++) { const at = (length * index) / sampleCount; if (distanceOf(at) < distanceOf(atBest)) atBest = at; }
		const stepSample = length / sampleCount;
		for (let at = Math.max(0, atBest - stepSample); at <= Math.min(length, atBest + stepSample); at += stepSample / 8) if (distanceOf(at) < distanceOf(atBest)) atBest = at;
		const part = Math.round(Math.min(1, Math.max(0, Math.round(atBest / length / step) * step)) * 1000) / 1000;
		const on = path.getPointAtLength(part * length);
		return { part, point: { x: on.x, y: on.y } };
	};
	const ends = ['source', 'target'].filter(role => endpointIsDangling(connection[role])).map(role => (
		<circle key={role} className="doc-vis-edge-end" cx={role === 'source' ? props.sourceX : props.targetX} cy={role === 'source' ? props.sourceY : props.targetY} r={4} />
	));
	if (connection.renderer.component) {
		return <>
			<RegisteredComp compName={connection.renderer.component} placement="visualizationEdge" input={{ data: connection.data }} configRuntime={{ ...config, instanceId: `${config.instanceId ?? 'diagram'}:edge:${props.id}`, isEdit: false, visualization: { connectionId: props.id, connection, source: { x: props.sourceX, y: props.sourceY, side: props.sourcePosition }, target: { x: props.targetX, y: props.targetY, side: props.targetPosition }, markerStart: props.markerStart, markerEnd: props.markerEnd, isEdit: false, BaseEdge } }} />
			{ends}
		</>;
	}
	return <>
		{isSelectedOne && routeTypeHasAnchors(connection.renderer.type) && !editor.isLocked && !editor.store.isStructureFixed ? <ViewportPortal><DiagramRouteControls editor={editor} connection={connectionDrawn} ends={props} /></ViewportPortal> : null}
		<path ref={pathRef} d={pathValue} fill="none" stroke="none" pointerEvents="none" />
		{isSelected ? <path d={pathValue} fill="none" className="doc-vis-edge-selection" pointerEvents="none" /> : null}
		<BaseEdge id={props.id} path={pathValue} markerStart={props.markerStart} markerEnd={props.markerEnd} style={connection.style} interactionWidth={props.interactionWidth ?? 24} />
		{/* its label: html over the lines, read and typed in place (DiagramEdgeLabel.jsx) */}
		<DiagramEdgeLabel connectionId={props.id} connection={connection} point={labelPoint} editor={editor} config={config} isSelected={isSelected} searchState={searchState} labelPartGet={labelPartGet} labelPlaceOf={labelPlaceOf} />
		{ends}
	</>;
});

// the line React Flow draws while a connection is dragged. for a connection
// being detached from a handle it runs from the connection's other end
// (its geometry as last drawn) to the pointer, in the connection's own
// style, so the author sees the line they are moving and not a new one
export const DiagramConnectionLine = observer(function DiagramConnectionLine({ fromX, fromY, toX, toY, fromPosition, toPosition, connectionStatus }) {
	const { editor, edgeGeometry } = useContext(DiagramRenderContext);
	const interaction = editor?.store.interaction;
	let from = { x: fromX, y: fromY, position: fromPosition };
	let style = { stroke: '#2563eb', strokeWidth: 1.5, strokeDasharray: '5 4' };
	if (interaction?.type === 'detach') {
		const geometry = edgeGeometry?.get(interaction.connectionId);
		const connection = editor.store.connectionGet(interaction.connectionId);
		if (geometry) from = interaction.role === 'source' ? { x: geometry.targetX, y: geometry.targetY, position: geometry.targetPosition } : { x: geometry.sourceX, y: geometry.sourceY, position: geometry.sourcePosition };
		if (connection) style = { ...connection.style };
	}
	const [path] = getSmoothStepPath({ sourceX: from.x, sourceY: from.y, sourcePosition: from.position, targetX: toX, targetY: toY, targetPosition: toPosition });
	return <g className={`doc-vis-connection-line${connectionStatus ? ` is-${connectionStatus}` : ''}`}>
		<path d={path} fill="none" style={style} />
		<circle cx={toX} cy={toY} r={4} className="doc-vis-edge-end" />
	</g>;
});
