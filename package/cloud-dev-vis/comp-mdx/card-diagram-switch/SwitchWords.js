import { yamlParse, yamlStringify } from '../../../../main/frontend/src/lib/yaml.js';

// Words kept apart (card-diagram-flexible-switch.md#words-kept-apart): the words of a document of scenes held by
// an asset item of their own, a node naming the word it shows. What draws the scenes (a generator writing their
// layout, a person moving them) and what they say are then kept in two places, each written by whoever owns it:
// a word typed on the canvas is written into the words item, never only into a copy of it, and a generator drawing
// the scenes again reads it from there.
//
//   wordsFrom   { asset: { store, name | itemId } }, at the top of the document: the item holding its words
//   textKey     in the data of a node (any kind with data.text): the key of the word it shows
//   textValues  { name: value }: what the {name} of the word stands for at this node (a word made of data: a table's
//               name in a sentence), filled in where it is shown; a word typed there goes back with each value it
//               still holds written {name} again (the longest first), so the word stays the same for other data
//   titleKey, titleValues   the same for data.title (the words of a label, a link)
//   a part of the data      an object inside a node's data with text and textKey (a cell of a sheet) is bound the same way
//   the item    words: { key: words }, a text (YAML)
//
// A node naming a key the item holds shows the item's words (switchDocWordsApply); data.text is then the copy a
// reader without the item sees. A word typed on a node naming a key goes into the item when the document is saved
// (switchWordsChangedOf); the item is written first, then the document. A node naming no key keeps its words in
// the document, as ever. The scenes a document mounts read their own words.
export const SWITCH_WORDS_KEY_RE = /^[\w./:-]+$/;

const isMapping = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

// wordsFrom read, or null without one; throws with what is wrong
export function switchWordsFromRead(value) {
	if (value === undefined || value === null) return null;
	if (!isMapping(value) || !isMapping(value.asset)) throw new Error('wordsFrom says where the words of the document are held: { asset: { store, name | itemId } }.');
	const store = String(value.asset.store ?? '').trim();
	const name = String(value.asset.name ?? '').trim();
	const itemId = String(value.asset.itemId ?? '').trim();
	if (!store) throw new Error('The asset of wordsFrom needs store (the id of a store of the asset layer, e.g. local).');
	if (Boolean(name) === Boolean(itemId)) throw new Error('The asset of wordsFrom names its item by name or by itemId, one of them.');
	return { asset: { store, name, itemId, versionId: 'head' } };
}

// the wordsFrom of a document's text, or null (none, or a text that is no document: its reader says why)
export function switchWordsFromOfText(text) {
	try {
		const value = typeof text === 'string' ? yamlParse(text) : text;
		return isMapping(value) ? switchWordsFromRead(value.wordsFrom) : null;
	} catch {
		return null;
	}
}

// the words an item holds: { key: words }; throws with what is wrong
export function switchWordsRead(text) {
	const value = typeof text === 'string' ? (text.trim() ? yamlParse(text) : {}) : text;
	if (!isMapping(value)) throw new Error('A words item is a mapping: words: { key: words }.');
	const words = value.words ?? {};
	if (!isMapping(words)) throw new Error('words of a words item is a mapping of a key to its words.');
	const out = {};
	for (const [key, text_] of Object.entries(words)) {
		if (!SWITCH_WORDS_KEY_RE.test(key)) throw new Error(`The key ${key} of a words item has other letters than letters, digits and . / : - _.`);
		if (typeof text_ !== 'string') throw new Error(`The words of ${key} are a text.`);
		out[key] = text_;
	}
	return out;
}

// the text of a words item holding words (in the order of the keys before, new keys after)
export function switchWordsText(words, wordsBefore = {}) {
	const ordered = {};
	for (const key of Object.keys(wordsBefore)) if (key in words) ordered[key] = words[key];
	for (const key of Object.keys(words)) if (!(key in ordered)) ordered[key] = words[key];
	return yamlStringify({ words: ordered });
}

// every diagram of a document: a scene's own, or each of its views'
function diagramListOf(doc) {
	const out = [];
	for (const scene of doc?.sceneList ?? []) {
		if (isMapping(scene?.diagram)) out.push({ path: scene.path, diagram: scene.diagram });
		for (const view of scene?.viewList ?? []) if (isMapping(view?.diagram)) out.push({ path: `${scene.path}@${view.id}`, diagram: view.diagram });
	}
	return out;
}

// the fields of a node a word is shown in: [the field, the key naming its word, the values filled in]
const WORDS_FIELD_LIST = [['text', 'textKey', 'textValues'], ['title', 'titleKey', 'titleValues']];

// a word with what its {name}s stand for filled in (a name without a value stays as it is written)
export function switchWordsFill(word, values) {
	if (!isMapping(values)) return word;
	return String(word).replace(/\{([\w.-]+)\}/g, (whole, name) => (name in values ? String(values[name]) : whole));
}

// a word typed where values were filled in, as the item keeps it: each value it still holds written {name} again. With
// the word as the item held it (template), its names are found in their order, each the next place of its value (so two
// names of one value keep their places); without it, the longest value first (so a value inside another is not taken
// out of it)
export function switchWordsUnfill(text, values, template) {
	if (!isMapping(values)) return text;
	if (typeof template === 'string') {
		const order = [...template.matchAll(/\{([\w.-]+)\}/g)].map((found) => found[1]).filter((name) => name in values && String(values[name] ?? ''));
		let out = '';
		let rest = String(text);
		for (const name of order) {
			const value = String(values[name]);
			const at = rest.indexOf(value);
			if (at < 0) continue;
			out += `${rest.slice(0, at)}{${name}}`;
			rest = rest.slice(at + value.length);
		}
		return out + rest;
	}
	let out = String(text);
	const entryList = Object.entries(values).map(([name, value]) => [name, String(value ?? '')]).filter(([, value]) => value).sort((a, b) => b[1].length - a[1].length);
	const marker = (index) => `\u0000${index}\u0000`;
	entryList.forEach(([, value], index) => { out = out.split(value).join(marker(index)); });
	entryList.forEach(([name], index) => { out = out.split(marker(index)).join(`{${name}}`); });
	return out;
}

// a value of a node's data with the words of the item shown where it names one: the data itself, or any part of it (a
// cell of a sheet: { text, textKey, textValues }), a copy where something changed
function wordsDataApply(value, words) {
	if (Array.isArray(value)) {
		const list = value.map((item) => wordsDataApply(item, words));
		return list.some((item, index) => item !== value[index]) ? list : value;
	}
	if (!isMapping(value)) return value;
	let out = value;
	for (const [field, keyField, valuesField] of WORDS_FIELD_LIST) {
		const key = out[keyField];
		if (typeof key !== 'string' || !(key in words)) continue;
		const shown = switchWordsFill(words[key], out[valuesField]);
		if (out[field] !== shown) out = { ...out, [field]: shown };
	}
	for (const [name, item] of Object.entries(out)) {
		if (name.endsWith('Values') || !(Array.isArray(item) || isMapping(item))) continue;
		const next = wordsDataApply(item, words);
		if (next !== item) out = { ...out, [name]: next };
	}
	return out;
}

// a document (parsed) with the words of the item shown by the nodes naming them (their data, or a part of it): a copy, the
// document untouched
export function switchDocWordsApply(doc, words) {
	if (!isMapping(doc) || !words) return doc;
	const nodeApply = (node) => {
		if (!isMapping(node?.data)) return node;
		const data = wordsDataApply(node.data, words);
		return data === node.data ? node : { ...node, data };
	};
	const diagramApply = (diagram) => (isMapping(diagram) && Array.isArray(diagram.nodes) ? { ...diagram, nodes: diagram.nodes.map(nodeApply) } : diagram);
	return {
		...doc,
		sceneList: (doc.sceneList ?? []).map((scene) => ({
			...scene,
			...(scene?.diagram ? { diagram: diagramApply(scene.diagram) } : {}),
			...(scene?.viewList ? { viewList: scene.viewList.map((view) => ({ ...view, ...(view?.diagram ? { diagram: diagramApply(view.diagram) } : {}) })) } : {}),
		})),
	};
}

// the places of a node's data showing a word: { [where]: { key, text, values } }, where its path in the data and the field
function wordsSiteMap(value, path = '', out = {}) {
	if (Array.isArray(value)) {
		value.forEach((item, index) => wordsSiteMap(item, `${path}/${index}`, out));
		return out;
	}
	if (!isMapping(value)) return out;
	for (const [field, keyField, valuesField] of WORDS_FIELD_LIST) {
		if (typeof value[keyField] === 'string' && typeof value[field] === 'string') out[`${path}#${field}`] = { key: value[keyField], text: value[field], values: value[valuesField] };
	}
	for (const [name, item] of Object.entries(value)) if (!name.endsWith('Values') && (Array.isArray(item) || isMapping(item))) wordsSiteMap(item, `${path}/${name}`, out);
	return out;
}

// the words typed on nodes naming a key (their data, or a part of it), between a document and its edit: { key: words }
// (the values filled in written {name} again, by the words the item holds: words). A place is the same by its scene (or
// view), its node's id and its path in the node's data; a key shown at two places takes the words of the one changed
export function switchWordsChangedOf(docBefore, docAfter, words = {}) {
	const before = new Map();
	for (const { path, diagram } of diagramListOf(docBefore)) for (const node of diagram.nodes ?? []) before.set(`${path}\u0000${node?.id}`, node);
	const changed = {};
	for (const { path, diagram } of diagramListOf(docAfter)) {
		for (const node of diagram.nodes ?? []) {
			if (!isMapping(node?.data)) continue;
			const was = before.get(`${path}\u0000${node.id}`);
			if (!was) continue;
			const siteBefore = wordsSiteMap(was.data);
			for (const [where, site] of Object.entries(wordsSiteMap(node.data))) {
				const old = siteBefore[where];
				if (old && old.text !== site.text) changed[site.key] = switchWordsUnfill(site.text, site.values, words?.[site.key]);
			}
		}
	}
	return changed;
}
