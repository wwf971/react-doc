import { observer } from 'mobx-react-lite';
import { cellTokenDefine } from '../../../../main/comp-doc/cell/cell-define.js';
import { slashActionDefine } from '../../../../main/comp-doc/slash/slash-define.js';
import { cellBraceTextBuild } from '../../../../main/frontend/src/lib/doc-cell.js';
import { slashEffect } from '../../../../main/frontend/src/lib/doc-slash.js';
import { Link2, SquareSlash } from '../../../../main/frontend/UICommon.js';
import { ATTACH_KIND_IMAGE, ATTACH_KIND_TEXT, sizeTextGet } from './chat-asset.js';
import { CHAT_TOKEN_NAME, THING_TYPE_ASSET, THING_TYPE_REFERENCE } from './chat-box-part.js';
import { aiWord as w } from '../word/ai-word.js';

// The token kind of a chat box (the cell editing kit: main/doc_page_impl_edit_cell.md#token-kinds),
// and the slash actions it is typed with.
//
// A token of the box is a brace token without a sigil, {{body}}: its body is the name of a thing
// the box keeps (ChatBoxStore.thingByBody), something the message refers to or an asset standing
// in the line. The kind reads the box from the context of its cell (cell.context.box).
//
//   written   {{Getting started}}   {{image.png}}
//   typed     "{{" and a part of a name, or /ref and a part of a name: the things of every
//             source that match are listed, and the one chosen is written as its token
//             an asset is never typed: pasting one writes its token
//   its card  under a token marked in the typed text: what it names (a picture drawn), and Remove
//
// The slash of the box holds these actions and no other: /ref when the host gave sources of things
// to refer to, and the commands of the host, each an action without a parameter (the document's
// grammar: main/doc_page_impl_edit_slash.md#beyond-the-document-editors).

export const CHAT_REFERENCE_ACTION_NAME = 'ref';

const NAME_REGEX = /^[A-Za-z][A-Za-z0-9_-]*$/;

function boxGet(cellOrContext) {
	return cellOrContext?.context?.box ?? cellOrContext?.box;
}

// /ref, and "{{": a thing to refer to, found by a part of its name among what every source answers
function referenceActionBuild(sourceLabelList) {
	return slashActionDefine({
		name: CHAT_REFERENCE_ACTION_NAME,
		label: w('Reference'),
		description: w('something the message refers to: {list}', { list: sourceLabelList.join(w(', ')) }),
		icon: Link2,
		param: {
			placeholder: w('a name, or a part of one'),
			emptyText: w('Nothing is named so'),
			itemListGet: (param, context) => boxGet(context)?.referenceItemListGet(param) ?? [],
			// a note (a source still asked) is chosen to no effect
			itemChoose: (item, param, context) => (item.reference ? slashEffect.replace(cellBraceTextBuild(boxGet(context).referenceAdd(item.reference))) : undefined),
		},
	});
}

// a command of the host: its slash text goes, and it is run
function commandActionBuild(command) {
	return slashActionDefine({
		name: command.name,
		label: command.label || command.name,
		description: command.description ?? '',
		icon: SquareSlash,
		run: (context) => {
			boxGet(context)?.commandRun(command.name);
			return slashEffect.replace('');
		},
	});
}

// the kind of the tokens of a box whose host gave these sources and commands (their names only:
// what a source answers and what a command does are read from the box when they are used)
//   sourceList    [{ kind, label }]
//   commandList   [{ name, label, description }]
export function chatTokenBuild({ sourceList = [], commandList = [] } = {}) {
	const actionList = [];
	if (sourceList.length) actionList.push(referenceActionBuild(sourceList.map((source) => source.label || source.kind)));
	const nameSet = new Set([CHAT_REFERENCE_ACTION_NAME]);
	for (const command of commandList) {
		// a name the slash cannot be typed with, or said twice, is left out with a word, never the box
		if (!NAME_REGEX.test(String(command?.name ?? '')) || nameSet.has(command.name.toLowerCase())) {
			console.warn(`[ai-chat] the command ${JSON.stringify(command?.name)} is left out: a name is letters, digits, - and _, said once`);
			continue;
		}
		nameSet.add(command.name.toLowerCase());
		actionList.push(commandActionBuild(command));
	}
	return cellTokenDefine({
		name: CHAT_TOKEN_NAME,
		label: w('In the message'),
		description: w('something the message refers to, or an asset standing in its line: {{name}}'),
		brace: { sigil: '' },
		read: (body) => (body === '' ? undefined : {}),
		textGet: (token, cell) => thingNameGet(boxGet(cell)?.thingGet(token.body)),
		slashAction: actionList,
		Card: ChatTokenCard,
		cardTitleGet: (token, cell) => thingTitleGet(boxGet(cell)?.thingGet(token.body), boxGet(cell)),
		cardPlaceList: ['surface'],
	});
}

// the name a thing stands in the words of a message with; undefined for no thing (the token as written)
function thingNameGet(thing) {
	if (thing?.type === THING_TYPE_REFERENCE) return thing.label;
	if (thing?.type === THING_TYPE_ASSET) return thing.asset.name;
	return undefined;
}

function thingTitleGet(thing, box) {
	if (thing?.type === THING_TYPE_REFERENCE) return box?.sourceList.find((source) => source.kind === thing.kind)?.label || thing.kind || w('Reference');
	if (thing?.type === THING_TYPE_ASSET) return thing.asset.kind === ATTACH_KIND_IMAGE ? w('Picture in the line') : w('File in the line');
	return w('Words');
}

// the card of a token of the box, under it while it is marked: what it names, and Remove (the
// token taken out of the text, as Backspace takes it out)
const ChatTokenCard = observer(function ChatTokenCard({ token, cell, tokenSet }) {
	const thing = boxGet(cell)?.thingGet(token.body);
	if (!thing) return <p className="doc-note">{w('Nothing of this message is named so: these words are sent as they are.')}</p>;
	const asset = thing.type === THING_TYPE_ASSET ? thing.asset : null;
	return (
		<div className="ai-chat-token-card">
			{asset?.kind === ATTACH_KIND_IMAGE && asset.url ? <img className="ai-chat-token-card-image" src={asset.url} alt={asset.name} /> : null}
			<div className="doc-fact-grid is-single">
				{thing.type === THING_TYPE_REFERENCE ? (
					<>
						<div className="doc-fact"><span className="doc-fact-label">{w('Name')}</span><span className="doc-fact-value" title={thing.label}>{thing.label}</span></div>
						{thing.detail ? <div className="doc-fact"><span className="doc-fact-label">{w('Where')}</span><span className="doc-fact-value" title={thing.detail}>{thing.detail}</span></div> : null}
					</>
				) : (
					<>
						<div className="doc-fact"><span className="doc-fact-label">{w('Name')}</span><span className="doc-fact-value" title={asset.name}>{asset.name}</span></div>
						<div className="doc-fact"><span className="doc-fact-label">{w('Size')}</span><span className="doc-fact-value">{asset.state === 'reading' ? w('being read…') : sizeTextGet(asset.size)}</span></div>
						{asset.width ? <div className="doc-fact"><span className="doc-fact-label">{w('Pixels')}</span><span className="doc-fact-value">{asset.width} × {asset.height}</span></div> : null}
						{asset.kind === ATTACH_KIND_TEXT ? <div className="doc-fact"><span className="doc-fact-label">{w('Sent as')}</span><span className="doc-fact-value">{w('its text, under its name')}</span></div> : null}
					</>
				)}
			</div>
			<div className="ai-chat-token-card-foot">
				<button type="button" className="doc-button" data-danger="" onClick={() => tokenSet(null)}>{w('Remove')}</button>
			</div>
		</div>
	);
});
