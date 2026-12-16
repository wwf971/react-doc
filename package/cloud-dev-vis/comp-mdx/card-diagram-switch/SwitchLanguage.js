import { yamlDocumentParse, yamlParse, yamlStringify } from '../../../../main/frontend/src/lib/yaml.js';
import { textLocalizedGet } from '../../../../main/frontend/src/lib/text-localized.js';

// The languages of a document of scenes (card-diagram-flexible-switch.md#languages): its words written in several
// languages, the reader choosing one in the bar of the block.
//
//   languageList   at the top of the document: the languages its words are written in, in the order offered, the
//                  first the one shown when nothing else is said: [en, jp], or [{ id: jp, label: 日本語 }]
//   a text         anywhere a text stands (a title, the text of a card, the label of a line, the words of a background,
//                  the explanation of a focus), a mapping of language to words instead of the words: { en: The door,
//                  jp: 入口 }, the shape of every localized text of the page (lib/text-localized.js). A mapping is such
//                  a text when every key of it is a language of the list and every value a text, so a mapping of the
//                  data (a style: { fill, stroke }) is never taken for one
//
// The block shows the document in one language (switchDocLanguageApply): every such text replaced by its words in that
// language, or its first words where it has none, so the rest of the layer never sees a mapping. A scene edited in a
// language writes what was typed into that language of each text, and keeps the others (switchDocLanguageMerge).
// What languages a scene has is what its texts are written in (switchSceneLanguageListOf): a scene whose words are in
// one language has nothing to switch.

const isMapping = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const LANGUAGE_ID_RE = /^[A-Za-z][\w-]*$/;

// the words a language is offered with, where the document gives none
const LANGUAGE_LABEL_BY_ID = { en: 'English', jp: '日本語', ja: '日本語', zh: '中文', ko: '한국어', fr: 'Français', de: 'Deutsch', es: 'Español' };
export const switchLanguageLabelOf = (id) => LANGUAGE_LABEL_BY_ID[id] ?? id.toUpperCase();

// languageList read: [{ id, label }], [] without one; throws with what is wrong
export function switchLanguageListRead(value) {
	if (value === undefined || value === null) return [];
	if (!Array.isArray(value)) throw new Error('languageList is a list of the languages the words are written in: [en, jp].');
	const idSet = new Set();
	return value.map((item) => {
		const id = String(isMapping(item) ? item.id ?? '' : item ?? '').trim();
		if (!LANGUAGE_ID_RE.test(id)) throw new Error(`A language of languageList is a code of letters, digits and - (en, jp, pt-BR), not "${id}".`);
		if (idSet.has(id)) throw new Error(`The language ${id} is in languageList twice.`);
		idSet.add(id);
		const label = isMapping(item) && typeof item.label === 'string' && item.label.trim() ? item.label.trim() : switchLanguageLabelOf(id);
		return { id, label };
	});
}

// the languageList of a document's text, [] for none or for a text that is no document (its reader says why)
export function switchLanguageListOfText(text) {
	try {
		const value = typeof text === 'string' ? yamlParse(text) : text;
		return isMapping(value) ? switchLanguageListRead(value.languageList) : [];
	} catch {
		return [];
	}
}

// whether a value is a text written in several languages of the set
export function switchTextIsLocalized(value, idSet) {
	if (!isMapping(value)) return false;
	const entryList = Object.entries(value);
	return entryList.length > 0 && entryList.every(([key, text]) => idSet.has(key) && typeof text === 'string');
}

// a value with every text of it shown in a language (the value itself where nothing is localized)
function valueApply(value, language, idSet) {
	if (switchTextIsLocalized(value, idSet)) return textLocalizedGet(value, language).text;
	if (Array.isArray(value)) {
		const list = value.map((item) => valueApply(item, language, idSet));
		return list.some((item, index) => item !== value[index]) ? list : value;
	}
	if (!isMapping(value)) return value;
	let out = value;
	for (const [key, item] of Object.entries(value)) {
		const next = valueApply(item, language, idSet);
		if (next !== item) out = out === value ? { ...value, [key]: next } : Object.assign(out, { [key]: next });
	}
	return out;
}

// a document (parsed) shown in a language: a copy, every text of it in that language; the document as it is without a
// languageList
export function switchDocLanguageApply(doc, language) {
	if (!isMapping(doc)) return doc;
	const languageList = switchLanguageListRead(doc.languageList);
	if (!languageList.length) return doc;
	const idSet = new Set(languageList.map((item) => item.id));
	const shown = languageList.some((item) => item.id === language) ? language : languageList[0].id;
	return valueApply(doc, shown, idSet);
}

// a document's text shown in a language (the text as it is when it has no languages, or is no document)
export function switchSourceLanguageApply(text, language) {
	if (typeof text !== 'string' || !/^languageList\s*:/m.test(text)) return text;
	try {
		const doc = yamlParse(text);
		const shown = switchDocLanguageApply(doc, language);
		return shown === doc ? text : yamlStringify(shown, { aliasDuplicateObjects: false });
	} catch {
		return text;
	}
}

// the languages a value's texts are written in, added to a set
function languageCollect(value, idSet, out) {
	if (switchTextIsLocalized(value, idSet)) {
		for (const key of Object.keys(value)) out.add(key);
		return;
	}
	if (Array.isArray(value)) value.forEach((item) => languageCollect(item, idSet, out));
	else if (isMapping(value)) Object.values(value).forEach((item) => languageCollect(item, idSet, out));
}

// what each scene of a document is written in: Map(path -> [{ id, label }], in the order of languageList), the
// languages of a scene's own texts (its diagram, its views, its focus explanations). A scene in one language is absent
export function switchSceneLanguageMapOf(doc) {
	const out = new Map();
	if (!isMapping(doc)) return out;
	let languageList;
	try {
		languageList = switchLanguageListRead(doc.languageList);
	} catch {
		return out;
	}
	if (languageList.length < 2) return out;
	const idSet = new Set(languageList.map((item) => item.id));
	for (const scene of Array.isArray(doc.sceneList) ? doc.sceneList : []) {
		if (!isMapping(scene) || typeof scene.path !== 'string') continue;
		const found = new Set();
		languageCollect(scene, idSet, found);
		if (found.size > 1) out.set(scene.path.replace(/\/+$/, '') || '/', languageList.filter((item) => found.has(item.id)));
	}
	return out;
}

// ---------- an edit written back ----------

// the items of two lists that are one thing: by their id (a node, a line, an entry of a background), by their path (a
// scene), else by their place
function itemKeyOf(item, index) {
	if (isMapping(item) && (typeof item.id === 'string' || typeof item.id === 'number')) return `id:${item.id}`;
	if (isMapping(item) && typeof item.path === 'string') return `path:${item.path}`;
	return `at:${index}`;
}

// an edit made of the document shown in a language, with the texts of the document written in other languages kept: a
// text the edit left as it was shown stays the mapping it is; a text typed anew is written into the language shown
function valueMerge(raw, edited, language, idSet) {
	if (switchTextIsLocalized(raw, idSet)) {
		if (typeof edited !== 'string') return edited;
		if (edited === textLocalizedGet(raw, language).text) return raw;
		return { ...raw, [language]: edited };
	}
	if (Array.isArray(raw) && Array.isArray(edited)) {
		const rawByKey = new Map(raw.map((item, index) => [itemKeyOf(item, index), item]));
		return edited.map((item, index) => {
			const key = itemKeyOf(item, index);
			return rawByKey.has(key) ? valueMerge(rawByKey.get(key), item, language, idSet) : item;
		});
	}
	if (isMapping(raw) && isMapping(edited)) {
		const out = {};
		for (const [key, item] of Object.entries(edited)) out[key] = key in raw ? valueMerge(raw[key], item, language, idSet) : item;
		return out;
	}
	return edited;
}

const valueEqual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// the yaml document made to hold a value, changing only what differs, so its comments and the form of what is the
// same stay (a list of another length, or a value of another kind, is written whole)
function documentPatch(document, path, before, after) {
	if (valueEqual(before, after)) return;
	if (isMapping(before) && isMapping(after) && path.length) {
		for (const key of Object.keys(before)) if (!(key in after)) document.deleteIn([...path, key]);
		for (const [key, value] of Object.entries(after)) {
			if (key in before) documentPatch(document, [...path, key], before[key], value);
			else document.setIn([...path, key], document.createNode(value));
		}
		return;
	}
	if (Array.isArray(before) && Array.isArray(after) && before.length === after.length && path.length) {
		after.forEach((value, index) => documentPatch(document, [...path, index], before[index], value));
		return;
	}
	if (!path.length) {
		document.contents = document.createNode(after);
		return;
	}
	document.setIn(path, document.createNode(after));
}

// the text of a document after an edit made in a language (editedText: the document as shown, edited), written back
// into its text as it was (rawText: its texts in every language, its comments): what the edit changed, the texts
// typed into the language shown. The text as it was when nothing changed
export function switchDocLanguageMerge(rawText, editedText, language) {
	let raw;
	let edited;
	let document;
	try {
		document = yamlDocumentParse(rawText);
		raw = document.toJS();
		edited = yamlParse(editedText);
	} catch {
		return editedText;
	}
	if (!isMapping(raw) || !isMapping(edited)) return editedText;
	const languageList = switchLanguageListRead(raw.languageList);
	if (!languageList.length) return editedText;
	const idSet = new Set(languageList.map((item) => item.id));
	const shown = languageList.some((item) => item.id === language) ? language : languageList[0].id;
	const merged = valueMerge(raw, { ...edited, languageList: raw.languageList }, shown, idSet);
	if (valueEqual(raw, merged)) return rawText;
	for (const key of Object.keys(raw)) if (!(key in merged)) document.delete(key);
	for (const [key, value] of Object.entries(merged)) {
		if (key in raw) documentPatch(document, [key], raw[key], value);
		else document.set(key, document.createNode(value));
	}
	return String(document);
}
