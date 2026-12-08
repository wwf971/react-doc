import { observer } from 'mobx-react-lite';
import './CardImage.css';

// an image (CardImageData.js): its picture at the size of its node, kept whole
export const CardImage = observer(function CardImage({ node, nodeId }) {
	const { data } = node;
	return (
		<div data-node-id={nodeId} className="doc-card-image" title={data.alt || undefined}>
			<img src={data.src} alt={data.alt ?? ''} draggable={false} />
		</div>
	);
});
