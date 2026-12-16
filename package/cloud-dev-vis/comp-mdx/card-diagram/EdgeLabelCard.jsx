import { CARD_ICON_BY_NAME } from './CardIconName.js';

// A line's label drawn as a card label (card-diagram-impl.md#the-label-of-a-line): its words with an icon
// before them in a round mark of its tone and a line under them (label.icon, label.note, label.tone), in
// a pill with a clear edge, the look of a brief card (CompactCard.jsx). For a label that has to say what
// it is besides its words: a value a line carries from far off, an input it comes from. Every drawing of a
// line's label wraps its words in it when the label asks for it (labelIsCard): the canvas of the switch
// layer, a still picture, the editor (its words typed in place, the mark and the line under them kept).
//
//   labelIsCard(label)                    whether a label is drawn so: it names an icon or a note
//   <EdgeLabelCard label>{words}</…>      the mark, then the words given, then the note
//   labelCardClassOf(label)               ' is-label-card' for the element holding it, '' else
//   labelCardToneOf(label)                its data-tone (slate when it names none)
export const labelIsCard = label => Boolean(label && ((typeof label.icon === 'string' && label.icon) || (typeof label.note === 'string' && label.note)));
export const labelCardClassOf = label => (labelIsCard(label) ? ' is-label-card' : '');
export const labelCardToneOf = label => (labelIsCard(label) ? label.tone || 'slate' : undefined);

export function EdgeLabelCard({ label, children }) {
	const Icon = label?.icon ? CARD_ICON_BY_NAME[label.icon] : null;
	return <>
		{Icon ? <span className="doc-edge-label-card-icon" aria-hidden="true"><Icon size={15} /></span> : null}
		<span className="doc-edge-label-card-words">
			<span className="doc-edge-label-card-title">{children}</span>
			{label?.note ? <span className="doc-edge-label-card-note">{label.note}</span> : null}
		</span>
	</>;
}
