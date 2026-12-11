import { ATTACH_KIND_IMAGE, ATTACH_KIND_TEXT } from './chat-asset.js';

// What a chat box holds beside its words, and what it hands when its message
// is sent, pure (no page, no MobX).
//
// The text of a box is a cell text of the cell editing kit: words, and tokens
// written {{body}}. A token of the box's own kind names a thing of the box by
// its body: something the message refers to, or an asset standing in the line.
//
//   a thing   { type: 'reference', kind, id, label, detail? }
//             { type: 'asset', asset: { id, kind, name, mime, size, url?, text?, state } }
//                state: reading | ready
//
//   tokenBodyBuild(name, isTaken)   the body a new thing is written with
//   handBuild({ partList, thingGet, tokenTextGet, attachList })
//                                   what the box hands: { text, partList, attachList, refList }
//   handIsEmpty(hand)               nothing was typed, put in or referred to

// the name of the token kind of a box (chat-token.jsx)
export const CHAT_TOKEN_NAME = 'thing';
export const THING_TYPE_REFERENCE = 'reference';
export const THING_TYPE_ASSET = 'asset';

const BODY_LENGTH_MAX = 48;

// the body a thing is written with between the braces: its name, without what a brace token cannot
// hold (braces, the bar of its parameters, a line break) and not starting like a token of another
// kind ("@"), cut where it is long; a number after it while isTaken(body) says another thing has it
export function tokenBodyBuild(nameInput, isTaken = () => false) {
	let name = String(nameInput ?? '').replace(/[{}|\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^@+\s*/, '');
	if (name.length > BODY_LENGTH_MAX) name = `${name.slice(0, BODY_LENGTH_MAX - 1).trimEnd()}…`;
	if (name === '') name = 'item';
	if (!isTaken(name)) return name;
	for (let count = 2; ; count += 1) {
		const body = `${name} ${count}`;
		if (!isTaken(body)) return body;
	}
}

// what the box hands when its message is sent (AgentSession.send takes it):
//   text         what was typed, as words: a token as the name of what it stands for
//   partList     the same in the order it was typed, as OpenAI content parts: the words
//                ({ type: 'text' }), a picture of the line where it stands ({ type: 'image_url', with
//                name beside: what the file was called, read by whoever keeps it as a file), a text
//                file of the line as its content under its name, among the words
//   attachList   what stands over the box, read: [{ id, kind, name, mime, size, url?, text?, blob? }]
//   refList      the things referred to, each once, in the order they first stand: [{ kind, id, label }]
//
//   partList       the parts of the typed text (cell.tokenParse)
//   thingGet(body) the thing of the box a token of its own kind names, or undefined
//   tokenTextGet(part)   the words of a token of another kind (a link, an object of the page), or
//                  undefined: such a token is a thing referred to, of the kind of its token kind
//   attachList     the assets over the box
// a token naming nothing (typed by hand, or its asset not read yet) stays the words it is written as
export function handBuild({ partList = [], thingGet = () => undefined, tokenTextGet = () => undefined, attachList = [] } = {}) {
	const contentList = [];
	const refList = [];
	let text = '';
	let run = '';
	const runFlush = () => {
		if (run !== '') contentList.push({ type: 'text', text: run });
		run = '';
	};
	const wordsAdd = (words) => {
		text += words;
		run += words;
	};
	const refAdd = (reference) => {
		if (!refList.some((one) => one.kind === reference.kind && one.id === reference.id)) refList.push(reference);
	};
	for (const part of partList) {
		if (part.type === 'text') {
			wordsAdd(part.text);
			continue;
		}
		if (part.name !== CHAT_TOKEN_NAME) {
			const label = tokenTextGet(part);
			const words = typeof label === 'string' && label !== '' ? label : part.raw;
			wordsAdd(words);
			refAdd({ kind: part.name, id: String(part.data?.target ?? part.data?.ref ?? part.body ?? ''), label: words });
			continue;
		}
		const thing = thingGet(part.body);
		if (thing?.type === THING_TYPE_REFERENCE) {
			wordsAdd(thing.label);
			refAdd({ kind: thing.kind, id: thing.id, label: thing.label });
		} else if (thing?.type === THING_TYPE_ASSET && thing.asset.state === 'ready' && thing.asset.kind === ATTACH_KIND_IMAGE && thing.asset.url) {
			text += thing.asset.name;
			runFlush();
			contentList.push({ type: 'image_url', image_url: { url: thing.asset.url }, name: thing.asset.name });
		} else if (thing?.type === THING_TYPE_ASSET && thing.asset.state === 'ready' && thing.asset.kind === ATTACH_KIND_TEXT && typeof thing.asset.text === 'string') {
			text += thing.asset.name;
			run += `\n[${thing.asset.name}]\n${thing.asset.text}\n`;
		} else {
			wordsAdd(part.raw);
		}
	}
	runFlush();
	// the white space around the whole message is not part of it
	const first = contentList[0];
	if (first?.type === 'text') first.text = first.text.trimStart();
	const last = contentList[contentList.length - 1];
	if (last?.type === 'text') last.text = last.text.trimEnd();
	return {
		text: text.trim(),
		partList: contentList.filter((part) => part.type !== 'text' || part.text !== ''),
		attachList: attachList.filter((asset) => asset.state === 'ready').map((asset) => ({
			id: asset.id, kind: asset.kind, name: asset.name, mime: asset.mime, size: asset.size,
			...(asset.url ? { url: asset.url } : {}),
			...(typeof asset.text === 'string' ? { text: asset.text } : {}),
			// the file itself: kept as a file where the log keeps files
			...(asset.blob ? { blob: asset.blob } : {}),
		})),
		refList,
	};
}

export function handIsEmpty(hand) {
	return !hand || (hand.text === '' && hand.partList.length === 0 && hand.attachList.length === 0);
}
