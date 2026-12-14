import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './AreaPick.css';

// A part of what the page draws, dragged out by the person (../../doc/README.md#a-part-dragged-out):
// to put a picture of it into their message, and ask about exactly that place. While it is asked
// for, a layer lies over the window: a drag that begins on the element draws a frame, and letting
// go hands the part under it; Esc, or a press beside the element, gives up. What lies under the
// layer takes no press meanwhile, so nothing of the app is selected, opened or moved.
//
//   data.elementGet()   the element a part is dragged out of (what the assistant works on, as drawn)
//   data.boundGet?()    a rect of the window (client px) the part stays in: what is seen of the
//                       element where it scrolls inside something. absent: the window
//   config.hint         what the layer says at its top (the host's words, in its language)
//   config.className    the host's class on the layer (its look)
//   onEvent('pick', { rect })   rect: the part in client px ({ left, top, right, bottom }), inside the
//                               element and its bound. the host makes of it what it counts in
//                               (dom-shot.js domShotRectOfClient: px of the element)
//   onEvent('cancel', {})       the person gave up

// a drag shorter than this is a press: nothing is picked
const DRAG_MIN_PX = 6;

export function AreaPick({ data = {}, config = {}, onEvent }) {
	const [frame, frameSet] = useState(null);
	const dragRef = useRef(null);

	// what a part may be dragged out of: the element, where it is seen
	const boundGet = () => {
		const rect = data.elementGet?.()?.getBoundingClientRect();
		if (!rect) return null;
		const seen = data.boundGet?.() ?? { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
		const bound = { left: Math.max(rect.left, seen.left), top: Math.max(rect.top, seen.top), right: Math.min(rect.right, seen.right), bottom: Math.min(rect.bottom, seen.bottom) };
		return bound.right > bound.left && bound.bottom > bound.top ? bound : null;
	};

	useEffect(() => {
		const keyDown = (event) => {
			if (event.key !== 'Escape') return;
			event.preventDefault();
			event.stopPropagation();
			onEvent?.('cancel', {});
		};
		window.addEventListener('keydown', keyDown, true);
		return () => window.removeEventListener('keydown', keyDown, true);
	}, [onEvent]);

	const rectGet = (drag, x, y) => {
		const bound = boundGet();
		if (!bound) return null;
		const clampX = (value) => Math.min(bound.right, Math.max(bound.left, value));
		const clampY = (value) => Math.min(bound.bottom, Math.max(bound.top, value));
		return { left: Math.min(clampX(drag.x), clampX(x)), top: Math.min(clampY(drag.y), clampY(y)), right: Math.max(clampX(drag.x), clampX(x)), bottom: Math.max(clampY(drag.y), clampY(y)) };
	};

	const pointerDown = (event) => {
		if (event.button !== 0) return;
		const bound = boundGet();
		const isOn = bound && event.clientX >= bound.left && event.clientX <= bound.right && event.clientY >= bound.top && event.clientY <= bound.bottom;
		// a press beside the element gives up
		if (!isOn) {
			onEvent?.('cancel', {});
			return;
		}
		event.preventDefault();
		event.currentTarget.setPointerCapture(event.pointerId);
		dragRef.current = { x: event.clientX, y: event.clientY };
		frameSet(null);
	};
	const pointerMove = (event) => {
		if (dragRef.current) frameSet(rectGet(dragRef.current, event.clientX, event.clientY));
	};
	const pointerUp = (event) => {
		const drag = dragRef.current;
		dragRef.current = null;
		if (!drag) return;
		const rect = rectGet(drag, event.clientX, event.clientY);
		if (!rect || rect.right - rect.left < DRAG_MIN_PX || rect.bottom - rect.top < DRAG_MIN_PX) {
			frameSet(null);
			return;
		}
		onEvent?.('pick', { rect });
	};

	return createPortal(
		<div className={`ai-area-pick${config.className ? ` ${config.className}` : ''}`} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={() => { dragRef.current = null; frameSet(null); }}>
			{config.hint ? <p className="ai-area-pick-hint" role="status">{config.hint}</p> : null}
			{frame ? <span className="ai-area-pick-frame" style={{ left: `${frame.left}px`, top: `${frame.top}px`, width: `${frame.right - frame.left}px`, height: `${frame.bottom - frame.top}px` }} /> : null}
		</div>,
		document.body,
	);
}
