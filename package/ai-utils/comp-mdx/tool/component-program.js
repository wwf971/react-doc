import { drawCodeTranspile } from '../sandbox/draw-transpile.js';

// What a frame runs to draw a component (../../doc/README.md#drawing-a-component): its code made
// JavaScript, with every registered component it uses (and they use) as the registry was at its
// place. Pure.
//
//   componentProgramBuild({ code, registry, name?, props?, label? })
//     -> { code: 0, data: { program, usedList, componentName } } | { code: -1, message, data }
//     code       what the model wrote (JSX)
//     registry   the registry it is read against (../registry/registry.js: registryRead, registryAtCall)
//     name       the name it is registered by (a component registered), '' for a drawing
//     props      what it is drawn with (a drawing: none)
//     program    { main: { js, label }, registry: [{ name, js }], props } (../sandbox/sandbox-document.js)
//     usedList   the registered components it uses, itself and through them, in the order registered
//   componentRegisteredMapGet(registry)   name -> item, the components registered

export const COMPONENT_KIND = 'component';
// the names the frame gives every code, beside the registered components
export const COMPONENT_SCOPE_NAME_LIST = ['React', 'Fragment'];
const TRANSPILE_CACHE_MAX = 300;
const transpileCache = new Map();

// the same code is made JavaScript once (a log drawn again reads every registered component again)
export function drawCodeTranspileKept(code, option = {}) {
	const key = `${option.nameWanted ?? ''}\u0000${code}`;
	const found = transpileCache.get(key);
	if (found) return found;
	const result = drawCodeTranspile(code, option);
	if (transpileCache.size >= TRANSPILE_CACHE_MAX) transpileCache.delete(transpileCache.keys().next().value);
	transpileCache.set(key, result);
	return result;
}

export function componentRegisteredMapGet(registry) {
	return new Map((registry?.itemList ?? []).filter((item) => item.kind === COMPONENT_KIND).map((item) => [item.name, item]));
}

function placeTextGet(data) {
	if (!data?.line) return '';
	return data.column ? ` (line ${data.line}, column ${data.column})` : ` (line ${data.line})`;
}

export function componentProgramBuild({ code, registry, name = '', props, label = '' }) {
	const made = drawCodeTranspileKept(String(code ?? ''), { nameWanted: name });
	if (made.code !== 0) return { code: -1, message: `${made.message}${made.message.includes(`(${made.data?.line}:`) ? '' : placeTextGet(made.data)}`, data: made.data ?? {} };
	const registeredMap = componentRegisteredMapGet(registry);
	const unknownList = made.data.jsxNameFreeList.filter((one) => !registeredMap.has(one) && !COMPONENT_SCOPE_NAME_LIST.includes(one));
	if (unknownList.length) {
		const registeredText = registeredMap.size ? ` Registered now: ${[...registeredMap.keys()].join(', ')}.` : ' Nothing is registered in this conversation yet.';
		return {
			code: -1,
			message: `${unknownList.map((one) => `<${one}>`).join(', ')} ${unknownList.length === 1 ? 'is' : 'are'} no component here: register it first with componentRegister, or define it in this code.${registeredText}`,
			data: { unknownList },
		};
	}
	// the registered components it uses, and those they use, as the registry is here
	const usedSet = new Set();
	const queue = made.data.nameFreeList.filter((one) => registeredMap.has(one));
	const jsByName = new Map();
	while (queue.length) {
		const one = queue.shift();
		if (usedSet.has(one)) continue;
		usedSet.add(one);
		const item = registeredMap.get(one);
		const itemMade = drawCodeTranspileKept(String(item.value?.code ?? ''), { nameWanted: one });
		if (itemMade.code !== 0) return { code: -1, message: `the registered component ${one} does not read: ${itemMade.message}`, data: { name: one } };
		jsByName.set(one, itemMade.data.js);
		for (const next of itemMade.data.nameFreeList) if (registeredMap.has(next) && !usedSet.has(next)) queue.push(next);
	}
	const usedList = [...registeredMap.keys()].filter((one) => usedSet.has(one));
	return {
		code: 0, message: '',
		data: {
			program: {
				main: { js: made.data.js, label: label || (name ? name : 'the drawing') },
				registry: usedList.map((one) => ({ name: one, js: jsByName.get(one) })),
				...(props && typeof props === 'object' ? { props } : {}),
			},
			usedList,
			componentName: made.data.componentName,
		},
	};
}
