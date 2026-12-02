import { useId } from 'react';
import { useStore } from '@xyflow/react';

// The dotted ground of a canvas (card-diagram-impl.md#a-pan-paints-nothing), in place of React Flow's
// <Background>: the same dots, in the same places and colors, but the pattern depends on the zoom alone,
// and a pan only moves the layer holding it. React Flow's background moves its pattern inside an svg as
// large as the canvas, so every frame of a pan painted and rasterized the whole canvas again; on a large
// screen of high density that made a drag lag behind the pointer.
//
// The layer is one gap larger than the canvas on each side and is moved by less than a gap (the pan modulo
// the gap): the dots it shows stand where React Flow's stood. It is its own compositing layer
// (will-change: transform, never scaled by it, so it stays sharp); a zoom changes the pattern and paints it
// once.
//
//   gap, size   as React Flow's: the distance of two dots and their diameter, in units of the canvas

const transformOf = (state) => state.transform;

export function CanvasDots({ gap = 18, size = 1 }) {
	const patternId = `doc-canvas-dots-${useId().replace(/:/g, '')}`;
	const [x, y, zoom] = useStore(transformOf);
	const step = gap * zoom || 1;
	const radius = (size * zoom) / 2;
	// on whole device pixels: a layer moved by a part of one is drawn resampled, its dots blurred
	const density = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
	const shift = (value) => Math.round(((((value % step) + step) % step) - step) * density) / density;
	return (
		<div className="react-flow__background doc-canvas-dots" style={{ '--doc-canvas-dots-margin': `${2 * step}px`, transform: `translate(${shift(x)}px, ${shift(y)}px)` }} aria-hidden="true">
			<svg width="100%" height="100%">
				<pattern id={patternId} x="0" y="0" width={step} height={step} patternUnits="userSpaceOnUse" patternTransform={`translate(-${step / 2},-${step / 2})`}>
					<circle cx={radius} cy={radius} r={radius} className="react-flow__background-pattern dots" />
				</pattern>
				<rect x="0" y="0" width="100%" height="100%" fill={`url(#${patternId})`} />
			</svg>
		</div>
	);
}
