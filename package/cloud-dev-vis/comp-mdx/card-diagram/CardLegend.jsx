import { useEffect, useId, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { CARD_LEGEND_TRANSLUCENT_DEFAULT, cardLegendToggleKeyList, cardLegendTranslucentRead, cardLegendTranslucentWrite, legendKeyClassOf } from './CardLegendData.js';

// A legend (CardLegendData.js): a card or a line as the diagram draws it, and what it stands for
function LegendLine({ line }) {
	const width = line.width ?? 1.5;
	return (
		<svg className="doc-card-legend-line" width="26" height="10" viewBox="0 0 26 10" aria-hidden="true" opacity={line.opacity ?? undefined}>
			<line x1="1" y1="5" x2={line.isArrow ? 19 : 25} y2="5" stroke={line.color} strokeWidth={width} strokeDasharray={line.dash || undefined} />
			{line.isArrow ? <path d="M18 1.5 L25 5 L18 8.5 Z" fill={line.color} /> : null}
		</svg>
	);
}

// the canvas a legend stands on: the React Flow it is a node of, else (pinned over the canvas, DiagramPinLayer: beside
// the React Flow in its wrapper) the nearest one around it
function legendCanvasOf(element) {
	const own = element?.closest('.react-flow');
	if (own) return own;
	for (let around = element?.parentElement; around; around = around.parentElement) {
		const found = around.querySelector(':scope .react-flow');
		if (found) return found;
	}
	return null;
}

// what the legend hides on its canvas: a rule per kind hidden, scoped to the canvas it stands on (an attribute of
// its own on that React Flow root), so two canvases on a page, or two legends on one, never hide for each other
function useLegendHide(rootRef, hiddenList) {
	const scope = `data-legend-${useId().replace(/[^A-Za-z0-9_-]/g, '')}`;
	useEffect(() => {
		const canvas = legendCanvasOf(rootRef.current);
		if (!canvas) return undefined;
		canvas.setAttribute(scope, '');
		return () => canvas.removeAttribute(scope);
	}, [rootRef, scope]);
	if (!hiddenList.length) return null;
	return <style>{hiddenList.map((key) => `.react-flow[${scope}] .${legendKeyClassOf(key)} { display: none !important; }`).join('\n')}</style>;
}

// a legend folds to its title line, so one pinned over a canvas (node.pin) leaves the canvas free;
// it may let the diagram show through (data.opacity, else the reader's choice: the button beside
// the fold, remembered for every legend). An entry with a toggleKey has a check box showing or hiding
// what the diagram draws of that kind; the box of the title line, every kind at once
export const CardLegend = observer(function CardLegend({ node, nodeId }) {
	const { data } = node;
	const rootRef = useRef(null);
	const [isFolded, isFoldedSet] = useState(Boolean(data.isFolded));
	const [chosen, chosenSet] = useState(cardLegendTranslucentRead);
	const [hiddenList, hiddenListSet] = useState([]);
	const toggleKeyList = cardLegendToggleKeyList(data);
	const style = useLegendHide(rootRef, hiddenList.filter((key) => toggleKeyList.includes(key)));
	const isTranslucent = chosen ?? (data.opacity ?? 1) < 1;
	const opacity = isTranslucent ? (data.opacity !== undefined && data.opacity < 1 ? data.opacity : CARD_LEGEND_TRANSLUCENT_DEFAULT) : 1;
	const translucentToggle = (event) => {
		event.stopPropagation();
		cardLegendTranslucentWrite(!isTranslucent);
		chosenSet(!isTranslucent);
	};
	const shownCount = toggleKeyList.filter((key) => !hiddenList.includes(key)).length;
	const toggle = (key) => hiddenListSet((list) => (list.includes(key) ? list.filter((one) => one !== key) : [...list, key]));
	const toggleAll = () => hiddenListSet(shownCount === toggleKeyList.length ? [...toggleKeyList] : []);
	return (
		<div ref={rootRef} data-node-id={nodeId} className={`doc-card-legend${isFolded ? ' is-folded' : ''}${opacity < 1 ? ' is-translucent' : ''}`} style={opacity < 1 ? { '--doc-card-legend-opacity': opacity } : undefined}>
			{style}
			<div className="doc-card-legend-title">
				<span className="doc-card-legend-title-words">
					{toggleKeyList.length ? (
						<input type="checkbox" className="doc-card-legend-check nodrag nopan" checked={shownCount === toggleKeyList.length}
							ref={(element) => { if (element) element.indeterminate = shownCount > 0 && shownCount < toggleKeyList.length; }}
							title={shownCount === toggleKeyList.length ? 'Hide every kind' : 'Show every kind'} aria-label="Show every kind" onChange={toggleAll} onClick={(event) => event.stopPropagation()} />
					) : null}
					<span>{data.title ?? 'Legend'}</span>
				</span>
				<span className="doc-card-legend-tool">
					<button type="button" className="doc-card-legend-fold nodrag nopan" aria-pressed={isTranslucent} title={isTranslucent ? 'Make the legend opaque' : 'Let the diagram show through the legend'} onClick={translucentToggle}>{isTranslucent ? '◐' : '●'}</button>
					<button type="button" className="doc-card-legend-fold nodrag nopan" aria-expanded={!isFolded} title={isFolded ? 'Show the legend' : 'Fold the legend'} onClick={(event) => { event.stopPropagation(); isFoldedSet(!isFolded); }}>{isFolded ? '▸' : '▾'}</button>
				</span>
			</div>
			{isFolded ? null : data.groupList.map((group) => (
				<section key={group.id} className="doc-card-legend-group">
					{group.title ? <div className="doc-card-legend-head">{group.title}</div> : null}
					{group.itemList.map((item) => {
						const isHidden = Boolean(item.toggleKey) && hiddenList.includes(item.toggleKey);
						return (
							<label key={item.id} className={`doc-card-legend-item${item.toggleKey ? ' is-toggle nodrag nopan' : ''}${isHidden ? ' is-hidden' : ''}`} onClick={(event) => event.stopPropagation()}>
								{item.toggleKey ? <input type="checkbox" className="doc-card-legend-check" checked={!isHidden} onChange={() => toggle(item.toggleKey)} aria-label={item.label} /> : null}
								{item.swatch ? <span className="doc-card-note doc-card-legend-swatch" data-tone={item.swatch.tone} data-variant={item.swatch.variant || undefined} aria-hidden="true" /> : <LegendLine line={item.line} />}
								<span className="doc-card-legend-label">{item.label}</span>
							</label>
						);
					})}
				</section>
			))}
		</div>
	);
});
