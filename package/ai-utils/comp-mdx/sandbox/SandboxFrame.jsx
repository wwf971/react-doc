import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { LoaderCircle } from '../../../../main/frontend/UICommon.js';
import { sandboxKeyMake } from './sandbox-check.js';
import { SANDBOX_FRAME_ATTR, sandboxDocumentBuild } from './sandbox-document.js';
import { SANDBOX_RUNTIME_TEXT_LIST } from './sandbox-runtime.js';
import { drawThemeRead, drawThemeSameIs } from './sandbox-theme.js';
import { aiWord as w } from '../word/ai-word.js';
import './Sandbox.css';

// A program drawn in a frame of its own (../../doc/README.md#the-frame-a-drawing-runs-in), where
// it stands: as wide as its place, as high as what it draws (up to heightMax, then its inside
// scrolls), in the look of the page, which it follows when the page changes it (light, dark).
//
//   <SandboxFrame program={program} programKey={text} heightMax={720} title="…" onState={(state) => …} />
//     program      { main, registry, props } (../tool/component-program.js)
//     programKey   a text that changes when the program does (the frame is made anew then)
//     onState      { status: loading | drawn | error | left, message, width, height, widthPlace }:
//                  error = it threw (before it was drawn, or later: isLater); left = it went to
//                  another address (a link it opened): the frame is taken away
//
// It is told only what the frame says through postMessage, from that frame (its window) with its
// key, and reads nothing else of it: sizes as numbers, an error as words.

const HEIGHT_LOADING = 44;

export function SandboxFrame({ program, programKey, heightMax = 0, title = '', onState, className = '' }) {
	const hostRef = useRef(null);
	const frameRef = useRef(null);
	const loadCountRef = useRef(0);
	const themeRef = useRef(null);
	const onStateRef = useRef(onState);
	onStateRef.current = onState;
	const [made, madeSet] = useState(null);
	// light or dark: the frame and its element say the same, or the browser paints the frame opaque
	const [scheme, schemeSet] = useState('light');
	const [view, viewSet] = useState({ status: 'loading', message: '', height: 0, width: 0, widthPlace: 0, isLater: false });

	// the document of the frame: made once its place is there (the look is read from it)
	useLayoutEffect(() => {
		if (!hostRef.current || !program) return;
		const theme = drawThemeRead(hostRef.current);
		themeRef.current = theme;
		schemeSet(theme.scheme);
		const key = sandboxKeyMake();
		loadCountRef.current = 0;
		madeSet({ key, srcdoc: sandboxDocumentBuild({ program, theme, runtimeText: SANDBOX_RUNTIME_TEXT_LIST, key }) });
		viewSet({ status: 'loading', message: '', height: 0, width: 0, widthPlace: 0, isLater: false });
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [programKey]);

	useEffect(() => {
		if (!made) return undefined;
		const heard = (event) => {
			const frame = frameRef.current;
			if (!frame || event.source !== frame.contentWindow) return;
			const data = event.data;
			if (!data || typeof data !== 'object' || data.key !== made.key) return;
			if (data.type === 'rendered' || data.type === 'size') {
				const height = Math.max(0, Math.round(Number(data.height) || 0));
				viewSet((before) => ({
					...before,
					// an error said stays said: a size told after it changes nothing of it
					status: before.status === 'error' || before.status === 'left' ? before.status : 'drawn',
					height, width: Math.round(Number(data.width) || 0), widthPlace: Math.round(Number(data.widthPlace) || 0),
				}));
			} else if (data.type === 'error') {
				viewSet((before) => ({ ...before, status: 'error', message: String(data.message ?? '').slice(0, 2000), isLater: data.isLater === true || before.status === 'drawn' }));
			}
		};
		window.addEventListener('message', heard);
		return () => window.removeEventListener('message', heard);
	}, [made]);

	// the look of the page followed: its root changing class, style or theme says light or dark anew
	useEffect(() => {
		if (!made || typeof MutationObserver !== 'function') return undefined;
		const root = document.documentElement;
		const observer = new MutationObserver(() => {
			const theme = drawThemeRead(hostRef.current);
			if (drawThemeSameIs(theme, themeRef.current)) return;
			themeRef.current = theme;
			schemeSet(theme.scheme);
			frameRef.current?.contentWindow?.postMessage({ key: made.key, type: 'theme', theme }, '*');
		});
		observer.observe(root, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
		return () => observer.disconnect();
	}, [made]);

	useEffect(() => {
		onStateRef.current?.(view);
	}, [view]);

	const isLeft = view.status === 'left';
	const isLoading = view.status === 'loading';
	const heightShown = isLoading ? HEIGHT_LOADING : view.height;
	const height = heightMax > 0 ? Math.min(heightShown, heightMax) : heightShown;
	return (
		<div ref={hostRef} className={`ai-draw-frame-host${className ? ` ${className}` : ''}`} data-status={view.status}>
			{made && !isLeft ? (
				<iframe
					ref={frameRef}
					className="ai-draw-frame"
					title={title || w('A drawing')}
					sandbox={SANDBOX_FRAME_ATTR.sandbox}
					referrerPolicy={SANDBOX_FRAME_ATTR.referrerPolicy}
					srcDoc={made.srcdoc}
					style={{ height: `${Math.max(view.status === 'error' && !view.isLater ? 0 : 1, height)}px`, colorScheme: scheme }}
					// its document is the one written here: a second load is the frame gone to another address
					onLoad={() => {
						loadCountRef.current += 1;
						if (loadCountRef.current > 1) viewSet((before) => ({ ...before, status: 'left', message: w('The drawing tried to open another address: it was stopped') }));
					}}
				/>
			) : null}
			{isLoading ? (
				<span className="doc-status ai-draw-frame-wait" data-tone="busy">
					<LoaderCircle className="doc-spin" size={12} aria-hidden="true" />
					{w('Drawing')}
				</span>
			) : null}
		</div>
	);
}
