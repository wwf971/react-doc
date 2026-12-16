import { useCallback, useContext, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { DiagramNodeContent, DiagramRenderContext, connectionPathBuild, handlePointMeasure, useDiagramSearchMark } from './DiagramRender.jsx';
import { nodeStyleVarsOf } from './DiagramNodeStyle.js';
import { containClipStyleOf, diagramNormalize, diagramPlacesGet, endpointIsDangling, handleAnchorDrawnOf, nodeSizePlacedOf } from './DiagramERData.js';
import { labelLengthOf, labelTransformOf, pathLabelPlaceOf, routePathPolylineGet } from './DiagramRoute.js';
import { EdgeLabelCard, labelCardClassOf, labelCardToneOf, labelIsCard } from './EdgeLabelCard.jsx';
import { DiagramPinLayer } from './DiagramPinLayer.jsx';
import { useNodeOverflowWatch } from './DiagramNodeOverflow.js';
import { depthKeyOfNode, depthLineLevelListGet, depthZIndexTopGet, diagramDepthZIndexMapOf } from './DiagramDepth.js';

// A diagram drawn without a canvas (card-diagram-impl.md#a-diagram-without-a-canvas): the same
// cards, placed absolutely, their lines in one svg. Nothing pans or zooms; the block is as large
// as what it draws, and scrolls with what holds it. For a place where a canvas would be in the
// way: a side panel, a page that is itself a diagram, a scene inside a card (the switch layer
// draws its embedded scenes with the pieces below).
//
//   DiagramStaticNode    one card: placed by its parent, measuring its anchors; the geometry
//                        goes up once it changes, not per frame
//                        zIndex: what it is drawn over (DiagramDepth.js: the depth of its node); a
//                        background under the lines when absent; clip: where a container holding
//                        it cuts it (clipById of diagramPlacesGet)
//   DiagramStaticLine    one line between two measured ends
//   DiagramStaticLineLayers   the lines of a diagram: an svg per level of depth that has lines
//   DiagramStaticLabel   the label of a line, at its place along it
//   DiagramStatic        a whole diagram, from its data
//
// A container drawn still (a stack: card-diagram-impl.md#a-container) reads how it was placed from
// the render context's canvasStore, as on a canvas: the drawing gives it what it placed
// ({ containPlaced }, read only: nothing scrolls), and cuts what it holds where it does not fit
const pathElement = () => document.createElementNS('http://www.w3.org/2000/svg', 'path');

// a point along a line, by the part of its length (the label of a line)
export function pathPointAt(d, part) {
	const path = pathElement();
	path.setAttribute('d', d);
	const length = path.getTotalLength();
	return path.getPointAtLength(length * part);
}

// where the label of a line stands on its path: its distance from the source, else its part
export function pathLabelPointAt(d, label) {
	const path = pathElement();
	path.setAttribute('d', d);
	return path.getPointAtLength(labelLengthOf(path.getTotalLength(), label));
}

// the same, with the angle its words are turned by (label.orientation along: the line's there)
export function pathLabelPlaceAt(d, label) {
	const path = pathElement();
	path.setAttribute('d', d);
	return pathLabelPlaceOf(path, label);
}

export const DiagramStaticNode = observer(function DiagramStaticNode({ id, node, position, config, registry, onGeometry, zIndex, clip = null, className = 'doc-diagram-static-node' }) {
	const root = useRef(null);
	// the box scrolls only what its card really holds beyond it (DiagramNodeOverflow.js)
	const contentRef = useRef(null);
	useNodeOverflowWatch(contentRef);
	const searchMark = useDiagramSearchMark(id);
	const anchors = useRef(new Map());
	const refs = useRef(new Map());
	const anchorRef = useCallback((anchorId) => {
		if (!refs.current.has(anchorId)) {
			refs.current.set(anchorId, (element) => {
				if (element) anchors.current.set(anchorId, element);
				else anchors.current.delete(anchorId);
			});
		}
		return refs.current.get(anchorId);
	}, []);
	useLayoutEffect(() => {
		const measure = () => {
			const element = root.current;
			if (!element || !element.offsetWidth) return;
			const bounds = element.getBoundingClientRect();
			const scale = bounds.width / element.offsetWidth || 1;
			const handleList = (node.handles ?? []).flatMap((handle) => {
				const anchorDrawn = handleAnchorDrawnOf(node, handle);
				const target = anchorDrawn === 'body' ? element : anchors.current.get(anchorDrawn) ?? (anchorDrawn !== handle.anchor.target ? element : undefined);
				if (!target) return [];
				const point = handlePointMeasure(target, handle.anchor);
				return [{ id: handle.id, x: (point.x - bounds.left) / scale, y: (point.y - bounds.top) / scale, side: handle.anchor.side }];
			});
			onGeometry(id, handleList, { width: element.offsetWidth, height: element.offsetHeight });
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(root.current);
		return () => observer.disconnect();
	}, [id, node, onGeometry]);
	const visualization = useMemo(() => ({ nodeId: id, size: node.size, isEdit: false, anchorRef }), [id, node.size, anchorRef]);
	const width = node.isWidthFit ? 'max-content' : node.size.width === 'auto' ? node.sizeDefault.width : node.size.width;
	return (
		<div ref={root} className={className} data-id={id} data-link={node.link || undefined} data-search={searchMark.state ?? undefined} style={{ left: position.x, top: position.y, width, height: node.size.height === 'auto' ? undefined : node.size.height, zIndex: (zIndex ?? (node.isBackground ? -1 : 0)) || undefined, pointerEvents: node.isBackground ? 'none' : undefined, ...containClipStyleOf(clip) }}>
			<div ref={contentRef} className="doc-vis-node-content not-prose" style={nodeStyleVarsOf(node)}>
				<DiagramNodeContent id={id} node={node} config={config} registry={registry} anchorRef={anchorRef} visualization={visualization} />
			</div>
		</div>
	);
});

export const diagramStaticEndsOf = (source, target) => ({ sourceX: source.x, sourceY: source.y, sourcePosition: source.side, targetX: target.x, targetY: target.y, targetPosition: target.side });

const STATIC_MARKER_COLOR = '#64748b';
const staticMarkerColorOf = connection => (typeof connection.style?.stroke === 'string' ? connection.style.stroke : STATIC_MARKER_COLOR);
const staticMarkerScaleOf = connection => connection.markerScale ?? 1;
// a color and a size as a part of an id
const staticMarkerKeyOf = connection => `${staticMarkerColorOf(connection)}-${staticMarkerScaleOf(connection)}`.replace(/[^a-zA-Z0-9]/g, '_');

export function DiagramStaticLine({ connection, source, target, markerId }) {
	const d = connectionPathBuild(connection, diagramStaticEndsOf(source, target));
	return <path d={d} fill="none" style={connection.style} markerEnd={connection.markerEnd === 'none' || !markerId ? undefined : `url(#${markerId}-${staticMarkerKeyOf(connection)})`} />;
}

// the lines of a diagram without a canvas: one svg per level of depth that has lines (DiagramDepth.js),
// each with its z-index, so a line with a depth is over or under the cards as it says; a diagram
// that writes no depth has one svg, under its cards, as ever. lineList: [{ connection, source, target }]
export function DiagramStaticLineLayers({ lineList, zIndexByKey, markerId, className }) {
	const levelList = depthLineLevelListGet(lineList, zIndexByKey);
	if (levelList.length === 0) levelList.push({ zIndex: 0, lineList: [] });
	// an arrowhead in the color of its line, at its size: one marker for each color and size the lines have
	const markerList = [...new Map(lineList.map(({ connection }) => [staticMarkerKeyOf(connection), { color: staticMarkerColorOf(connection), scale: staticMarkerScaleOf(connection) }])).entries()];
	return levelList.map((level, index) => (
		<svg key={level.zIndex} className={className} style={level.zIndex ? { zIndex: level.zIndex } : undefined} aria-hidden="true">
			{index === 0 ? (
				<defs>
					{markerList.map(([key, { color, scale }]) => (
						<marker key={key} id={`${markerId}-${key}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth={8 * scale} markerHeight={8 * scale} markerUnits="userSpaceOnUse" orient="auto-start-reverse">
							<path d="M 0 0 L 10 5 L 0 10 z" fill={color} />
						</marker>
					))}
				</defs>
			) : null}
			{level.lineList.map(({ connection, source, target }) => <DiagramStaticLine key={connection.id} connection={connection} source={source} target={target} markerId={markerId} />)}
		</svg>
	));
}

// zIndex: over what it stands (the words of the lines stay over every card: above the highest depth)
export const DiagramStaticLabel = observer(function DiagramStaticLabel({ connection, source, target, zIndex, className = 'doc-diagram-static-label' }) {
	const searchState = useDiagramSearchMark('').lineStateOf(connection.id);
	const place = useMemo(() => {
		return pathLabelPlaceAt(connectionPathBuild(connection, diagramStaticEndsOf(source, target)), connection.label);
	}, [connection, source, target]);
	return <div className={`${className}${connection.link ? ' is-link' : ''}${labelCardClassOf(connection.label)}`} data-tone={labelCardToneOf(connection.label)} data-search={searchState ?? undefined} style={{ transform: `translate(${place.x}px, ${place.y}px) ${labelTransformOf(place.angle)}`, zIndex: zIndex || undefined }}>{labelIsCard(connection.label) ? <EdgeLabelCard label={connection.label}>{connection.label.text}</EdgeLabelCard> : connection.label.text}</div>;
});

// A whole diagram, still.
//
//   diagram       the data of a diagram ({ nodes, connections, defaults? }; version 1 when absent)
//   registry      the node registry its kinds come from
//   resolve       the resolver of registered components, when a node names one
//   padding       room around what is drawn, px
//   onNodeClick   (node, event): a click on a card that is not a background. a card with `link`
//                 shows a pointer; what a link opens is the caller's to say
//   onSize        ({ width, height, xOrigin, yOrigin }): the size of the block, and where the point
//                 (0, 0) of the diagram is drawn in it, when either changes. The block starts at what
//                 is drawn farthest up and left (less the padding), so a caller laying something of its
//                 own over the diagram places it from the origin, not from the block's corner
//   frame         { x, y }: the top left corner of the block, fixed, in the coordinates of the diagram
//                 (less the padding). Without it the block starts at what is drawn farthest up and
//                 left, so a card drawn larger (the mark of the one shown) moves everything else; with
//                 it nothing drawn moves the origin. The caller knows how far its cards may reach (a
//                 tree: its layout) and gives that; what reaches farther stands outside the block
//
// A node with no position written stands where the grid of the diagram puts it; a background
// written `around` other nodes follows them as they are measured. A line ends in an arrow unless
// the diagram says otherwise (markerEnd: none, of the line or of defaults.connection).
export const DiagramStatic = observer(function DiagramStatic({ diagram, registry, resolve, config = {}, padding = 0, frame = null, onNodeClick, onSize, className = '' }) {
	const markerId = `doc-diagram-arrow-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
	const load = useMemo(() => {
		try {
			return { graph: diagramNormalize({ version: 1, ...diagram }, registry, resolve) };
		} catch (error) {
			return { message: String(error?.message ?? error) };
		}
	}, [diagram, registry, resolve]);
	const [geometry, geometrySet] = useState({ handleById: {}, sizeById: {} });
	const onGeometry = useCallback((id, handleList, size) => {
		geometrySet((previous) => {
			const isHandleSame = JSON.stringify(previous.handleById[id]) === JSON.stringify(handleList);
			const sizeBefore = previous.sizeById[id];
			const isSizeSame = sizeBefore && Math.abs(sizeBefore.width - size.width) < 0.5 && Math.abs(sizeBefore.height - size.height) < 0.5;
			if (isHandleSame && isSizeSame) return previous;
			return { handleById: isHandleSame ? previous.handleById : { ...previous.handleById, [id]: handleList }, sizeById: isSizeSame ? previous.sizeById : { ...previous.sizeById, [id]: size } };
		});
	}, []);
	const graph = load.graph;
	// what is drawn over what: the z-index of each card and line, from their depths (DiagramDepth.js)
	const zIndexByKey = diagramDepthZIndexMapOf(graph);
	// the words of the lines stay over every card, also one with a depth
	const zIndexLabel = depthZIndexTopGet(zIndexByKey) ? depthZIndexTopGet(zIndexByKey) + 1 : 0;
	const place = useMemo(() => (graph ? diagramPlacesGet(graph.nodes, graph.layout, geometry.sizeById) : null), [graph, geometry.sizeById]);
	// its containers, as placed here, for their cards (only where it has some: a context of its own
	// would draw every card again at each measure)
	const contextOuter = useContext(DiagramRenderContext);
	const contextRender = useMemo(() => (place?.containById.size ? { ...contextOuter, canvasStore: { containPlaced: place.containById } } : contextOuter), [contextOuter, place]);
	const lineList = useMemo(() => {
		if (!graph) return [];
		const endOf = (endpoint) => {
			if (endpointIsDangling(endpoint)) return { x: endpoint.position.x, y: endpoint.position.y, side: 'left' };
			const position = place.positions.get(endpoint.nodeId);
			const handle = geometry.handleById[endpoint.nodeId]?.find((item) => item.id === endpoint.handleId);
			return position && handle ? { x: position.x + handle.x, y: position.y + handle.y, side: handle.side } : null;
		};
		return graph.connections.flatMap((connection) => {
			const source = endOf(connection.source);
			const target = endOf(connection.target);
			return source && target ? [{ connection, source, target }] : [];
		});
	}, [graph, place, geometry.handleById]);
	// as large as what it draws: the cards as measured (as written until then), and the lines
	const box = useMemo(() => {
		if (!graph) return { x: 0, y: 0, width: 0, height: 0 };
		const pointList = [];
		for (const node of graph.nodes) {
			const position = place.positions.get(node.id) ?? { x: 0, y: 0 };
			const size = nodeSizePlacedOf(geometry.sizeById[node.id] ?? { width: node.size.width === 'auto' ? node.sizeDefault.width : node.size.width, height: node.size.height === 'auto' ? node.sizeDefault.height : node.size.height }, place.sizeById.get(node.id));
			pointList.push(position, { x: position.x + size.width, y: position.y + size.height });
		}
		for (const { connection, source, target } of lineList) pointList.push(...routePathPolylineGet(connectionPathBuild(connection, diagramStaticEndsOf(source, target))));
		if (pointList.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
		const xMin = Number.isFinite(frame?.x) ? frame.x : Math.min(...pointList.map((point) => point.x));
		const yMin = Number.isFinite(frame?.y) ? frame.y : Math.min(...pointList.map((point) => point.y));
		return { x: xMin - padding, y: yMin - padding, width: Math.ceil(Math.max(...pointList.map((point) => point.x)) - xMin + padding * 2), height: Math.ceil(Math.max(...pointList.map((point) => point.y)) - yMin + padding * 2) };
	}, [graph, place, geometry.sizeById, lineList, padding, frame?.x, frame?.y]);
	useLayoutEffect(() => { onSize?.({ width: box.width, height: box.height, xOrigin: -box.x, yOrigin: -box.y }); }, [onSize, box.width, box.height, box.x, box.y]);
	if (load.message) return <div className="doc-er-diagram-message is-error" role="alert"><strong>The diagram could not be read.</strong><span>{load.message}</span></div>;
	const nodeClick = onNodeClick ? (event) => {
		const id = event.target.closest?.('.doc-diagram-static-node')?.dataset.id;
		const node = graph.nodes.find((item) => item.id === id);
		if (node && !node.isBackground) onNodeClick(node, event);
	} : undefined;
	return (
		<DiagramRenderContext.Provider value={contextRender}>
		<div className={`doc-diagram-static not-prose${className ? ` ${className}` : ''}`} style={{ width: box.width, height: box.height }} onClick={nodeClick}>
			<div className="doc-diagram-static-world" style={{ transform: `translate(${-box.x}px, ${-box.y}px)` }}>
				<DiagramStaticLineLayers className="doc-diagram-static-lines" lineList={lineList} zIndexByKey={zIndexByKey} markerId={markerId} />
				{graph.nodes.filter((node) => node.renderer.type !== 'scene-box').map((node) => (
					<DiagramStaticNode key={node.id} id={node.id} node={place.sizeById.has(node.id) ? { ...node, size: nodeSizePlacedOf(node.size, place.sizeById.get(node.id)) } : node} position={place.positions.get(node.id) ?? { x: 0, y: 0 }} zIndex={zIndexByKey.get(depthKeyOfNode(node.id))} clip={place.clipById.get(node.id)} config={config} registry={registry} onGeometry={onGeometry} />
				))}
				{lineList.filter(({ connection }) => connection.label.text).map(({ connection, source, target }) => <DiagramStaticLabel key={connection.id} connection={connection} source={source} target={target} zIndex={zIndexLabel} />)}
			</div>
			<DiagramPinLayer pinList={graph.pinList} registry={registry} config={config} />
		</div>
		</DiagramRenderContext.Provider>
	);
});
