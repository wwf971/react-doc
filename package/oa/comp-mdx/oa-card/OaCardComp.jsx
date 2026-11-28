import { useCell } from '../../../../main/comp-doc/cell/use-cell.js';
import { oaPreferenceGet } from '../time/oa-config.js';
import { OaCardKindRender } from './OaCard.jsx';
import { OaCardEdit } from './OaCardEdit.jsx';
import { oaCardRead } from './oa-card-data.js';

// The component of a card of the package, made from its kind (doc/README.md#how-a-card-is-made): read,
// the card drawn from its data (OaCardKindRender); in its edit mode Fields, the same card with every value
// and entry edited where it stands (OaCardEdit.jsx). mark: { Mark, isLogo }, what the tile draws (a
// brand's mark in its own colors: meeting/MeetingMark.jsx)
//   oaCardCompCreate(kind, mark) -> { Comp, Render }
export function oaCardCompCreate(kind, mark) {
	function Render(props) {
		return <OaCardKindRender kind={kind} mark={mark} {...props} />;
	}
	function Read({ data, config }) {
		const cellText = useCell({ config });
		return <Render card={oaCardRead(kind, data)} cellText={cellText} preference={oaPreferenceGet(config)} />;
	}
	function Comp({ data = {}, config = {}, onEvent }) {
		if (config.isEdit) return <OaCardEdit kind={kind} Render={Render} data={data} config={config} onEvent={onEvent} />;
		return <Read data={data} config={config} />;
	}
	return { Comp, Render };
}
