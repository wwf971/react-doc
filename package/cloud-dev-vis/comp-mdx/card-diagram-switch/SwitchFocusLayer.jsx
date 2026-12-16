import { useId, useLayoutEffect, useRef } from 'react';
import { observer } from 'mobx-react-lite';
import { ViewportPortal } from '@xyflow/react';
import { ChevronDown, ChevronRight, LocateFixed } from '../../../../main/frontend/UICommon.js';
import { switchFocusParagraphListOf, switchFocusWordsOf } from './SwitchFocus.js';

// The focus of a scene over its canvas (SwitchFocus.js, card-diagram-flexible-switch.md#focus): the rest of the scene
// veiled, the part chosen framed, the card explaining it, the line between the two. Drawn in the world of the canvas, so
// the camera moves them with the scene and a picture of the scene holds them. It answers no click: the card's words can
// be selected. The card may stand over another part of the scene: that part is veiled
export const SwitchFocusLayer = observer(function SwitchFocusLayer({ store }) {
	const cardRef = useRef(null);
	const maskId = `doc-switch-focus-veil-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
	const path = store.pathFlow;
	const focus = !store.mask && path === store.pathCurrent ? store.focusOf(path) : null;
	const geometry = focus ? store.focusGeometryOf(path, focus) : null;
	const words = switchFocusWordsOf(store.language);
	useLayoutEffect(() => {
		const element = cardRef.current;
		if (!element || !focus) return;
		store.focusCardMeasured(path, focus.id, { width: element.offsetWidth, height: element.offsetHeight });
	});
	if (!focus || !geometry?.frame) return null;
	const { frame, card, line } = geometry;
	// the veil: over the scene and far around it, a hole where the frame is
	const box = store.sceneBoxGet(path);
	const margin = Math.max(box.width, box.height, card.width) * 3;
	const veil = { x: box.x - margin, y: box.y - margin, width: box.width + 2 * margin, height: box.height + 2 * margin };
	const paragraphList = switchFocusParagraphListOf(focus.text);
	const rowList = focus.rowList ?? [];
	return (
		<ViewportPortal>
			<svg className="doc-switch-focus-veil" style={{ transform: `translate(${veil.x}px, ${veil.y}px)` }} width={veil.width} height={veil.height} aria-hidden="true">
				<defs>
					<mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width={veil.width} height={veil.height}>
						<rect x="0" y="0" width={veil.width} height={veil.height} fill="white" />
						<rect x={frame.x - veil.x} y={frame.y - veil.y} width={frame.width} height={frame.height} rx="10" fill="black" />
					</mask>
				</defs>
				<rect x="0" y="0" width={veil.width} height={veil.height} mask={`url(#${maskId})`} />
			</svg>
			<div className="doc-switch-focus-frame" style={{ transform: `translate(${frame.x}px, ${frame.y}px)`, width: frame.width, height: frame.height }} aria-hidden="true" />
			{line ? (
				<svg className="doc-switch-focus-line" style={{ transform: `translate(${Math.min(line.from.x, line.to.x) - 8}px, ${Math.min(line.from.y, line.to.y) - 8}px)` }}
					width={Math.abs(line.to.x - line.from.x) + 16} height={Math.abs(line.to.y - line.from.y) + 16} aria-hidden="true">
					{(() => {
						const left = Math.min(line.from.x, line.to.x) - 8;
						const top = Math.min(line.from.y, line.to.y) - 8;
						return <>
							<line x1={line.from.x - left} y1={line.from.y - top} x2={line.to.x - left} y2={line.to.y - top} />
							<circle cx={line.from.x - left} cy={line.from.y - top} r={4} />
						</>;
					})()}
				</svg>
			) : null}
			<section ref={cardRef} className="doc-switch-focus-card nopan nowheel" style={{ transform: `translate(${card.x}px, ${card.y}px)`, width: card.width }} aria-live="polite">
				<h4 className="doc-switch-focus-card-title">{focus.title || focus.label || focus.id}</h4>
				{paragraphList.map((text, index) => <p key={index} className="doc-switch-focus-card-text">{text}</p>)}
				{rowList.length ? (
					<div className="doc-switch-focus-card-rows" role="table">
						{focus.rowHead ? (
							<div className="doc-switch-focus-card-row is-head" role="row">
								<span role="columnheader">{focus.rowHead[0]}</span>
								<span role="columnheader">{focus.rowHead[1]}</span>
							</div>
						) : null}
						{rowList.map((row, index) => (
							<div key={index} className="doc-switch-focus-card-row" role="row">
								<span className="doc-switch-focus-card-key" role="cell">{row.label}</span>
								<span role="cell">{row.text}</span>
							</div>
						))}
					</div>
				) : null}
				{geometry.missingList.length ? <p className="doc-switch-focus-card-missing">{words.missing} {geometry.missingList.join(', ')}</p> : null}
			</section>
		</ViewportPortal>
	);
});

// The panel choosing the focus of the scene shown: over the canvas, at its right, in the strip the camera leaves it
// (SwitchStore.cameraFitBoxGet). The whole scene first, then each focus; the one shown marked. Folded, its head alone
export const SwitchFocusPanel = observer(function SwitchFocusPanel({ store }) {
	const focusList = store.sceneEdit || !store.isCameraReady ? [] : store.focusListOf(store.pathCurrent);
	if (!focusList.length) return null;
	const words = switchFocusWordsOf(store.language);
	const focusId = store.focusOf(store.pathCurrent)?.id ?? '';
	const isFolded = store.isFocusPanelFolded;
	const choose = (id) => { if (!store.plan || id !== focusId) void store.focusSet(id || null); };
	return (
		<nav className={`doc-switch-focus-panel nodrag nopan nowheel${isFolded ? ' is-folded' : ''}`} aria-label={words.heading}>
			<button type="button" className="doc-switch-focus-panel-head" aria-expanded={!isFolded} title={isFolded ? words.open : words.fold} onClick={() => store.focusPanelFoldSet(!isFolded)}>
				<LocateFixed size={13} aria-hidden="true" />
				<span>{words.heading}</span>
				{isFolded ? <ChevronRight size={13} aria-hidden="true" /> : <ChevronDown size={13} aria-hidden="true" />}
			</button>
			{isFolded ? null : (
				<label className="doc-switch-focus-panel-follow">
					<input type="checkbox" checked={store.isFocusCameraFollowing} onChange={(event) => store.focusCameraFollowSet(event.target.checked)} />
					<span>{words.follow}</span>
				</label>
			)}
			{isFolded ? null : (
				<ul className="doc-switch-focus-panel-list">
					{[{ id: '', label: words.none }, ...focusList].map((focus) => (
						<li key={focus.id || '~none'}>
							<button type="button" className={`doc-switch-focus-panel-item${focus.id ? '' : ' is-none'}`} aria-pressed={focus.id === focusId} onClick={() => choose(focus.id)}>
								{focus.label || focus.title || focus.id}
							</button>
						</li>
					))}
				</ul>
			)}
		</nav>
	);
});
