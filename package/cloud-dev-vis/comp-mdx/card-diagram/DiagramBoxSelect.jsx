import { useContext, useEffect, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useReactFlow, useStoreApi } from '@xyflow/react';
import { DiagramRenderContext } from './DiagramRender.jsx';
import { routePathPolylineGet } from './DiagramRoute.js';
import { BOX_SELECT_MODE_LABEL, boxSelectKeyListOf, boxSelectOf, diagramCanvasPointerOf, selectKeyOfConnection, selectKeyOfNode } from './DiagramSelect.js';

// The box of selection (card-diagram-impl.md#selecting): a drag that starts on the empty canvas (or on a
// node the rule never selects) while editing draws a box when the pointer of whoever edits says so
// (DiagramSelect.js: diagramCanvasPointerOf, the component config DiagramCanvasDrag: box), or with Shift
// held whatever it says; what it takes is selected as it is dragged. Dragged from left to right it takes
// what DiagramBoxLeftToRight says (inside it whole, by default: a solid frame), from right to left what
// DiagramBoxRightToLeft says (what it touches: a dashed frame). Ctrl/⌘ held as it starts adds to what
// was selected. Escape gives it up, what was selected before put back.
//
// Drawn inside React Flow (over the nodes, in pixels of its box), listening to the pane itself. A press
// it takes is kept from React Flow (its default prevented: no mouse event follows, so the camera does
// not move); any other press is React Flow's, which pans: a plain drag where DiagramCanvasDrag is pan,
// Space + drag and the middle button always. No box starts where the rule lets a box take nothing, or
// while a feature takes the drag (a tool armed: a session's paneDragIsOwn).
const BOX_DRAG_THRESHOLD = 4;
const isInTextField = target => Boolean(target?.isContentEditable) || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName);

export const DiagramBoxSelect = observer(function DiagramBoxSelect() {
	const { editor, edgeGeometry, config } = useContext(DiagramRenderContext);
	const pointerRef = useRef(null);
	pointerRef.current = diagramCanvasPointerOf(config?.compConfig);
	const storeApi = useStoreApi();
	const { screenToFlowPosition } = useReactFlow();
	const [frame, frameSet] = useState(null);
	const editorRef = useRef(editor);
	editorRef.current = editor;
	useEffect(() => {
		const domNode = storeApi.getState().domNode;
		if (!domNode) return undefined;
		let isSpaceDown = false;
		let press = null;
		// the things of the canvas a box may take, where they are drawn (units of the canvas)
		const candidateListGet = () => {
			const candidateList = [];
			for (const [id, internal] of storeApi.getState().nodeLookup) {
				if (internal.type !== 'visualizationNode' || internal.hidden || internal.data?.node?.isDerived) continue;
				const width = internal.measured?.width;
				const height = internal.measured?.height;
				if (!width || !height) continue;
				candidateList.push({ key: selectKeyOfNode(id), rect: { x: internal.internals.positionAbsolute.x, y: internal.internals.positionAbsolute.y, width, height } });
			}
			for (const [id, geometry] of edgeGeometry ?? []) {
				const pointList = geometry?.d ? routePathPolylineGet(geometry.d) : [];
				if (pointList.length) candidateList.push({ key: selectKeyOfConnection(id), pointList });
			}
			return candidateList;
		};
		const pointerDown = (event) => {
			const editorNow = editorRef.current;
			if (event.button !== 0 || isSpaceDown || !(pointerRef.current.drag === 'box' || event.shiftKey) || !editorNow?.boxSelectIsAllowed?.()) return;
			// the empty canvas, or a node the rule never selects (a backdrop: CardDiagram.jsx does not grab it)
			const nodeElement = event.target.closest?.('.react-flow__node');
			const isEmpty = event.target.classList?.contains('react-flow__pane')
				|| (Boolean(nodeElement) && !isInTextField(event.target) && !event.target.closest('.react-flow__handle, button') && !editorNow.store.selectGestureIsAllowed(selectKeyOfNode(nodeElement.dataset.id), 'click'));
			if (!isEmpty) return;
			// the press is the box's: React Flow sees no mouse press, so it does not pan meanwhile
			event.preventDefault();
			press = {
				pointerId: event.pointerId, element: event.target, clientX: event.clientX, clientY: event.clientY,
				start: screenToFlowPosition({ x: event.clientX, y: event.clientY }),
				isAdded: event.ctrlKey || event.metaKey,
				keyListBefore: editorNow.store.selectKeyList, isActive: false, candidateList: null,
			};
		};
		const pointerMove = (event) => {
			if (!press || event.pointerId !== press.pointerId || press.isCancelled) return;
			const editorNow = editorRef.current;
			if (!press.isActive) {
				if (Math.hypot(event.clientX - press.clientX, event.clientY - press.clientY) < BOX_DRAG_THRESHOLD) return;
				press.isActive = true;
				press.element.setPointerCapture?.(press.pointerId);
				window.getSelection?.()?.removeAllRanges();
				press.candidateList = candidateListGet();
				editorNow.boxSelectStart();
			}
			const end = screenToFlowPosition({ x: event.clientX, y: event.clientY });
			const box = boxSelectOf(press.start, end, pointerRef.current);
			editorNow.boxSelectApply(boxSelectKeyListOf(box, press.candidateList, editorNow.store.selectPolicy, editorNow.store.selectTypeOf), { isAdded: press.isAdded, keyListBefore: press.keyListBefore });
			const rect = domNode.getBoundingClientRect();
			frameSet({
				left: Math.min(event.clientX, press.clientX) - rect.left, top: Math.min(event.clientY, press.clientY) - rect.top,
				width: Math.abs(event.clientX - press.clientX), height: Math.abs(event.clientY - press.clientY), mode: box.mode,
			});
		};
		// the click the browser sends as the pointer goes up after a box is no click (on the empty canvas
		// it would let go of what the box took): taken before anything sees it, as d3-drag does after a drag
		const clickSwallow = () => {
			const swallow = (event) => { event.stopPropagation(); event.preventDefault(); };
			window.addEventListener('click', swallow, true);
			setTimeout(() => window.removeEventListener('click', swallow, true), 0);
		};
		// the box given up (Escape, the pointer lost): what was selected put back; the press is kept
		// until the pointer goes up, so its release is no click either
		const cancel = () => {
			if (!press?.isActive || press.isCancelled) return;
			press.isCancelled = true;
			frameSet(null);
			editorRef.current?.boxSelectEnd({ isCancelled: true, keyListBefore: press.keyListBefore });
		};
		const pointerUp = (event) => {
			if (!press || event.pointerId !== press.pointerId) return;
			const pressEnded = press;
			press = null;
			frameSet(null);
			if (!pressEnded.isActive) return;
			pressEnded.element.releasePointerCapture?.(pressEnded.pointerId);
			clickSwallow();
			if (!pressEnded.isCancelled) editorRef.current?.boxSelectEnd({ keyListBefore: pressEnded.keyListBefore });
		};
		const pointerCancel = (event) => { if (press && event.pointerId === press.pointerId) { cancel(); press = null; } };
		// Escape gives the box up (taken before the editor, which would let go of what is selected)
		const keyDown = (event) => {
			if (event.code === 'Space' && !isInTextField(event.target)) isSpaceDown = true;
			if (event.key === 'Escape' && press?.isActive && !press.isCancelled) {
				event.preventDefault();
				event.stopPropagation();
				cancel();
			}
		};
		const keyUp = (event) => { if (event.code === 'Space') isSpaceDown = false; };
		const blur = () => { isSpaceDown = false; };
		domNode.addEventListener('pointerdown', pointerDown);
		domNode.addEventListener('pointermove', pointerMove);
		domNode.addEventListener('pointerup', pointerUp);
		domNode.addEventListener('pointercancel', pointerCancel);
		window.addEventListener('keydown', keyDown, true);
		window.addEventListener('keyup', keyUp, true);
		window.addEventListener('blur', blur);
		return () => {
			domNode.removeEventListener('pointerdown', pointerDown);
			domNode.removeEventListener('pointermove', pointerMove);
			domNode.removeEventListener('pointerup', pointerUp);
			domNode.removeEventListener('pointercancel', pointerCancel);
			window.removeEventListener('keydown', keyDown, true);
			window.removeEventListener('keyup', keyUp, true);
			window.removeEventListener('blur', blur);
			cancel();
		};
	}, [storeApi, screenToFlowPosition, edgeGeometry]);
	if (!frame) return null;
	return <div className={`doc-vis-box-select is-${frame.mode}`} style={{ left: frame.left, top: frame.top, width: frame.width, height: frame.height }} role="presentation" title={BOX_SELECT_MODE_LABEL[frame.mode]}>
		<span className="doc-vis-box-select-mode">{BOX_SELECT_MODE_LABEL[frame.mode]}</span>
	</div>;
});
