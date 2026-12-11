import { registryAnswerBuild, registryContextTextBuild, registryItemGet, registryRead } from '../registry/registry.js';
import { COMPONENT_KIND, COMPONENT_SCOPE_NAME_LIST, componentProgramBuild, componentRegisteredMapGet } from './component-program.js';

// The common tools of drawing (../../doc/README.md#common-tools): a model draws by writing a React
// component, and registers components of its own to draw with again by their names. Pure: the
// frame that renders is handed in (renderCheck), and so is the log the registry is read from.
//
//   componentToolListCreate({ entryListGet, renderCheck?, kindList? }) -> [registryList, componentRegister, componentDraw]
//     entryListGet   () -> the log of the conversation as it is now (the session's entryList): what is
//                    registered is read from it (../registry/registry.js)
//     renderCheck    (program, { signal }) -> { code, message, data: { width, height, widthPlace } }: the
//                    program drawn once where nobody sees it (../sandbox/sandbox-check.js). absent (a
//                    test, a page without a DOM): the code is read and its names checked, not drawn
//     kindList       the kinds of things registered (COMPONENT_REGISTRY_KIND and any other)
//   COMPONENT_REGISTRY_KIND    the kind "component" of the registry
//   registryContextTextGet(entryList, kindList)   the line the model is told every turn: what is registered
//
// WHAT A TOOL CHECKS BEFORE IT ANSWERS: that the code reads (where it does not, the line and column),
// that every element of a capitalized name is declared in it or registered, and, where a frame can be
// made, that it draws (what it threw, with the component it threw in). Whatever fails is answered as
// an error, in words the model can fix it by.

export const TOOL_REGISTRY_LIST = 'registryList';
export const TOOL_COMPONENT_REGISTER = 'componentRegister';
export const TOOL_COMPONENT_DRAW = 'componentDraw';

const NAME_PATTERN = /^[A-Z][A-Za-z0-9]{0,47}$/;
// names a component cannot take: those the frame gives every code
const NAME_RESERVED_LIST = [...COMPONENT_SCOPE_NAME_LIST, 'Children', 'Component', 'Drawing'];
const DESCRIPTION_LENGTH_MAX = 300;
const CODE_LENGTH_MAX = 60000;

// a component registered, as the registry keeps it: what componentRegister was asked with
export const COMPONENT_REGISTRY_KIND = {
	kind: COMPONENT_KIND,
	registerToolName: TOOL_COMPONENT_REGISTER,
	entryRead: (args) => {
		if (!args || typeof args.name !== 'string' || typeof args.code !== 'string') return null;
		return {
			name: args.name, code: args.code,
			description: typeof args.description === 'string' ? args.description : '',
			...(args.example && typeof args.example === 'object' && !Array.isArray(args.example) ? { example: args.example } : {}),
		};
	},
	lineGet: (item) => `component <${item.name}>${item.value?.description ? `: ${item.value.description}` : ''}`,
};

export function registryContextTextGet(entryList, kindList = [COMPONENT_REGISTRY_KIND]) {
	return registryContextTextBuild(registryRead(entryList, { kindList }), { kindList });
}

// what every drawing may use, said once in the descriptions of the tools
const RULE_TEXT = [
	'The code is JavaScript with JSX (no TypeScript). It runs in a sandboxed frame of the page:',
	'- In scope, never imported: React (React.*), Fragment, useState, useEffect, useLayoutEffect, useMemo, useCallback, useRef, useReducer, useContext, createContext, memo, forwardRef, and every component registered in this conversation by its name. An import from react is accepted; nothing else can be imported.',
	'- No network: fetch, XHR, sockets and pictures or fonts from addresses are blocked. A picture is inline SVG, a canvas, or a data: URL. Links do not open.',
	'- The frame is as wide as the chat column (about 560 to 800 px: make the drawing fit that width, or wrap) and as high as what is drawn. Its background is transparent.',
	'- The look of the page is in CSS variables: var(--text), var(--text-muted), var(--line), var(--background), var(--surface), var(--surface-muted), var(--accent), var(--accent-text), var(--danger), and the page font is inherited. Light or dark follows the page: use these instead of fixed colors for text, lines and surfaces. Style with inline styles or a <style> element.',
	'- State, clicks, inputs and animation (requestAnimationFrame, setInterval in an effect) work; a loop that runs longer than 1.5 s is stopped. Nothing is kept: a reload draws it anew.',
].join('\n');

function textOf(value) {
	return typeof value === 'string' ? value : '';
}

function sizeNoteGet(size) {
	if (!size || !size.widthPlace || !size.width) return '';
	return size.width > size.widthPlace + 1 ? `It is wider than its place (${size.width} px > ${size.widthPlace} px): it scrolls sideways. Make it narrower if it should be seen whole.` : '';
}

async function renderRun(renderCheck, program, signal) {
	if (typeof renderCheck !== 'function') return { code: 0, message: '', data: null, isSkipped: true };
	let result;
	try {
		result = await renderCheck(program, { signal });
	} catch (error) {
		result = { code: -1, message: String(error?.message ?? error) };
	}
	return result ?? { code: -1, message: 'it was not drawn' };
}

export function componentToolListCreate({ entryListGet, renderCheck, kindList = [COMPONENT_REGISTRY_KIND] } = {}) {
	const registryNow = () => registryRead(typeof entryListGet === 'function' ? entryListGet() ?? [] : [], { kindList });

	const registryList = {
		name: TOOL_REGISTRY_LIST,
		description: 'What is registered in this conversation (components registered with componentRegister): each name, kind and description. With a name, that one with its code and its example. Call it to see how a registered component is written before using or replacing it.',
		parameters: {
			type: 'object',
			properties: {
				kind: { type: 'string', description: 'only things of this kind (component)' },
				name: { type: 'string', description: 'one thing: its code too' },
			},
			required: [],
		},
		run: async (args = {}) => {
			const registry = registryNow();
			const itemList = registry.itemList.filter((item) => (!args.kind || item.kind === args.kind) && (!args.name || item.name === args.name));
			if (args.name) {
				if (!itemList.length) return { found: false, note: `nothing is registered as ${args.name}${args.kind ? ` of the kind ${args.kind}` : ''}` };
				return { found: true, list: itemList.map((item) => ({ kind: item.kind, name: item.name, ...item.value, registeredTimes: registry.registrationList.filter((one) => one.kind === item.kind && one.name === item.name).length })) };
			}
			if (!itemList.length) return { list: [], note: 'nothing is registered in this conversation yet' };
			return { list: itemList.map((item) => ({ kind: item.kind, name: item.name, description: textOf(item.value?.description) })) };
		},
	};

	const componentRegister = {
		name: TOOL_COMPONENT_REGISTER,
		description: [
			'Register a React component for this conversation, to use again by its name in later drawings (componentDraw) and in other registered components, instead of writing it again: for anything drawn more than once (a card, a badge, a node of a diagram, a chart of one shape). Registering costs one call; every later use is one element.',
			'It takes props. Write it as `export default function Name(props) { … }` (or destructure the props). Registering a name again replaces it from then on; what was drawn before stays as it was drawn.',
			'Give an example of its props: it is drawn with them once as a check, and shown to the person. Give a description of what it draws and of its props: it is listed for you with every later message.',
			RULE_TEXT,
		].join('\n'),
		parameters: {
			type: 'object',
			properties: {
				name: { type: 'string', description: 'its name: capitalized letters and digits (StatusBadge)' },
				code: { type: 'string', description: 'the component, as JSX' },
				description: { type: 'string', description: 'one line: what it draws and its props (label: text, tone: ok | warn | error)' },
				example: { type: 'object', description: 'props to draw it with once, as a check' },
			},
			required: ['name', 'code', 'description'],
		},
		run: async (args = {}, { signal } = {}) => {
			const name = textOf(args.name).trim();
			if (!NAME_PATTERN.test(name)) throw new Error(`the name ${JSON.stringify(name)} is no component name: a capital letter, then letters and digits (at most 48)`);
			if (NAME_RESERVED_LIST.includes(name)) throw new Error(`${name} is a name the frame gives already: choose another`);
			const code = textOf(args.code);
			if (code.length > CODE_LENGTH_MAX) throw new Error(`the code is longer than ${CODE_LENGTH_MAX} characters: split it into registered components`);
			if (textOf(args.description).length > DESCRIPTION_LENGTH_MAX) throw new Error(`the description is longer than ${DESCRIPTION_LENGTH_MAX} characters: one line`);
			const registry = registryNow();
			const example = args.example && typeof args.example === 'object' && !Array.isArray(args.example) ? args.example : null;
			const built = componentProgramBuild({ code, registry, name, props: example ?? undefined, label: name });
			if (built.code !== 0) throw new Error(built.message);
			const isReplaced = Boolean(registryItemGet(registry, COMPONENT_KIND, name));
			let checked = 'read, not drawn: give an example of its props to have it drawn as a check';
			let size = null;
			if (example) {
				const drawn = await renderRun(renderCheck, built.data.program, signal);
				if (drawn.code !== 0) throw new Error(`drawn with the example it fails: ${drawn.message}`);
				if (!drawn.isSkipped) {
					checked = 'drawn with the example';
					size = drawn.data ?? null;
				} else checked = 'read; not drawn here (no frame can be made)';
			}
			return registryAnswerBuild({ kind: COMPONENT_KIND, name }, {
				replaced: isReplaced,
				checked,
				...(size ? { size: { width: size.width, height: size.height } } : {}),
				...(built.data.usedList.length ? { uses: built.data.usedList } : {}),
				use: `<${name} … /> in componentDraw or in another registered component`,
			});
		},
	};

	const componentDraw = {
		name: TOOL_COMPONENT_DRAW,
		description: [
			'Draw something for the person: write a React component, and the page draws it in the conversation where this call stands (a diagram, a chart, a table, a card, a small interactive thing). Prefer it to words wherever a picture says more.',
			'The component takes NO props and draws itself: put the data in the code. End the code with `export default function Drawing() { … }`. Use registered components by their names (<StatusBadge tone="ok" label="ready" />) instead of writing again what was registered; register what you will draw more than once first (componentRegister).',
			'The answer says that it was drawn and its size, or the error to fix (then call again with the code fixed). The person sees the drawing, not the code.',
			RULE_TEXT,
		].join('\n'),
		parameters: {
			type: 'object',
			properties: {
				code: { type: 'string', description: 'the component, as JSX, ending with export default function Drawing() { … }' },
				title: { type: 'string', description: 'a few words naming what is drawn, shown with it' },
			},
			required: ['code'],
		},
		run: async (args = {}, { signal } = {}) => {
			const code = textOf(args.code);
			if (code.length > CODE_LENGTH_MAX) throw new Error(`the code is longer than ${CODE_LENGTH_MAX} characters: register parts of it as components`);
			const registry = registryNow();
			const built = componentProgramBuild({ code, registry, label: textOf(args.title) || 'the drawing' });
			if (built.code !== 0) throw new Error(built.message);
			const drawn = await renderRun(renderCheck, built.data.program, signal);
			if (drawn.code !== 0) throw new Error(`it does not draw: ${drawn.message}`);
			const size = drawn.isSkipped ? null : drawn.data ?? null;
			const note = sizeNoteGet(size);
			return {
				drawn: true,
				...(size ? { size: { width: size.width, height: size.height } } : { checked: 'read; not drawn here (no frame can be made): the page draws it when it is shown' }),
				...(built.data.usedList.length ? { uses: built.data.usedList } : {}),
				...(note ? { note } : {}),
			};
		},
	};

	return [registryList, componentRegister, componentDraw];
}

// the components registered, by name (what a view reads to know a name)
export { componentRegisteredMapGet };
