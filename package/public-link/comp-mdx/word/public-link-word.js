import { PUBLIC_LINK_WORD_JA } from './public-link-word-ja.js';

// The words of the package (../../doc/README.md#languages): every text a person reads of it (a
// button, a title, a hint, a state, why something cannot be done) goes through publicLinkWord,
// written here in English. The package chooses no language: the page that shows it says which one
// is shown (publicLinkLanguageSet), and the package draws its words in it from a dictionary of its own.
//
//   publicLinkWord('Copy')                             'Copy', or the same in the language shown
//   publicLinkWord('{count} active', { count: 3 })     a value put in by its name: the places keep their braces
//
//   publicLinkLanguageSet(() => language.code)         the language shown, read WHEN A TEXT IS DRAWN: a
//                                                      function reading an observable makes what is drawn
//                                                      follow it (an observer, a computed value)
//   publicLinkWordSet((text, valueByName) => …)        a page that words the package itself: its function,
//                                                      in place of the dictionaries (null: the dictionaries again)
//
// A language is a dictionary from the wording a text is written in (English) to its wording in that
// language (public-link-word-ja.js). A text a language does not hold is drawn as written: a new text
// never breaks a language, and publicLinkWordMissingList() says which were drawn without one.
//
// WHAT IS NOT A WORD OF THE PACKAGE: what a service answered (the message of a refusal, the label
// of a permission and what it says) and what the owner typed (a note) are drawn as they come; so
// is what a host hands in (what a link opens, the label of a permission, why every link gives it,
// a line of its own), which the host says in its own language.

export const PUBLIC_LINK_LANGUAGE_LIST = ['en', 'ja'];
const DICTIONARY_BY_CODE = { ja: PUBLIC_LINK_WORD_JA };
const CODE_WRITTEN = 'en';

// the places of a text filled: {count} by valueByName.count; a place nothing fills is kept as written
export function publicLinkWordFill(text, valueByName) {
	if (!valueByName) return text;
	return text.replace(/\{(\w+)\}/g, (whole, name) => (valueByName[name] === undefined || valueByName[name] === null ? whole : String(valueByName[name])));
}

let languageGet = null;
let wordGet = null;
const missing = new Set();

export const publicLinkWordMissingList = () => [...missing].sort();

// the language shown: what the page says, English when it says none (or one the package has not)
export function publicLinkLanguageGet() {
	let code = '';
	try {
		code = typeof languageGet === 'function' ? String(languageGet() ?? '') : '';
	} catch {
		code = '';
	}
	return PUBLIC_LINK_LANGUAGE_LIST.includes(code) ? code : CODE_WRITTEN;
}

// a text in a language: its entry, else the text as written
export function publicLinkWordTranslate(code, text, valueByName) {
	if (typeof text !== 'string' || text === '') return text;
	if (code === CODE_WRITTEN) return publicLinkWordFill(text, valueByName);
	const found = DICTIONARY_BY_CODE[code]?.[text];
	if (found === undefined) {
		missing.add(`${code}: ${text}`);
		return publicLinkWordFill(text, valueByName);
	}
	return publicLinkWordFill(found, valueByName);
}

export function publicLinkWord(text, valueByName) {
	if (wordGet) return wordGet(text, valueByName);
	return publicLinkWordTranslate(publicLinkLanguageGet(), text, valueByName);
}

export function publicLinkLanguageSet(languageGetNext) {
	languageGet = typeof languageGetNext === 'function' ? languageGetNext : null;
}

export function publicLinkWordSet(wordGetNext) {
	wordGet = typeof wordGetNext === 'function' ? wordGetNext : null;
}
