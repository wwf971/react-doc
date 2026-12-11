import { AI_WORD_JA } from './ai-word-ja.js';

// The words of the package (../../doc/README.md#languages): every text a person reads of it (a
// button, a title, a hint, a state, why something cannot be done) goes through aiWord, written
// here in English. The package chooses no language: the page that shows it says which one is
// shown (aiLanguageSet), and the package draws its words in it from a dictionary of its own.
//
//   aiWord('Send')                                'Send', or the same in the language shown
//   aiWord('{count} kept', { count: 3 })          a value put in by its name: the places keep their braces
//
//   aiLanguageSet(() => language.code)            the language shown, read WHEN A TEXT IS DRAWN: a
//                                                 function reading an observable makes what is drawn
//                                                 follow it (an observer, a computed value)
//   aiWordSet((text, valueByName) => …)           a page that words the package itself: its function,
//                                                 in place of the dictionaries (null: the dictionaries again)
//
// A language is a dictionary from the wording a text is written in (English) to its wording in that
// language (ai-word-ja.js). A text a language does not hold is drawn as written: a new text never
// breaks a language, and aiWordMissingList() says which were drawn without one.
//
// WHAT IS NOT A WORD OF THE PACKAGE: what is said to a model (the answer of a tool, why a call was
// not run, the note of a conversation taken up again) stays as it is written, in English, whatever
// the person reads; so does what a service answered.

export const AI_LANGUAGE_LIST = ['en', 'ja'];
const DICTIONARY_BY_CODE = { ja: AI_WORD_JA };
const CODE_WRITTEN = 'en';

// the places of a text filled: {count} by valueByName.count; a place nothing fills is kept as written
export function aiWordFill(text, valueByName) {
	if (!valueByName) return text;
	return text.replace(/\{(\w+)\}/g, (whole, name) => (valueByName[name] === undefined || valueByName[name] === null ? whole : String(valueByName[name])));
}

// WHAT THE PAGE SAID IS KEPT ONCE FOR THE RUNTIME, not per copy of this module: a harness a service
// brings as a module of its own carries its copy of the package, whose words (why a turn failed)
// are drawn by the page all the same. Every copy reads the one state, under a symbol of the
// registry of the runtime.
const STATE_KEY = Symbol.for('react-doc.ai-utils.word');
const state = globalThis[STATE_KEY] ?? (globalThis[STATE_KEY] = { languageGet: null, wordGet: null, missing: new Set() });
const missing = state.missing;

export const aiWordMissingList = () => [...missing].sort();

// the language shown: what the page says, English when it says none (or one the package has not)
export function aiLanguageGet() {
	let code = '';
	try {
		code = typeof state.languageGet === 'function' ? String(state.languageGet() ?? '') : '';
	} catch {
		code = '';
	}
	return AI_LANGUAGE_LIST.includes(code) ? code : CODE_WRITTEN;
}

// a text in a language: its entry, else the text as written
export function aiWordTranslate(code, text, valueByName) {
	if (typeof text !== 'string' || text === '') return text;
	if (code === CODE_WRITTEN) return aiWordFill(text, valueByName);
	const found = DICTIONARY_BY_CODE[code]?.[text];
	if (found === undefined) {
		missing.add(`${code}: ${text}`);
		return aiWordFill(text, valueByName);
	}
	return aiWordFill(found, valueByName);
}

export function aiWord(text, valueByName) {
	if (state.wordGet) return state.wordGet(text, valueByName);
	return aiWordTranslate(aiLanguageGet(), text, valueByName);
}

export function aiLanguageSet(languageGetNext) {
	state.languageGet = typeof languageGetNext === 'function' ? languageGetNext : null;
}

export function aiWordSet(wordGetNext) {
	state.wordGet = typeof wordGetNext === 'function' ? wordGetNext : null;
}
