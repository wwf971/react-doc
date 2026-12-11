import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { SegmentedControl } from '@wwf971/react-comp-misc';
import { PanelPopup } from '../../../../main/comp-doc/popup/PanelPopup.jsx';
import { PanelRight, PictureInPicture2, X } from '../../../../main/frontend/UICommon.js';
import { ASSISTANT_PLACEMENT_POPUP, ASSISTANT_PLACEMENT_SIDE } from './AssistantPlaceStore.js';
import { aiWord as w } from '../word/ai-word.js';
import './AssistantDock.css';

// Where an assistant panel stands in the app it works in (../../doc/README.md#where-the-panel-stands):
// beside what it works on, or floating over it. The host puts the dock LAST in the row of what the
// assistant works on (a flex row), and gives it the panel as a function:
//
//   <div className="my-app-row">            display: flex
//     <main className="my-app-main">…</main>   flex: 1 1 0; min-width: 0
//     <AssistantDock data={{ store }} config={{ title: 'Assistant', panelId: 'myAssistant' }}>
//       {({ placement, headTrailing }) => <AssistantPanel … config={{ title: placement === 'side' ? 'Assistant' : '', headTrailing }} />}
//     </AssistantDock>
//   </div>
//
//   side    a column of the row, at its right, as wide as the person dragged its left edge
//           (store.sideWidth, kept); the row gives the rest to what stands before it
//   popup   the page's dialog, floating and modeless (PanelPopup isModeless): moved by its head,
//           resized by its edges, the app in use under it; nothing of it stands in the row
//
// The row is measured: where it leaves what stands before the dock less than config.mainWidthMin
// beside a side of the least width, the panel floats whatever was chosen, and the switch says why.
//
//   data.store          the AssistantPlaceStore
//   config.title        what the panel is called (the head of the popup; a side says it in its own head)
//   config.panelId      the popup, for the place and size the page keeps of it
//   config.mainWidthMin the least width of what stands before the dock, beside a side (520)
//   config.className    the host's class on the side column and on the popup (its look, its variables)
//   children            ({ placement, headTrailing }) -> the panel. headTrailing: beside the app, the
//                       switch of the placement and the button that hides the panel, which the panel
//                       puts at the right end of its head; floating, null: the switch stands in the
//                       head of the dialog, beside its own buttons

const MAIN_WIDTH_MIN_DEFAULT = 520;

// the switch of the placement (a state: the one shown is marked), and the way out of a side
export const AssistantPlaceControl = observer(function AssistantPlaceControl({ store, isCloseShown }) {
	const isFit = store.isSideFit;
	return (
		<span className="ai-assistant-place-control">
			<span className="ai-assistant-place-switch" title={isFit ? w('Where this panel stands: beside what it works on, or floating over it') : w('There is no room for this panel beside what it works on here: it floats')}>
				<SegmentedControl
					data={{
						valueSelected: store.placementShown,
						segList: [
							{ value: ASSISTANT_PLACEMENT_SIDE, labelText: <span className="ai-assistant-place-seg" title={w('Beside what it works on')} aria-label={w('Beside')}><PanelRight size={14} aria-hidden="true" /></span> },
							{ value: ASSISTANT_PLACEMENT_POPUP, labelText: <span className="ai-assistant-place-seg" title={w('Floating over it')} aria-label={w('Floating')}><PictureInPicture2 size={14} aria-hidden="true" /></span> },
						],
					}}
					config={{ widthModeSegment: 'equal', isDisabled: !isFit, classNameTrack: 'ai-assistant-place-track' }}
					onEvent={(_eventType, eventData) => {
						if (eventData?.valueSelected) store.placementSet(eventData.valueSelected);
					}}
				/>
			</span>
			{isCloseShown ? (
				<button type="button" className="doc-button-icon" title={w('Hide the panel: the conversation stays as it is')} aria-label={w('Hide the panel')} onClick={store.close}>
					<X size={14} aria-hidden="true" />
				</button>
			) : null}
		</span>
	);
});

export const AssistantDock = observer(function AssistantDock({ data = {}, config = {}, children }) {
	const store = data.store;
	const markRef = useRef(null);
	const dragRef = useRef(null);
	const [isDragging, isDraggingSet] = useState(false);
	const mainWidthMin = config.mainWidthMin ?? MAIN_WIDTH_MIN_DEFAULT;

	// the row the dock stands in, measured: whether a side of the least width leaves the rest enough
	useLayoutEffect(() => {
		const row = markRef.current?.parentElement;
		if (!row || !store) return undefined;
		const measure = () => store.sideFitSet(row.getBoundingClientRect().width - store.sideWidthMin >= mainWidthMin);
		measure();
		if (typeof ResizeObserver !== 'function') return undefined;
		const observerResize = new ResizeObserver(measure);
		observerResize.observe(row);
		return () => observerResize.disconnect();
	}, [store, mainWidthMin]);

	// a drag of the left edge of the side: its width follows the pointer, and is kept when it ends
	useEffect(() => {
		if (!isDragging) return undefined;
		const move = (event) => {
			const drag = dragRef.current;
			if (!drag) return;
			// never so wide that what stands before it has less than its least width
			const widthMax = Math.max(store.sideWidthMin, drag.rowWidth - mainWidthMin);
			store.sideWidthSet(Math.min(widthMax, drag.width + (drag.x - event.clientX)), false);
		};
		const end = () => {
			dragRef.current = null;
			isDraggingSet(false);
			store.sideWidthSet(store.sideWidth, true);
		};
		window.addEventListener('pointermove', move);
		window.addEventListener('pointerup', end);
		window.addEventListener('pointercancel', end);
		return () => {
			window.removeEventListener('pointermove', move);
			window.removeEventListener('pointerup', end);
			window.removeEventListener('pointercancel', end);
		};
	}, [isDragging, store, mainWidthMin]);

	if (!store) return null;
	const placement = store.placementShown;
	// what stands in the row whatever is shown: the row is found from it
	const mark = <span ref={markRef} className="ai-assistant-dock-mark" hidden />;
	if (!store.isOpen) return mark;

	if (placement === ASSISTANT_PLACEMENT_POPUP) {
		return (
			<>
				{mark}
				<PanelPopup
					panelId={config.panelId || 'aiAssistant'}
					title={config.title || w('Assistant')}
					isOpen
					isModeless
					onClose={store.close}
					className={`ai-assistant-popup${config.className ? ` ${config.className}` : ''}`}
					bodyClassName="ai-assistant-popup-body"
					headerRightContent={<AssistantPlaceControl store={store} isCloseShown={false} />}
				>
					{typeof children === 'function' ? children({ placement, headTrailing: null }) : children}
				</PanelPopup>
			</>
		);
	}

	const resizeKeyDown = (event) => {
		if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
		event.preventDefault();
		store.sideWidthSet(store.sideWidth + (event.key === 'ArrowLeft' ? 24 : -24));
	};
	return (
		<>
			{mark}
			<aside
				className={`ai-assistant-side${config.className ? ` ${config.className}` : ''}`}
				data-dragging={isDragging ? '' : undefined}
				style={{ width: `${store.sideWidth}px` }}
				aria-label={config.title || w('Assistant')}
			>
				<div
					className="ai-assistant-side-resize"
					role="separator"
					aria-orientation="vertical"
					aria-label={w('The width of the panel')}
					aria-valuenow={store.sideWidth}
					aria-valuemin={store.sideWidthMin}
					aria-valuemax={store.sideWidthMax}
					tabIndex={0}
					title={w('Drag: the width of the panel')}
					onKeyDown={resizeKeyDown}
					onPointerDown={(event) => {
						if (event.button !== 0) return;
						event.preventDefault();
						const row = markRef.current?.parentElement;
						dragRef.current = { x: event.clientX, width: store.sideWidth, rowWidth: row ? row.getBoundingClientRect().width : Infinity };
						isDraggingSet(true);
					}}
				/>
				<div className="ai-assistant-side-body">{typeof children === 'function' ? children({ placement, headTrailing: <AssistantPlaceControl store={store} isCloseShown /> }) : children}</div>
			</aside>
		</>
	);
});
