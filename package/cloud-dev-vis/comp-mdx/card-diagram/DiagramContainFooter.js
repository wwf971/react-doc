// The footer of a container (card-diagram-impl.md#the-footer-of-a-container): a strip across the
// bottom of its box, under what it holds whatever its layout (one under another, side by side, a
// grid). A container has one or none; it is part of the container contract, so every kind of
// container has it: the engine keeps its room (the bottom inset of the layout grows by its height)
// and the kind draws it (ContainFooter.jsx) where that room is. Pure.
//
// What a footer shows is its mode, one of:
//   text   a message: words and icons typed where it stands (the cell editing kit)
// More modes are planned (main/doc_page_impl_TODO.md#container-footer-modes); a mode is a word
// here and a drawing in ContainFooter.jsx, never a flag of a kind.
//
// Written beside what the container holds, at node level:
//   contain: { nodeIdList: [...], footer: { mode: text, text: '{{icon:history}} Due Friday' } }
// absent: no footer. A footer without words (text absent or empty) is still a footer, an empty
// strip, as a label emptied stays a label: having none and having an empty one are two states.
export const CONTAIN_FOOTER_HEIGHT = 28;
export const CONTAIN_FOOTER_MODE_LIST = ['text'];
export const CONTAIN_FOOTER_MODE_LABEL = { text: 'A message' };

// the footer as written, read and checked: null (none) or { mode, text }. Throws naming the field
export function containFooterRead(input, id) {
	if (input === undefined || input === null) return null;
	if (typeof input !== 'object' || Array.isArray(input)) throw new Error(`${id}.contain.footer is { mode, text }: what the footer of the container shows.`);
	const mode = input.mode ?? 'text';
	if (!CONTAIN_FOOTER_MODE_LIST.includes(mode)) throw new Error(`${id}.contain.footer.mode is one of ${CONTAIN_FOOTER_MODE_LIST.join(', ')}.`);
	if (input.text !== undefined && input.text !== null && typeof input.text !== 'string') throw new Error(`${id}.contain.footer.text is text.`);
	return { mode, text: input.text ?? '' };
}

// the footer as the editor writes it: its mode, and its words only when it has some
export function containFooterWrite(footer) {
	return { mode: footer.mode ?? 'text', ...(footer.text ? { text: footer.text } : {}) };
}

// the field of the cell editing kit its message is typed in (one per container)
export const containFooterFieldKey = nodeId => `diagram-contain-footer:${nodeId}`;
