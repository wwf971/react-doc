import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { computed, reaction } from 'mobx';
import { observer } from 'mobx-react-lite';
import {
	ControlButton,
	Controls,
	MiniMap,
	ReactFlow,
	ReactFlowProvider,
	useReactFlow,
	useNodesInitialized,
	useViewport,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Copy, Search } from '../../../../main/frontend/UICommon.js';
import { BlockPopupSurface } from '../../../../main/comp-doc/popup/BlockPopupSurface.jsx';
import { DiagramERStore, DiagramCopyStore, diagramViewStateGet } from './DiagramERStore.js';
import { DiagramEditStore } from './DiagramEditStore.js';
import { DiagramNode, DiagramPointNode, DiagramCreateNode, DiagramEdge, DiagramConnectionLine, DiagramRenderContext } from './DiagramRender.jsx';
import { DiagramPinLayer } from './DiagramPinLayer.jsx';
import { DiagramBoxSelect } from './DiagramBoxSelect.jsx';
import { wordsSelectionReleaseOnPress } from './DiagramWordsSelection.js';
import { diagramCanvasPointerOf, selectKeyOfConnection, selectKeyOfNode } from './DiagramSelect.js';
import { useDocStores } from '../../../../main/frontend/src/store/context.js';
import { useDocEventSubscribe } from '../../../../main/comp-doc/registry/use-doc-event.js';
import { compDefinitionNormalize, compIdResolve } from '../../../../main/comp-doc/registry/comp-registry.js';
import './DiagramER.css';
import { DiagramVisualEdit } from './DiagramVisualEdit.jsx';
import { cardDiagramNodeRegistry } from './card-diagram-node-registry.js';
import { useCanvasWheelGuard } from './CanvasWheelGuard.js';
import { CanvasDots } from './CanvasDots.jsx';
import { CanvasStill, useCanvasStill } from './CanvasStill.jsx';
import { DiagramSearchStore } from './DiagramSearchStore.js';
import { diagramSceneSearch } from './DiagramSearch.js';
import { DiagramSearchBar, useDiagramSearchHost } from './DiagramSearchView.jsx';
import { diagramCanvasGeometryBuild, diagramCanvasLineListGet, diagramCanvasRegister, diagramCanvasEndsGet } from './DiagramCanvasRegistry.js';
import { labelLengthOf, routePathPolylineGet, routePolylineLengthGet } from './DiagramRoute.js';

// A diagram of nodes and connections on a pannable, zoomable canvas
// (card-diagram-impl.md), drawn with the node registry of its component type
// (node-registry.js): what each node type is and draws, and what the create
// panel offers. A series makes its diagram component with
// cardDiagramCompCreate(registry); CardDiagram is the one of the base series.
// Both modes render inside BlockPopupSurface
// (doc_page_impl_mdx_comp_block.md): the diagram opens in the block popup,
// fills it, and switches between View and Edit there. The outer box of the
// surface carries the block's margins; the figure has none, so it sits
// flush in the popup and the geometry lock of an edit session measures the
// block from the outer box.
const CardDiagramBase = observer(function CardDiagramBase({ data = {}, config = {}, onEvent, registry }) {
	const [copyStore] = useState(() => new DiagramCopyStore());
	const isVisualEdit = config.isEdit && config.edit?.modeId === 'visual';
	// the copy action is one of the block's toolbar (the surface's), never a
	// button group of the diagram's own: one size with the open button
	const actionList = isVisualEdit ? [] : [{ id: 'copy', label: copyStore.label, Icon: Copy, onClick: () => copyStore.copy(data.source || data.raw || '', onEvent) }];
	return (
		<BlockPopupSurface config={config} title={data.title || 'Diagram'} className="doc-er-diagram-shell not-prose" actionList={actionList}>
			{({ isInPopup }) => (isVisualEdit
				? <DiagramVisualEdit data={data} config={config} onEvent={onEvent} kind="diagram" registry={registry} isInPopup={isInPopup} renderContent={props => <DiagramERView {...props} config={config} onEvent={onEvent} registry={registry} isInPopup={isInPopup} />} />
				: <DiagramERView data={data} config={config} onEvent={onEvent} registry={registry} isInPopup={isInPopup} />)}
		</BlockPopupSurface>
	);
});

// the diagram component of a node registry: register it under a tag name
// (compDefine) with the exposure of the component type
export function cardDiagramCompCreate(registry, name) {
	const CompRender = props => <CardDiagramBase {...props} registry={registry} />;
	CompRender.displayName = name;
	return CompRender;
}

export const DiagramERView = observer(function DiagramERView({ data = {}, config = {}, onEvent, registry, editor, isInPopup = false }) {
	const sourceDiagram = data.source || data.raw || '';
	const { compById, docStore, sourceStore } = useDocStores();
	const sourceStoreDocPathGet = () => docStore.docCurrentPath;
	// the camera remembered for this block, kept for now under the identity of sourceStore: a host gives
	// the canvases that replace each other one source store object (DiagramERStore.js: diagramViewStateGet)
	const [viewState] = useState(() => diagramViewStateGet(sourceStore, config));
	const resolve = (name, placement) => {
		const definition = compDefinitionNormalize(compById[compIdResolve(sourceStore.configDoc, name)]);
		if (!definition?.placementList?.includes(placement)) return undefined;
		return definition.expose?.[placement];
	};
	const [store] = useState(() => new DiagramERStore(sourceDiagram, resolve, heightGet(data.height ?? config.height), registry));
	const edgeGeometry = useRef(new Map());
	const viewportRef = useRef(null);
	useCanvasWheelGuard(viewportRef);
	const still = useCanvasStill(config, 'diagram', viewportRef);
	// the search of the diagram (card-diagram-impl.md#search): what its graph answers, where it
	// is drawn now
	const [search] = useState(() => new DiagramSearchStore());
	search.searcherSet((request) => {
		return diagramSceneSearch({ path: '', graph: store.graph, rectOf: (id) => diagramNodeRectOf(store, id), request, registry });
	});
	// the height is an authored prop (data.height); config.height is the
	// form a host passes it in
	const heightDiagram = store.viewport.size.height === 'auto' ? 620 : store.viewport.size.height;
	// canvasStore: the canvas model itself, for a layer of a feature drawn over the canvas (what its placer answered: store.placed)
	// one object while none of its parts changes: every node and line reads it, so a new one each
	// time the host draws this view (a word typed in the editor) would draw all of them again
	// a change of the diagram made while it is read, by what a card holds (a component writing its own
	// data, as a block of a document does in reading mode: the document of an MDX block edited in its
	// popup): the command of the edit store applied to the text of the diagram, which the block writes
	// as its data (dataReplaceRequest). card-diagram-impl.md#a-component-in-a-card
	const onEventRef = useRef(onEvent);
	onEventRef.current = onEvent;
	const readChangeWrite = useCallback(async (command) => {
		const draft = new DiagramEditStore(store.source, 'diagram', resolve, registry);
		if (!command(draft)) return { code: -1, message: 'Nothing of the diagram was changed.' };
		return (await onEventRef.current?.('dataReplaceRequest', { raw: draft.rawDraft })) ?? { code: -1, message: 'This diagram cannot be written here.' };
	}, [store, registry]); // eslint-disable-line react-hooks/exhaustive-deps
	const isReadWritable = !editor && typeof onEvent === 'function';
	const context = useMemo(() => ({ config, registry, editor, measurementSet: store.measurementSet, edgeGeometry: edgeGeometry.current, search, canvasStore: store, ...(isReadWritable ? { readChangeWrite } : {}) }), [config, registry, editor, store, search, isReadWritable, readChangeWrite]);
	// in the editor a container's box is the author's: a reader's full height of one ends as it opens
	useEffect(() => { if (editor) store.containHeightFullClear(); }, [editor, store]);

	useEffect(() => {
		if (store.source !== sourceDiagram) store.sourceLoad(sourceDiagram, Boolean(editor));
	}, [sourceDiagram, store]);
	// while a value is typed the canvas draws the draft of before (rawShown) and keeps its places:
	// a label growing as it is typed moves neither the copies of its node nor what stands beside it
	const editStore = editor?.store;
	useEffect(() => {
		if (!editStore) return undefined;
		const dispose = reaction(() => editStore.isShownBehind, isHeld => store.placeHoldSet(isHeld), { fireImmediately: true });
		return () => { dispose(); store.placeHoldSet(false); };
	}, [editStore, store]);

	// the canvas, for what works a diagram from outside it: the apis of its lines (DiagramApiList.js)
	const canvasEditor = useRef(editor);
	canvasEditor.current = editor;
	useEffect(() => diagramCanvasRegister({
		sourcePath: config.sourcePath ?? sourceStoreDocPathGet(),
		title: data.title ?? '',
		sourceGet: () => store.source,
		editorGet: () => canvasEditor.current,
		endsGet: (connectionId, connection) => diagramCanvasEndsGet(edgeGeometry.current, connectionId, connection),
		lineListGet: () => diagramCanvasLineListGet(edgeGeometry.current, store.graph?.connections ?? []),
		geometryGet: () => diagramCanvasGeometryBuild(store, edgeGeometry.current),
	}), [store, config.sourcePath, data.title]);

	return (
		<figure
			className={`doc-er-diagram${isInPopup ? ' is-popup' : ''}${editor ? ' is-editing' : ''}`}
			aria-label={data.title ?? 'Diagram'}
			style={{ '--doc-er-diagram-height': `${heightDiagram}px`, width: isInPopup || store.viewport.size.width === 'auto' ? '100%' : store.viewport.size.width, maxWidth: '100%' }}
		>
			<div ref={viewportRef} className="doc-er-diagram-viewport">
				<CanvasStill still={still} />
				<ReactFlowProvider>
					<DiagramRenderContext.Provider value={context}><DiagramERCanvas store={store} viewState={viewState} isEditing={Boolean(editor)} /></DiagramRenderContext.Provider>
					<DiagramSearchHost search={search} hostRef={viewportRef} label={data.title || 'Diagram'} versionGet={() => store.graphVersion} revealPrepare={(item) => { if (item?.nodeId) store.containReveal(item.nodeId); }} />
					{editor ? null : <DiagramPartReveal store={store} config={config} />}
				</ReactFlowProvider>
			</div>
		</figure>
	);
});

// a place inside the diagram asked for (placeReveal, doc_page_impl_nav_backlink.md#going-to-a-backlink):
// a card the page goes to (part node:{id}: a use of an item a card names, followed from the asset panel)
// brought into the middle of the canvas, out of a container first; the page then rings the card
// (data-doc-link-target, CardComp.jsx)
function DiagramPartReveal({ store, config }) {
	const rf = useReactFlow();
	useDocEventSubscribe(config, 'placeReveal', (data) => {
		const nodeId = /(?:^|\/)node:(.+)$/.exec(String(data?.part ?? ''))?.[1];
		if (!nodeId || !store.nodeList.some((node) => node.id === nodeId)) return undefined;
		store.containReveal(nodeId);
		const rect = diagramNodeRectOf(store, nodeId);
		void rf.setCenter(rect.x + rect.width / 2, rect.y + rect.height / 2, { zoom: rf.getViewport().zoom, duration: 220 });
		return { code: 0 };
	});
	return null;
}

// where a node is drawn, for the order of what a search found
function diagramNodeRectOf(store, nodeId) {
	const node = store.nodeList.find((item) => item.id === nodeId);
	const measured = store.measurements[nodeId];
	return { x: node?.position?.x ?? 0, y: node?.position?.y ?? 0, width: measured?.width ?? 0, height: measured?.height ?? 0 };
}

// the search of a diagram: a find scope of the page, its bar, the camera brought to what is current
// a card a container holds is first scrolled into view in it (revealPrepare: DiagramERStore.containReveal)
const DiagramSearchHost = observer(function DiagramSearchHost({ search, hostRef, label, versionGet, revealPrepare }) {
	const rf = useReactFlow();
	useDiagramSearchHost({ hostRef, search, label, versionGet, revealPrepare, cameraGet: () => rf.getViewport(), cameraSet: (camera) => { void rf.setViewport(camera, { duration: 220 }); } });
	return <DiagramSearchBar search={search} />;
});

// the search, seen: a button beside the zoom, for the bar mod+f opens with the pointer over the
// canvas (a diagram of one scene has no bar of its own to hold it, as the switch layer's path bar does)
const DiagramSearchControl = observer(function DiagramSearchControl({ search }) {
	if (!search) return null;
	return (
		<ControlButton className="doc-diagram-search-control" title="Find in the diagram" aria-label="Find in the diagram" aria-pressed={search.isOpen} onClick={() => (search.isOpen ? search.close() : search.open())}>
			<Search aria-hidden="true" />
		</ControlButton>
	);
});

const DiagramERCanvas = observer(function DiagramERCanvas({ store, viewState, isEditing = false }) {
	const { editor, edgeGeometry, search, config, registry } = useContext(DiagramRenderContext);
	const { fitView, setViewport, getViewport, getNode, getInternalNode, screenToFlowPosition, flowToScreenPosition } = useReactFlow();
	// where a pointer was let go, in units of the canvas. The end of a connection React Flow answers
	// (state.to) is in pixels of the pane, which are units of the canvas only at zoom 1
	const pointerFlowOf = event => {
		const point = event?.changedTouches?.[0] ?? event;
		return point && point.clientX !== undefined ? screenToFlowPosition({ x: point.clientX, y: point.clientY }) : null;
	};
	// whether a pointer was let go over this canvas (a line let go beyond its edge is given up, not offered
	// what could take it: DiagramVisualEdit connectEnd)
	const pointerIsOverCanvasOf = event => {
		const point = event?.changedTouches?.[0] ?? event;
		const rect = wrapper.current?.getBoundingClientRect();
		if (!point || point.clientX === undefined || !rect) return true;
		return point.clientX >= rect.left && point.clientX <= rect.right && point.clientY >= rect.top && point.clientY <= rect.bottom;
	};
	const isInitialized = useNodesInitialized();
	// the zoom, as a custom property of the canvas: the controls drawn over a
	// card (the toolbars of a focused row or field) undo it, so they keep
	// their screen size at any zoom (DiagramVisualEdit.css)
	const { zoom } = useViewport();
	const wrapper = useRef(null);
	// drawn at its camera once: a host covering the canvas until then looks at data-ready
	const [isReady, isReadySet] = useState(false);
	const graphVersion = store.graphVersion;
	const viewport = store.viewport;
	const isLocked = Boolean(editor?.isLocked);
	// where the handles of the cards are drawn while edited (config.handleShown): on every card (always,
	// the default), or near what is worked with (near: the card under the pointer, the one selected, and
	// every card while a line is drawn; elsewhere those a line ends at), for a canvas of many cards; read
	// once per line begun or ended
	const isHandleNear = isEditing && config?.handleShown === 'near';
	const editStore = editor?.store;
	const isConnecting = useMemo(() => computed(() => ['connect', 'detach', 'reconnect'].includes(editStore?.interaction?.type)), [editStore]).get();
	// a draft whose structure is given (DiagramEditStore.js: scope): no node is moved, no route drawn by hand
	const isFixed = Boolean(editor?.store.isStructureFixed);
	const selection = editor?.store.selection;
	const interaction = editor?.store.interaction;
	const create = editor?.store.create;
	// while reading, a node is never dragged: a drag on a card pans the
	// canvas, as on empty space, and a drag in a row selects its text. the
	// node and edge objects handed to React Flow keep their identity while
	// nothing about them changed (decorated once per store item and flag
	// set), so a drag frame re-renders the dragged node alone
	const decorated = useRef(new WeakMap());
	const decorate = (item, flags, build) => {
		const key = JSON.stringify(flags);
		const cached = decorated.current.get(item);
		if (cached?.key === key) return cached.value;
		const value = build();
		decorated.current.set(item, { key, value });
		return value;
	};
	// many things selected (card-diagram-impl.md#selecting-many), or a group: the nodes that move with
	// them are selected for React Flow too, which drags them all when one of them is dragged
	const isSelectMany = Boolean(editor?.store.isSelectMany);
	const nodeList = [
		...store.nodeList.map(node => {
			// a node the rule of selecting never selects is not grabbed either (DiagramSelect.js): a drag on it
			// is one on the empty canvas
			const draggable = node.type === 'visualizationNode' ? isEditing && !isLocked && !isFixed && !node.data.node.isPositionLocked && !node.data.node.isDerived && editor.store.selectGestureIsAllowed(selectKeyOfNode(node.id), 'click') : node.type === 'visualizationPoint' ? isEditing && !isLocked : node.draggable;
			const selected = Boolean(draggable) && node.type === 'visualizationNode' && editor.nodeIsMovedWithSelection(node.id);
			return decorate(node, [draggable, selected], () => ({ ...node, draggable, selected }));
		}),
		// the create panel: a corner of it where it was asked for (DiagramCreateNode turns it about
		// that point to stay inside the canvas)
		...(create ? [{ id: '~create', type: 'visualizationCreate', position: create.position, initialWidth: 300, initialHeight: 240, draggable: false, selectable: false, focusable: false, connectable: false, zIndex: 1000, data: { position: create.position } }] : []),
	];
	const edgeList = store.edgeList.map(edge => {
		const reconnectable = isEditing && !isLocked;
		const className = selection?.connectionId === edge.id || (isSelectMany && editor.store.selectManyHas(selectKeyOfConnection(edge.id))) ? 'is-selected' : undefined;
		const hidden = interaction?.type === 'detach' && interaction.connectionId === edge.id;
		return decorate(edge, [reconnectable, className, hidden], () => ({ ...edge, reconnectable, className, hidden }));
	});
	const signature = JSON.stringify(viewport);
	// a camera the host hands over as the canvas mounts (config.viewInitial: a canvas taking the
	// place of another, at the place the reader was): it is what the diagram remembers from then on.
	// With origin ({ x, y }: where the other canvas stood on the screen), it is taken as that canvas
	// showed it, so what was on the screen stays where it was whatever stands around this canvas
	const viewInitial = useRef(config?.viewInitial);
	if (viewInitial.current && viewState) {
		const { origin, ...view } = viewInitial.current;
		Object.assign(viewState, { signature, view, origin: origin ?? null });
		viewInitial.current = null;
	}
	const viewRemembered = viewState?.signature === signature ? viewState.view : undefined;

	useEffect(() => {
		if (!editor) return;
		const canvas = {
			positionGet: id => getNode(id)?.position,
			viewRemember: () => { if (viewState) Object.assign(viewState, { signature, view: { ...getViewport() } }); },
			// the center of a handle in canvas coordinates, with the side it faces
			handlePositionGet: (nodeId, handleId) => {
				const internal = getInternalNode(nodeId);
				const bounds = [...(internal?.internals.handleBounds?.source ?? []), ...(internal?.internals.handleBounds?.target ?? [])].find(handle => handle.id === handleId);
				if (!internal || !bounds) return null;
				return { x: internal.internals.positionAbsolute.x + bounds.x + bounds.width / 2, y: internal.internals.positionAbsolute.y + bounds.y + bounds.height / 2, side: bounds.position };
			},
			// the handle nearest to a canvas position, within a radius in canvas units
			handleNearestGet: (position, radius = 18) => {
				let nearest = null;
				for (const node of store.nodeList) {
					if (node.type !== 'visualizationNode') continue;
					const internal = getInternalNode(node.id);

					if (!internal) continue;
					for (const bounds of [...(internal.internals.handleBounds?.source ?? []), ...(internal.internals.handleBounds?.target ?? [])]) {
						const x = internal.internals.positionAbsolute.x + bounds.x + bounds.width / 2;
						const y = internal.internals.positionAbsolute.y + bounds.y + bounds.height / 2;
						const distance = Math.hypot(x - position.x, y - position.y);
						if (distance <= radius && (!nearest || distance < nearest.distance)) nearest = { nodeId: node.id, handleId: bounds.id, distance };
					}
				}
				return nearest;
			},
			// the nodes whose box holds a canvas position, the one drawn over the others first (a holder a
			// node is dropped on: DiagramNodeTake.js)
			nodeIdListAt: (position) => {
				const hitList = [];
				for (const node of store.nodeList) {
					if (node.type !== 'visualizationNode') continue;
					const internal = getInternalNode(node.id);
					const width = internal?.measured?.width ?? node.width;
					const height = internal?.measured?.height ?? node.height;
					if (!internal || !width || !height) continue;
					const { x, y } = internal.internals.positionAbsolute;
					if (position.x >= x && position.x <= x + width && position.y >= y && position.y <= y + height) hitList.push({ id: node.id, z: internal.internals.z ?? node.zIndex ?? 0 });
				}
				return hitList.sort((a, b) => b.z - a.z).map(hit => hit.id);
			},
			nodeRectGet: id => wrapper.current?.querySelector(`.react-flow__node[data-id="${CSS.escape(id)}"]`)?.getBoundingClientRect() ?? null,
			edgeRectGet: id => {
				// a line with a label: the box of its words, so its card stands beside what was clicked.
				// holdKey: the words change as its card changes them (a reason typed); the card keeps
				// the width it first had (DiagramEditCard.jsx), so it does not creep while typing
				const label = wrapper.current?.querySelector(`.doc-vis-edge-label[data-edge-id="${CSS.escape(id)}"]`);
				const labelRect = label?.getBoundingClientRect();
				if (labelRect?.width) return { left: labelRect.left, right: labelRect.right, top: labelRect.top, bottom: labelRect.bottom, width: labelRect.width, height: labelRect.height, zoom: getViewport().zoom, holdKey: `line:${id}` };
				const geometry = edgeGeometry?.get(id);
				if (!geometry) return null;
				// the box of the two ends: the card stands beside the line and not on it, and
				// a change of the route does not move it
				const source = flowToScreenPosition({ x: geometry.sourceX, y: geometry.sourceY });
				const target = flowToScreenPosition({ x: geometry.targetX, y: geometry.targetY });
				const left = Math.min(source.x, target.x);
				const right = Math.max(source.x, target.x);
				const top = Math.min(source.y, target.y);
				const bottom = Math.max(source.y, target.y);
				return { left, right, top, bottom, width: right - left, height: bottom - top };
			},
			edgeEndsGet: (id, connection) => diagramCanvasEndsGet(edgeGeometry, id, connection),
			// where the label of a line stands now, as a part of the line as drawn (0 at its start, 1 at its
			// end): a label placed at a distance (a band) said as a part; null before the line is drawn
			edgeLabelPartGet: (id, connection) => {
				const d = edgeGeometry?.get(id)?.d;
				const length = d ? routePolylineLengthGet(routePathPolylineGet(d)) : 0;
				return length > 0 ? Math.round((labelLengthOf(length, connection?.label) / length) * 1000) / 1000 : null;
			},
			// the box of a line as drawn, in units of the canvas: of its path, with its bends
			edgeBoxGet: (id) => {
				const d = edgeGeometry?.get(id)?.d;
				const pointList = d ? routePathPolylineGet(d) : [];
				if (!pointList.length) return null;
				const xList = pointList.map(point => point.x);
				const yList = pointList.map(point => point.y);
				return { x: Math.min(...xList), y: Math.min(...yList), width: Math.max(...xList) - Math.min(...xList), height: Math.max(...yList) - Math.min(...yList) };
			},
			centerGet: () => {
				const rect = wrapper.current?.getBoundingClientRect();
				return rect ? screenToFlowPosition({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }) : null;
			},
			// a point of the screen on the canvas (something dropped from outside it)
			screenToFlow: point => screenToFlowPosition(point),
			// the camera, { x, y, zoom }: read, and moved (duration: in milliseconds, 0 at once; a promise
			// answered when it is there), as a host moves it to go into what a card shows
			viewportGet: () => getViewport(),
			viewportSet: (view, { duration = 0 } = {}) => setViewport(view, { duration }),
			// for the features of the editor (node-registry.js: feature): what a placer answered the
			// last time the nodes were placed, a dragged place given up, and a box of the canvas on the screen
			placedGet: placerId => store.placed.get(placerId),
			// a container as last placed (DiagramERData.js: containPlace): its body and where what it holds stands
			containPlacedGet: id => store.containPlaced.get(id) ?? null,
			// a node a container holds scrolled into view in it (DiagramERStore.containReveal)
			containReveal: id => store.containReveal(id),
			nodeSizeGet: id => store.measurements[id] ?? null,
			placeOverrideSet: (key, position) => store.placeOverrideSet(key, position),
			placeOverrideClear: () => store.placeOverrideClear(),
			boxRectGet: (box) => {
				const from = flowToScreenPosition({ x: box.x, y: box.y });
				const to = flowToScreenPosition({ x: box.x + box.width, y: box.y + box.height });
				return { left: from.x, top: from.y, right: to.x, bottom: to.y, width: to.x - from.x, height: to.y - from.y };
			},
		};
		editor.canvas.current = canvas;
		return () => { if (editor.canvas.current === canvas) editor.canvas.current = null; };
	}, [editor?.canvas, getNode, getInternalNode, getViewport, setViewport, flowToScreenPosition, screenToFlowPosition, viewState, signature, edgeGeometry]);

	useEffect(() => {
		if (store.loadState.status !== 'done' || !isInitialized) return undefined;
		let frameIdInner;
		const frameId = requestAnimationFrame(() => {
			frameIdInner = requestAnimationFrame(() => {
				let view = viewState?.signature === signature ? viewState.view : viewport.view;
				// a camera handed over from another canvas: moved by how far this one stands from it
				const rect = viewState?.origin && view && view !== 'auto' ? wrapper.current?.getBoundingClientRect() : null;
				if (rect) {
					view = { ...view, x: view.x + viewState.origin.x - rect.left, y: view.y + viewState.origin.y - rect.top };
					Object.assign(viewState, { view, origin: null });
				}
				const operation = !view || view === 'auto' ? fitView({ padding: 0.12, duration: 0, minZoom: viewport.zoom.min, maxZoom: viewport.zoom.max }) : setViewport(view);
				void operation.then(() => { rangeApply(getViewport()); isReadySet(true); });
			});
		});
		return () => {
			cancelAnimationFrame(frameId);
			if (frameIdInner) cancelAnimationFrame(frameIdInner);
		};
	}, [fitView, setViewport, graphVersion, isInitialized, store]);

	function rangeApply(view) {
		if (viewport.range === 'auto') return;
		const x = Math.max(viewport.range.x[0], Math.min(viewport.range.x[1], view.x));
		const y = Math.max(viewport.range.y[0], Math.min(viewport.range.y[1], view.y));
		if (x !== view.x || y !== view.y) void setViewport({ ...view, x, y });
	}

	// the handlers given to React Flow keep one identity while the canvas lives: it hands them to every node and line,
	// and a new function at each render (every change of the draft renders this canvas) drew every card again. They
	// read what they need when called
	const latestRef = useRef(null);
	latestRef.current = { editor, screenToFlowPosition, pointerFlowOf, pointerIsOverCanvasOf };
	const handler = useMemo(() => {
		const at = () => latestRef.current;
		const flowAt = event => at().screenToFlowPosition({ x: event.clientX, y: event.clientY });
		return {
			onNodeDragStart: (_event, node) => at().editor.nodeDragStart(node),
			onNodeDrag: (event, node) => at().editor.nodeDrag?.(node, event.clientX !== undefined ? flowAt(event) : null),
			onNodeDragStop: (event, node, nodeDraggedList) => at().editor.nodeDragStop(node, event.clientX !== undefined ? flowAt(event) : null, nodeDraggedList),
			onNodeClick: (event, node) => {
				const { editor } = at();
				if (node.type !== 'visualizationNode') return;
				// a node a feature derives (a copy) stands for its source; Shift or Ctrl/⌘ puts it in or out of
				// what is selected (a node of its own does that itself: DiagramNode)
				const derived = node.data.node.derived;
				const isToggle = event.shiftKey || event.ctrlKey || event.metaKey;
				if (derived) { if (isToggle) editor.selectToggle(selectKeyOfNode(derived.nodeIdSource)); else editor.select(derived.nodeIdSource); }
				else if (!event.target.closest('.doc-card, .doc-vis-operator')) { if (isToggle) editor.selectToggle(selectKeyOfNode(node.id)); else editor.select(node.id); }
			},
			onEdgeClick: (event, edge) => {
				const { editor } = at();
				if (event.shiftKey || event.ctrlKey || event.metaKey) editor.selectToggle(selectKeyOfConnection(edge.id));
				else if (editor.store.selection?.connectionId !== edge.id) editor.selectConnection(edge.id);
			},
			onEdgeDoubleClick: (event, edge) => {
				// the browser takes a double-click for selecting the word nearest to it
				window.getSelection()?.removeAllRanges();
				at().editor.change(() => at().editor.anchorAdd(edge.id, flowAt(event)));
			},
			onPaneClick: (event) => {
				const { editor } = at();
				// a feature may take the click (a tool armed puts its thing there)
				if (editor.paneClick?.(flowAt(event))) return;
				editor.clearSelection();
				editor.createClose();
			},
			onNodeContextMenu: (event, node) => {
				if (node.type !== 'visualizationNode') return;
				const nodeId = node.data.node.derived?.nodeIdSource ?? node.id;
				if (at().editor.contextOpen?.({ kind: 'node', nodeId, position: flowAt(event) })) event.preventDefault();
			},
			onEdgeContextMenu: (event, edge) => {
				if (at().editor.contextOpen?.({ kind: 'line', connectionId: edge.id, position: flowAt(event) })) event.preventDefault();
			},
			onPaneContextMenu: (event) => {
				if (at().editor.contextOpen?.({ kind: 'canvas', position: flowAt(event) })) event.preventDefault();
			},
			onDoubleClick: (event) => { if (event.target.classList?.contains('react-flow__pane')) at().editor.createOpen(flowAt(event)); },
			onConnectStart: (_event, params) => at().editor.connectStart(params.nodeId, params.handleId),
			onConnect: connection => at().editor.connect(connection),
			onConnectEnd: (event, state) => at().editor.connectEnd(state, at().pointerFlowOf(event), { isOutside: !at().pointerIsOverCanvasOf(event) }),
			isValidConnection: connection => at().editor.connectionIsValid(connection),
			onReconnectStart: (_event, edge, handleType) => at().editor.reconnectStart(edge, handleType),
			onReconnect: (edge, connection) => at().editor.reconnect(edge, connection),
			onReconnectEnd: (event, edge, handleType, state) => at().editor.reconnectEnd(edge, handleType, state, at().pointerFlowOf(event)),
		};
	}, []);

	if (store.loadState.status === 'error') {
		return (
			<div className="doc-er-diagram-message is-error" role="alert">
				<strong>The diagram data could not be read.</strong>
				<span>{store.loadState.message}</span>
			</div>
		);
	}
	if (store.loadState.status !== 'done') {
		return <div className="doc-er-diagram-message">The diagram data is empty.</div>;
	}

	return (
		<ReactFlow
			ref={wrapper}
			// a drag from the empty canvas draws a box of selection where whoever edits wants it (DiagramBoxSelect.jsx,
			// the component config DiagramCanvasDrag): the pane then shows no hand
			className={`doc-er-diagram-flow${isEditing && diagramCanvasPointerOf(config?.compConfig).drag === 'box' ? ' is-canvas-drag-box' : ''}${isHandleNear ? ' is-handle-near' : ''}${isHandleNear && isConnecting ? ' is-connecting' : ''}${(editor?.featureList ?? []).map(session => (session.flowClassName ? ` ${session.flowClassName}` : '')).join('')}`}
			data-ready={isReady ? '' : undefined}
			onPointerDownCapture={wordsSelectionReleaseOnPress}
			style={{ '--doc-vis-zoom': zoom }}
			nodes={nodeList}
			edges={edgeList}
			nodeTypes={nodeTypes}
			edgeTypes={edgeTypes}
			connectionLineComponent={DiagramConnectionLine}
			defaultViewport={viewRemembered ?? (viewport.view === 'auto' ? { x: 0, y: 0, zoom: 1 } : viewport.view)}
			fitViewOptions={{ padding: 0.12 }}
			minZoom={viewport.zoom.min}
			maxZoom={viewport.zoom.max}
			onMove={(_event, view) => {
				if (viewState) Object.assign(viewState, { signature, view: { ...view } });
				// with where the canvas stands on the screen, for a host handing the camera to another canvas
				if (config?.onViewChange) { const rect = wrapper.current?.getBoundingClientRect(); config.onViewChange(view, rect ? { x: rect.left, y: rect.top } : null); }
			}}
			onMoveEnd={(_event, view) => rangeApply(view)}
			proOptions={{ hideAttribution: true }}
			nodesDraggable={isEditing && !isLocked}
			nodesConnectable={isEditing && !isLocked}
			nodesFocusable={false}
			edgesFocusable={false}
			edgesReconnectable={isEditing && !isLocked}
			elementsSelectable={false}
			connectionMode="loose"
			connectOnClick={false}
			connectionRadius={24}
			reconnectRadius={12}
			zoomOnDoubleClick={!isEditing}
			deleteKeyCode={null}
			selectionKeyCode={null}
			multiSelectionKeyCode={null}
			onNodesChange={store.nodeListChange}
			onNodeDragStart={isEditing ? handler.onNodeDragStart : undefined}
			onNodeDrag={isEditing ? handler.onNodeDrag : undefined}
			onNodeDragStop={isEditing ? handler.onNodeDragStop : undefined}
			// React Flow turns the pointer off on a node that takes no interaction
			// at all; a mouse-enter handler keeps it on, so the text of a card
			// stays selectable while reading and a drag on its title line pans
			onNodeMouseEnter={nodeMouseEnterNoop}
			onNodeClick={isEditing ? handler.onNodeClick : undefined}
			onEdgeClick={isEditing ? handler.onEdgeClick : undefined}
			onEdgeDoubleClick={isEditing && !isLocked && !isFixed ? handler.onEdgeDoubleClick : undefined}
			onPaneClick={isEditing ? handler.onPaneClick : undefined}
			// a right-click on a thing, or on the empty canvas: what can be done there, in the panel of a
			// double-click, when a feature or the host offers something; else the browser's own menu
			onNodeContextMenu={isEditing && !isLocked ? handler.onNodeContextMenu : undefined}
			onEdgeContextMenu={isEditing && !isLocked ? handler.onEdgeContextMenu : undefined}
			onPaneContextMenu={isEditing && !isLocked ? handler.onPaneContextMenu : undefined}
			onDoubleClick={isEditing ? handler.onDoubleClick : undefined}
			onConnectStart={isEditing ? handler.onConnectStart : undefined}
			onConnect={isEditing ? handler.onConnect : undefined}
			onConnectEnd={isEditing ? handler.onConnectEnd : undefined}
			isValidConnection={isEditing ? handler.isValidConnection : undefined}
			onReconnectStart={isEditing ? handler.onReconnectStart : undefined}
			onReconnect={isEditing ? handler.onReconnect : undefined}
			onReconnectEnd={isEditing ? handler.onReconnectEnd : undefined}
		>
			<CanvasDots gap={18} size={1} />
			<Controls showInteractive={false}><DiagramSearchControl search={search} /></Controls>
			{viewport.isMiniMapVisible ? <MiniMap position="bottom-right" pannable zoomable /> : null}
			<DiagramPinLayer pinList={store.graph?.pinList} registry={registry} config={config} />
			{isEditing && editor ? <DiagramBoxSelect /> : null}
			{/* what the features of the editor draw over the canvas (a tool bar, the marks of a structure) */}
			{(editor?.featureList ?? []).map(session => (session.CanvasLayer ? <session.CanvasLayer key={session.id} session={session} editor={editor} /> : null))}
			{/* what a feature draws while the diagram is read, or edited where its session is not on */}
			{(registry?.featureList ?? []).map(feature => (feature.ReadLayer && !(editor?.featureList ?? []).some(session => session.id === feature.id) ? <feature.ReadLayer key={`read:${feature.id}`} canvasStore={store} /> : null))}
		</ReactFlow>
	);
});

const nodeMouseEnterNoop = () => {};
const nodeTypes = { visualizationNode: DiagramNode, visualizationPoint: DiagramPointNode, visualizationCreate: DiagramCreateNode };
const edgeTypes = { visualizationEdge: DiagramEdge };

function heightGet(value) {
	const height = Number(value);
	return Number.isFinite(height) ? Math.max(360, Math.min(1000, height)) : 620;
}

// the diagram of the base series: generic tables and operators
const CardDiagram = cardDiagramCompCreate(cardDiagramNodeRegistry, 'CardDiagram');

export { CardDiagram };
