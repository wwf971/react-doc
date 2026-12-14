import { cellSurfaceRangeBuild } from '../../../../main/comp-doc/cell/cell-surface.js';

// The tokens of a chat box drawn as labels in the text being typed.
//
// A token is typed as text ({{image.png}}): the surface of a cell holds nothing but text, so the
// caret, the typing and the text read back are those of plain text. Its label is therefore not an
// element: it is a ground and a color painted on the words of the token by the browser's
// highlight registry (::highlight(ai-chat-token), Chat.css), as the mark of a token of the cell
// editing kit is. Paint changes no box, so a label is exactly as high as its line, the line as
// high as any other, and nothing moves when one appears or goes.
//
//   const painter = chatTokenPainterCreate();
//   painter.paint(element, [{ start, end, isHot? }])   the tokens of one surface, as offsets of its
//                                              text: what it painted before is replaced. isHot: the
//                                              token of what the person points at elsewhere (its
//                                              asset in the row over the text), drawn stronger
//   painter.erase()                            nothing of that surface is painted
//
// The registry is one for the page: every box adds its ranges to the same two highlights and takes
// only its own away.

export const CHAT_TOKEN_HIGHLIGHT = 'ai-chat-token';
// the braces of a token, drawn fainter than its name
export const CHAT_TOKEN_EDGE_HIGHLIGHT = 'ai-chat-token-edge';
// the name of a token whose thing is pointed at elsewhere (its asset in the row over the text)
export const CHAT_TOKEN_HOT_HIGHLIGHT = 'ai-chat-token-hot';
const BRACE_LENGTH = 2;
// where two highlights paint the same words, the higher one decides their color: the braces are
// drawn as edges, over the label they are part of; a name pointed at over both
const HIGHLIGHT_PRIORITY = { [CHAT_TOKEN_HIGHLIGHT]: 0, [CHAT_TOKEN_EDGE_HIGHLIGHT]: 1, [CHAT_TOKEN_HOT_HIGHLIGHT]: 2 };

function highlightGet(name) {
	const registry = globalThis.CSS?.highlights;
	if (!registry || typeof globalThis.Highlight !== 'function') return undefined;
	let highlight = registry.get(name);
	if (!highlight) {
		highlight = new globalThis.Highlight();
		highlight.priority = HIGHLIGHT_PRIORITY[name] ?? 0;
		registry.set(name, highlight);
	}
	return highlight;
}

export function chatTokenPainterCreate() {
	let paintedList = [];
	const erase = () => {
		for (const { name, range } of paintedList) highlightGet(name)?.delete(range);
		paintedList = [];
	};
	const add = (element, name, start, end) => {
		const highlight = highlightGet(name);
		if (!highlight) return;
		const range = cellSurfaceRangeBuild(element, start, end);
		highlight.add(range);
		paintedList.push({ name, range });
	};
	const paint = (element, tokenList) => {
		erase();
		if (!element) return;
		for (const token of tokenList) {
			add(element, CHAT_TOKEN_HIGHLIGHT, token.start, token.end);
			add(element, CHAT_TOKEN_EDGE_HIGHLIGHT, token.start, token.start + BRACE_LENGTH);
			add(element, CHAT_TOKEN_EDGE_HIGHLIGHT, token.end - BRACE_LENGTH, token.end);
			if (token.isHot) add(element, CHAT_TOKEN_HOT_HIGHLIGHT, token.start + BRACE_LENGTH, token.end - BRACE_LENGTH);
		}
	};
	return { paint, erase };
}
