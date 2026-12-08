import { observer } from 'mobx-react-lite';
import { CARD_SHEET_CALLOUT_RADIUS_DEFAULT, cardSheetCalloutGeometry } from './CardSheetCalloutData.js';
import './CardSheetCallout.css';

// The callout (CardSheetCalloutData.js says its shape): a box and its pointer drawn as one outline, as a
// spreadsheet draws its rounded rectangular callout, filled and edged by the style of its node; its words,
// if any, at its top left. The pointer stands outside the box of the node (overflow shown)
export const CardSheetCallout = observer(function CardSheetCallout({ node, nodeId }) {
	const { data } = node;
	const width = typeof node.size?.width === 'number' ? node.size.width : 160;
	const height = typeof node.size?.height === 'number' ? node.size.height : 80;
	const { path } = cardSheetCalloutGeometry({ width, height, tip: data.tip, radius: data.radius ?? CARD_SHEET_CALLOUT_RADIUS_DEFAULT });
	return (
		<div data-node-id={nodeId} className="doc-card-sheet-callout" data-text-size={data.textSize ?? 'm'}>
			<svg className="doc-card-sheet-callout-shape" width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
				<path d={path} style={{ strokeWidth: data.strokeWidth ?? 1 }} />
			</svg>
			{data.text ? <div className="doc-card-sheet-callout-words">{data.text}</div> : null}
		</div>
	);
});
