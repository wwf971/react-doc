import { observer } from 'mobx-react-lite';
import { Boxes } from '../../../../main/frontend/UICommon.js';
import { CARD_ICON_BY_NAME } from './CompactCard.jsx';
import { cardIconMarkSizeOf } from './CardIconData.js';
import './CardIcon.css';

// The icon node of the base series (card-diagram-impl.md#icon-nodes): something among many, drawn
// as a small round mark with its words beside it, for a graph of things rather than of contents.
// It says what a thing is and how it stands; what the thing holds is another scene.
//
//   card-icon     ( ◉ ) Title          data: title, text?, icon?, tone?, statusTone?,
//                       a line of text       labelSide?: right (default) | bottom,
//                                            isFocus?, isGhost?, isLabelHidden?, badge?, isBadgeUnder?,
//                                            isCompact?
//                 (·) Title  text        isCompact: a row of a list (what a thing holds, the things of a
//                                        block), as a file manager lists files: a small mark, the words
//                                        on one line, the text dimmed after the title
//   card-caption  WORDS OVER A GROUP   data: text
//
// icon: a word of CARD_ICON_BY_NAME. tone: the colors of the compact cards. statusTone: a dot on
// the mark, the state of the thing (green, amber, red, blue, slate). isFocus: the one the graph is
// about, larger and filled. isGhost: a thing that is not there yet (a dashed mark: add one).
// badge: a word marking what sort of thing it is (EXAMPLE), small capitals after the title; with
// isBadgeUnder, before the line of text instead, so a narrow node keeps its width for its title.
// Three anchors: `icon`, the mark, where the lines of a graph end; `text`, a little after the end of
// its words (the title, its badge, the line of text: whichever is longest), where a line leaves a
// node wider than its words; `body`, the whole node.
export const CardIcon = observer(function CardIcon({ node, nodeId, anchorRef }) {
	const { title, text, icon, tone, statusTone, labelSide, isFocus, isGhost, isLabelHidden, badge, isBadgeUnder, isCompact } = node.data;
	const Icon = CARD_ICON_BY_NAME[icon] ?? Boxes;
	const size = cardIconMarkSizeOf(node.data);
	return (
		<div data-node-id={nodeId} data-tone={tone || 'slate'} title={[title, text].filter(Boolean).join(' — ')}
			className={`doc-card-icon is-label-${labelSide === 'bottom' ? 'bottom' : 'right'}${isFocus ? ' is-focus' : ''}${isGhost ? ' is-ghost' : ''}${isCompact ? ' is-compact' : ''}${node.link ? ' is-link' : ''}`}>
			<span ref={anchorRef?.('icon')} className="doc-card-icon-mark" style={{ width: size, height: size }}>
				<Icon size={Math.round(size * (isCompact ? 0.62 : 0.54))} aria-hidden="true" />
				{statusTone ? <i className="doc-card-icon-status" data-tone={statusTone} /> : null}
			</span>
			{isLabelHidden ? null : (
				<span className="doc-card-icon-text">
					<span ref={anchorRef?.('text')} className="doc-card-icon-text-anchor" aria-hidden="true" />
					<span className="doc-card-icon-head"><span className="doc-card-icon-title"><span>{title}</span><span aria-hidden="true">{title}</span></span>{badge && !isBadgeUnder ? <span className="doc-card-icon-badge">{badge}</span> : null}</span>
					{text || (badge && isBadgeUnder) ? <span className="doc-card-icon-under">{badge && isBadgeUnder ? <span className="doc-card-icon-badge">{badge}</span> : null}{text ? <span className="doc-card-icon-note">{text}</span> : null}</span> : null}
				</span>
			)}
		</div>
	);
});

export const CardCaption = observer(function CardCaption({ node, nodeId }) {
	return <div data-node-id={nodeId} className="doc-card-caption">{node.data.text}</div>;
});
