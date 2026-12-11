import { SANDBOX_FRAME_ATTR, SANDBOX_MESSAGE_KEY, sandboxDocumentBuild } from './sandbox-document.js';
import { SANDBOX_RUNTIME_TEXT_LIST } from './sandbox-runtime.js';
import { drawThemeRead } from './sandbox-theme.js';

// A program drawn once where nobody sees it, to say whether it draws (../../doc/README.md#the-frame-a-drawing-runs-in):
// what a tool checks before it answers the model. The same frame as a drawing shown (the same
// sandbox, the same rules), placed out of sight, removed once it answered.
//
//   sandboxRenderCheck(program, { signal, width, timeoutMs, settleMs, themeElement })
//     -> { code: 0, message: '', data: { width, height, widthPlace } }
//      | { code: -1, message }         it threw: what, and in which component; or it went to
//                                      another address (its frame loaded a second document)
//      | { code: -2, message }         it said nothing in time (it never finished drawing)
//     width       the width of the place it will be drawn in (px): the chat column
//     settleMs    how long after it was drawn an error still counts (an effect that throws)

const WIDTH_DEFAULT = 640;
const TIMEOUT_MS = 6000;
const SETTLE_MS = 400;

let keyCount = 0;
export function sandboxKeyMake() {
	keyCount += 1;
	return `${SANDBOX_MESSAGE_KEY}:${Date.now().toString(36)}:${keyCount}:${Math.random().toString(36).slice(2, 8)}`;
}

export function sandboxRenderCheck(program, { signal, width = WIDTH_DEFAULT, timeoutMs = TIMEOUT_MS, settleMs = SETTLE_MS, themeElement } = {}) {
	if (typeof document === 'undefined' || !document.body) return Promise.resolve({ code: -5, message: 'no frame can be made here' });
	return new Promise((resolve) => {
		const key = sandboxKeyMake();
		const frame = document.createElement('iframe');
		frame.setAttribute('sandbox', SANDBOX_FRAME_ATTR.sandbox);
		frame.setAttribute('referrerpolicy', SANDBOX_FRAME_ATTR.referrerPolicy);
		frame.setAttribute('aria-hidden', 'true');
		frame.setAttribute('tabindex', '-1');
		frame.title = 'drawing check';
		// out of sight, of the width it will have: in the page, so it is drawn at all
		Object.assign(frame.style, {
			position: 'fixed', left: '0', top: '0', width: `${Math.max(240, Math.round(Number(width) || WIDTH_DEFAULT))}px`, height: '200px',
			border: '0', opacity: '0', pointerEvents: 'none', zIndex: '-1', contain: 'strict',
		});
		let result = null;
		let settleTimer = null;
		const done = (answer) => {
			if (result) return;
			result = answer;
			window.removeEventListener('message', heard);
			signal?.removeEventListener?.('abort', stopped);
			clearTimeout(timer);
			clearTimeout(settleTimer);
			frame.remove();
			resolve(answer);
		};
		const heard = (event) => {
			if (event.source !== frame.contentWindow) return;
			const data = event.data;
			if (!data || typeof data !== 'object' || data.key !== key) return;
			if (data.type === 'error') {
				done({ code: -1, message: String(data.message ?? 'it threw').slice(0, 2000) });
				return;
			}
			if (data.type === 'rendered' && !settleTimer) {
				const size = { width: Number(data.width) || 0, height: Number(data.height) || 0, widthPlace: Number(data.widthPlace) || 0 };
				// an effect that throws right after it was drawn counts: wait a moment for one
				settleTimer = setTimeout(() => done({ code: 0, message: '', data: size }), settleMs);
			}
		};
		const stopped = () => done({ code: -11, message: 'stopped' });
		// its document is the one written here: a second load is the frame gone to another address
		let loadCount = 0;
		frame.addEventListener('load', () => {
			loadCount += 1;
			if (loadCount > 1) done({ code: -1, message: 'it went to another address: a drawing stays in its frame, and opens no address' });
		});
		const timer = setTimeout(() => done({ code: -2, message: `it did not finish drawing within ${Math.round(timeoutMs / 100) / 10} s` }), timeoutMs);
		window.addEventListener('message', heard);
		signal?.addEventListener?.('abort', stopped, { once: true });
		frame.srcdoc = sandboxDocumentBuild({ program, theme: drawThemeRead(themeElement ?? document.body), runtimeText: SANDBOX_RUNTIME_TEXT_LIST, key });
		document.body.appendChild(frame);
	});
}
