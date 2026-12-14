import { ATTACH_KIND_IMAGE, ATTACH_KIND_TEXT } from './chat-asset.js';

// What a chat box holds beside its words, and what it hands when its message
// is sent, pure (no page, no MobX).
//
// The text of a box is a cell text of the cell editing kit: words, and tokens
// written {{body}}. A token of the box's own kind names a thing of the box by
// its body: something the message refers to, or an asset IN THE TEXT.
//
// Every asset of a message is one list (the row over the text shows it): an asset is put WITH the
// message (no place in its words), or IN ITS TEXT (a token where it stands: a picture pasted). The
// two differ in where the model reads it, never in what it is, and one becomes the other.
//
//   a thing   { type: 'reference', kind, id, label, detail? }
//             { type: 'asset', asset }: an asset in the text, named by its token
//   an asset  { id, kind, name, mime, size, url?, text?, blob?, note?, width?, height?, state, body }
//                state: reading | ready
//                body:  the body of its token when it was put in the text ('' : with the message).
//                       one whose token stands in the text no more is no part of the message (its
//                       token deleted: Undo brings both back)
//
//   tokenBodyBuild(name, isTaken)   the body a new thing is written with
//   assetIsInText(asset, text)      its token stands in the text
//   assetShownListGet(assetList, text)   the assets of the message: those with it, those in its text
//   handBuild({ partList, thingGet, tokenTextGet, assetList })
//                                   what the box hands: { text, partList, attachList, assetList, refList, textPartList }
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

export const ASSET_PLACE_LINE = 'line';
export const ASSET_PLACE_OVER = 'over';

// the token of an asset, as it is written in the text ({{body}}: a body holds no brace and no bar)
function assetTokenTextGet(body) {
	return `{{${body}}}`;
}

export function assetIsInText(asset, text) {
	return Boolean(asset?.body) && String(text ?? '').includes(assetTokenTextGet(asset.body));
}

// the assets of the message, in the order they were put in: with it (no body), or in its text (its
// token stands there)
export function assetShownListGet(assetList = [], text = '') {
	return assetList.filter((asset) => !asset.body || assetIsInText(asset, text));
}

// what the box hands when its message is sent (AgentSession.send takes it):
//   text         what was typed, as words: a token as the name of what it stands for
//   partList     the same in the order it was typed, as OpenAI content parts: the words
//                ({ type: 'text' }), a picture of the text where it stands ({ type: 'image_url', with
//                id and name beside: its asset, what the file was called, read by whoever keeps it as
//                a file), a text file of the text as its content under its name, among the words
//   attachList   the assets put WITH the message, read: [{ id, kind, name, mime, size, url?, text?, blob?,
//                note?, place: 'over' }]: what the model reads of them stands in front of the words
//   assetList    EVERY asset of the message, read, in the order they were put in (the row over the
//                box): [{ id, kind, name, mime, size, url?, blob?, note?, width?, height?, place: 'line' |
//                'over' }]. what a message keeps of them and draws (its words stand in partList or attachList)
//   refList      the things referred to, each once, in the order they first stand: [{ kind, id, label }]
//   textPartList what was typed, as it is drawn again in the message: [{ type: 'text', text } |
//                { type: 'asset', id, name } | { type: 'ref', kind, id, label }]: a label where a token stood
//
//   partList       the parts of the typed text (cell.tokenParse)
//   thingGet(body) the thing of the box a token of its own kind names, or undefined
//   tokenTextGet(part)   the words of a token of another kind (a link, an object of the page), or
//                  undefined: such a token is a thing referred to, of the kind of its token kind
//   assetList      the assets of the box (with their body)
// a token naming nothing (typed by hand, or its asset not read yet) stays the words it is written as
export function handBuild({ partList = [], thingGet = () => undefined, tokenTextGet = () => undefined, assetList = [] } = {}) {
	const contentList = [];
	const refList = [];
	const textPartList = [];
	const lineIdSet = new Set();
	let text = '';
	let run = '';
	const runFlush = () => {
		if (run !== '') contentList.push({ type: 'text', text: run });
		run = '';
	};
	// what is drawn again: words run together, a label where a token stood
	const shownWordsAdd = (words) => {
		const last = textPartList[textPartList.length - 1];
		if (last?.type === 'text') last.text += words;
		else textPartList.push({ type: 'text', text: words });
	};
	const wordsAdd = (words) => {
		text += words;
		run += words;
		shownWordsAdd(words);
	};
	const refAdd = (reference) => {
		if (!refList.some((one) => one.kind === reference.kind && one.id === reference.id)) refList.push(reference);
		textPartList.push({ type: 'ref', ...reference });
	};
	for (const part of partList) {
		if (part.type === 'text') {
			wordsAdd(part.text);
			continue;
		}
		if (part.name !== CHAT_TOKEN_NAME) {
			const label = tokenTextGet(part);
			const words = typeof label === 'string' && label !== '' ? label : part.raw;
			text += words;
			run += words;
			refAdd({ kind: part.name, id: String(part.data?.target ?? part.data?.ref ?? part.body ?? ''), label: words });
			continue;
		}
		const thing = thingGet(part.body);
		const asset = thing?.type === THING_TYPE_ASSET && thing.asset.state === 'ready' ? thing.asset : null;
		if (thing?.type === THING_TYPE_REFERENCE) {
			text += thing.label;
			run += thing.label;
			refAdd({ kind: thing.kind, id: thing.id, label: thing.label });
		} else if (asset?.kind === ATTACH_KIND_IMAGE && asset.url) {
			text += asset.name;
			runFlush();
			contentList.push({ type: 'image_url', image_url: { url: asset.url }, id: asset.id, name: asset.name });
			textPartList.push({ type: 'asset', id: asset.id, name: asset.name });
			lineIdSet.add(asset.id);
		} else if (asset?.kind === ATTACH_KIND_TEXT && typeof asset.text === 'string') {
			text += asset.name;
			run += `\n[${asset.name}]\n${asset.text}\n`;
			textPartList.push({ type: 'asset', id: asset.id, name: asset.name });
			lineIdSet.add(asset.id);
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
	const shownFirst = textPartList[0];
	if (shownFirst?.type === 'text') shownFirst.text = shownFirst.text.trimStart();
	const shownLast = textPartList[textPartList.length - 1];
	if (shownLast?.type === 'text') shownLast.text = shownLast.text.trimEnd();
	const assetOf = (asset, place) => ({
		id: asset.id, kind: asset.kind, name: asset.name, mime: asset.mime, size: asset.size,
		...(asset.url ? { url: asset.url } : {}),
		// what the host says of it to the model (a picture it made: of what)
		...(asset.note ? { note: asset.note } : {}),
		...(asset.width ? { width: asset.width, height: asset.height } : {}),
		// the file itself: kept as a file where the log keeps files
		...(asset.blob ? { blob: asset.blob } : {}),
		place,
	});
	const readyList = assetList.filter((asset) => asset.state === 'ready');
	const overList = readyList.filter((asset) => !asset.body);
	return {
		text: text.trim(),
		partList: contentList.filter((part) => part.type !== 'text' || part.text !== ''),
		attachList: overList.map((asset) => ({ ...assetOf(asset, ASSET_PLACE_OVER), ...(typeof asset.text === 'string' ? { text: asset.text } : {}) })),
		assetList: readyList.filter((asset) => !asset.body || lineIdSet.has(asset.id)).map((asset) => assetOf(asset, asset.body ? ASSET_PLACE_LINE : ASSET_PLACE_OVER)),
		refList: refList.map(({ kind, id, label }) => ({ kind, id, label })),
		textPartList: textPartList.filter((part) => part.type !== 'text' || part.text !== ''),
	};
}

export function handIsEmpty(hand) {
	return !hand || (hand.text === '' && hand.partList.length === 0 && hand.attachList.length === 0);
}
