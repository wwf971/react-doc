import { cellTokenDefine } from '../../../../main/comp-doc/cell/cell-define.js';
import { slashActionDefine } from '../../../../main/comp-doc/slash/slash-define.js';
import { cellBraceTextBuild } from '../../../../main/frontend/src/lib/doc-cell.js';
import { slashEffect } from '../../../../main/frontend/src/lib/doc-slash.js';
import { Link2, SquareSlash } from '../../../../main/frontend/UICommon.js';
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
//   no card   a click on a token marks it (the cell editing kit); what it names is shown by the box,
//             floating over it (ChatBox.jsx: an asset from its tile in the row, a thing referred to
//             over its words), so nothing under the box grows past the window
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
	});
}

// the name a thing stands in the words of a message with; undefined for no thing (the token as written)
function thingNameGet(thing) {
	if (thing?.type === THING_TYPE_REFERENCE) return thing.label;
	if (thing?.type === THING_TYPE_ASSET) return thing.asset.name;
	return undefined;
}
