import { Parser } from 'acorn';
import acornJsx from 'acorn-jsx';
import { buildJsx } from 'estree-util-build-jsx';
import { toJs } from 'estree-util-to-js';

// The source of a component a model wrote (JavaScript with JSX), made into plain JavaScript a
// frame runs (../../doc/README.md#the-frame-a-drawing-runs-in). Pure: a text in, a text out, no
// page and nothing run. The page does this itself, since it is only a transform of words; what
// the words do is run in the frame alone.
//
//   drawCodeTranspile(code, { nameWanted? })
//     -> { code: 0, data: { js, componentName, jsxNameFreeList, nameFreeList } }
//      | { code: -1, message, data: { line?, column? } }
//
//   js                 the body of a function: what it runs, then `return` of the component. It reads
//                      React, its hooks and the registered components from the scope the frame gives
//                      it (sandbox-document.js), never by an import
//   componentName      what the component is called ('' : it was written without a name)
//   jsxNameFreeList    the names written as elements (<Badge />) that the code does not declare: to be
//                      found among the registered components, or the code is refused
//   nameFreeList       every capitalized name the code reads and does not declare: the registered
//                      components it may use (its elements among them)
//
// Which component the code is:
//   export default <a function | a class | an expression>   the one meant
//   else a function or a constant named nameWanted           (a component registered by its name)
//   else the last function or constant of a capitalized name declared at the top
//   else the code is one expression: a function, or an element (drawn as it is)
//
// What is taken, beyond JSX: `import … from 'react'` (and preact, react-dom) is read as names of the
// React given in scope; any other import is refused, since nothing else can be reached from the
// frame. `export` before a declaration is dropped.
//
// A DRAWING STAYS IN ITS FRAME. No rule of a browser stops a frame going to another address itself,
// so the plain ways of it are refused here (the global location or navigation, window.location,
// window.open, document.write, a meta refresh); the page takes away a frame that went all the same
// (../sandbox/SandboxFrame.jsx).
//
// A LOOP THAT RUNS FOREVER STOPS. Each loop (while, do, for, for in, for of) that does not wait
// (no await, no yield in it) is given a clock: past LOOP_MS it throws, so a drawing written wrong
// fails with words instead of holding the frame. Recursion without end fails by itself (the stack).

export const LOOP_MS = 1500;
// the name the scope gives the clock of the loops (sandbox-document.js gives it)
export const LOOP_GUARD_NAME = '__drawLoopGuard';
// what the default of the code is kept in, when it has no name of its own
const DEFAULT_NAME = '__drawDefault';
// the modules an import may name: the React of the frame
const IMPORT_REACT_LIST = ['react', 'react-dom', 'react-dom/client', 'preact', 'preact/hooks', 'preact/compat'];
const NAME_CAPITAL = /^[A-Z]/;
// what a frame would leave by (another address in it): refused where it is written plainly
const GLOBAL_OBJECT_LIST = ['window', 'self', 'globalThis', 'top', 'parent', 'frames', 'document'];
const LEAVE_TEXT = 'a drawing stays in its frame: it goes to no other address (location, navigation, window.open, a refresh are not taken). Draw links as words';

const ParserJsx = Parser.extend(acornJsx());

function fail(message, more = {}) {
	return { code: -1, message, data: more };
}

// every node of a tree, with its parent and the key it stands under: visit(node, parent, key)
function walk(node, visit, parent = null, key = '') {
	if (!node || typeof node !== 'object') return;
	if (Array.isArray(node)) {
		for (const one of node) walk(one, visit, parent, key);
		return;
	}
	if (typeof node.type !== 'string') return;
	if (visit(node, parent, key) === false) return;
	for (const [childKey, child] of Object.entries(node)) {
		if (childKey === 'loc' || childKey === 'range' || childKey === 'start' || childKey === 'end') continue;
		if (child && typeof child === 'object') walk(child, visit, node, childKey);
	}
}

// the names a pattern declares (const { a, b: [c] } = …)
function patternNameListGet(pattern, list = []) {
	if (!pattern) return list;
	if (pattern.type === 'Identifier') list.push(pattern.name);
	else if (pattern.type === 'ObjectPattern') for (const property of pattern.properties) patternNameListGet(property.type === 'RestElement' ? property.argument : property.value, list);
	else if (pattern.type === 'ArrayPattern') for (const element of pattern.elements) patternNameListGet(element, list);
	else if (pattern.type === 'AssignmentPattern') patternNameListGet(pattern.left, list);
	else if (pattern.type === 'RestElement') patternNameListGet(pattern.argument, list);
	return list;
}

// every name the code declares, wherever: a set (no scopes: a name declared anywhere counts as known)
function declaredNameSetGet(tree) {
	const set = new Set();
	walk(tree, (node) => {
		if (node.type === 'VariableDeclarator') patternNameListGet(node.id).forEach((name) => set.add(name));
		else if (node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression' || node.type === 'ArrowFunctionExpression') {
			if (node.id?.name) set.add(node.id.name);
			for (const param of node.params ?? []) patternNameListGet(param).forEach((name) => set.add(name));
		} else if (node.type === 'ClassDeclaration' || node.type === 'ClassExpression') {
			if (node.id?.name) set.add(node.id.name);
		} else if (node.type === 'CatchClause') patternNameListGet(node.param).forEach((name) => set.add(name));
		else if (node.type === 'ImportSpecifier' || node.type === 'ImportDefaultSpecifier' || node.type === 'ImportNamespaceSpecifier') set.add(node.local.name);
		return true;
	});
	return set;
}

// the root name of an element's name: <Badge>, <Chart.Axis> -> Chart; '' for a tag (<div>)
function jsxRootNameGet(nameNode) {
	if (!nameNode) return '';
	if (nameNode.type === 'JSXIdentifier') return NAME_CAPITAL.test(nameNode.name) ? nameNode.name : '';
	if (nameNode.type === 'JSXMemberExpression') {
		let object = nameNode.object;
		while (object?.type === 'JSXMemberExpression') object = object.object;
		return object?.type === 'JSXIdentifier' ? object.name : '';
	}
	return '';
}

// the capitalized names the code reads: as elements, and as values (a name in an expression; never
// a key of an object or the name of a member)
function nameUsedListGet(tree) {
	const jsxSet = new Set();
	const allSet = new Set();
	walk(tree, (node, parent, key) => {
		if (node.type === 'JSXOpeningElement') {
			const name = jsxRootNameGet(node.name);
			if (name) {
				jsxSet.add(name);
				allSet.add(name);
			}
		} else if (node.type === 'Identifier' && NAME_CAPITAL.test(node.name)) {
			const isMemberName = parent?.type === 'MemberExpression' && key === 'property' && !parent.computed;
			const isKey = (parent?.type === 'Property' || parent?.type === 'PropertyDefinition' || parent?.type === 'MethodDefinition') && key === 'key' && !parent.computed;
			if (!isMemberName && !isKey) allSet.add(node.name);
		}
		return true;
	});
	return { jsxList: [...jsxSet], allList: [...allSet] };
}

// a plain way out of the frame, written in the code: its line, or 0. the global location or
// navigation (not one the code declares), window.location, window.open, document.write, a meta
// refresh (httpEquiv)
function leaveLineGet(tree, declaredSet) {
	let line = 0;
	walk(tree, (node, parent, key) => {
		if (line) return false;
		const at = node.loc?.start?.line ?? 1;
		if (node.type === 'Identifier' && (node.name === 'location' || node.name === 'navigation') && !declaredSet.has(node.name)) {
			const isMemberName = parent?.type === 'MemberExpression' && key === 'property' && !parent.computed;
			const isKey = parent?.type === 'Property' && key === 'key' && !parent.computed;
			if (!isMemberName && !isKey) line = at;
		} else if (node.type === 'MemberExpression' && !node.computed && node.object?.type === 'Identifier' && GLOBAL_OBJECT_LIST.includes(node.object.name) && !declaredSet.has(node.object.name)) {
			if (['location', 'navigation', 'open', 'write', 'writeln'].includes(node.property?.name)) line = at;
		} else if (node.type === 'JSXAttribute' && /^http-?equiv$/i.test(String(node.name?.name ?? ''))) line = at;
		return !line;
	});
	return line;
}

// whether a loop waits (an await or a yield in it, outside any function within it): such a loop
// gives the frame back while it runs, and gets no clock
function loopWaitsIs(loop) {
	if (loop.type === 'ForOfStatement' && loop.await) return true;
	let isWaiting = false;
	walk(loop.body, (node) => {
		if (isWaiting) return false;
		if (node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression' || node.type === 'ArrowFunctionExpression') return false;
		if (node.type === 'AwaitExpression' || node.type === 'YieldExpression') isWaiting = true;
		return !isWaiting;
	});
	return isWaiting;
}

const LOOP_TYPE_SET = new Set(['WhileStatement', 'DoWhileStatement', 'ForStatement', 'ForInStatement', 'ForOfStatement']);

function identifier(name) {
	return { type: 'Identifier', name };
}

// `if (__drawLoopGuard(started)) {}`: the guard throws once the loop ran too long
function guardStatementBuild(startName) {
	return { type: 'ExpressionStatement', expression: { type: 'CallExpression', callee: identifier(LOOP_GUARD_NAME), arguments: [identifier(startName)], optional: false } };
}

// each loop that does not wait gets a clock: { const started = Date.now(); <the loop, its body first
// asking the guard> }. a loop under a label stays under it (continue label needs its loop there)
function loopGuardAdd(tree) {
	let count = 0;
	// a loop is given its clock once: the walk goes on into what was just wrapped
	const guardedSet = new WeakSet();
	const loopGuard = (loop) => {
		count += 1;
		guardedSet.add(loop);
		const startName = `__drawLoopStart${count}`;
		const body = loop.body;
		loop.body = { type: 'BlockStatement', body: [guardStatementBuild(startName), ...(body?.type === 'BlockStatement' ? body.body : body && body.type !== 'EmptyStatement' ? [body] : [])] };
		return startName;
	};
	const wrap = (statement, startName) => ({
		type: 'BlockStatement',
		body: [
			{
				type: 'VariableDeclaration', kind: 'const',
				declarations: [{ type: 'VariableDeclarator', id: identifier(startName), init: { type: 'CallExpression', callee: { type: 'MemberExpression', object: identifier('Date'), property: identifier('now'), computed: false, optional: false }, arguments: [], optional: false } }],
			},
			statement,
		],
	});
	// a statement standing where statements stand: in a list, or alone (the body of an if)
	const statementMap = (statement) => {
		if (!statement || typeof statement !== 'object') return statement;
		let loop = statement;
		while (loop.type === 'LabeledStatement') loop = loop.body;
		if (!LOOP_TYPE_SET.has(loop.type) || guardedSet.has(loop) || loopWaitsIs(loop)) return statement;
		return wrap(statement, loopGuard(loop));
	};
	walk(tree, (node) => {
		for (const key of ['body', 'consequent', 'alternate']) {
			const value = node[key];
			if (Array.isArray(value)) node[key] = value.map((one) => (one && typeof one === 'object' && one.type && one.type !== 'SwitchCase' ? statementMap(one) : one));
			else if (value && typeof value === 'object' && typeof value.type === 'string' && (node.type === 'IfStatement' || node.type === 'LabeledStatement' || LOOP_TYPE_SET.has(node.type) || node.type === 'WithStatement')) {
				if (node.type === 'LabeledStatement') continue;
				node[key] = statementMap(value);
			}
		}
		return true;
	});
	return count;
}

// `import React, { useState as useS } from 'react'` -> const React = React-of-scope; const { useState: useS } = …
function importReactRewrite(declaration) {
	const list = [];
	for (const specifier of declaration.specifiers ?? []) {
		if (specifier.type === 'ImportDefaultSpecifier' || specifier.type === 'ImportNamespaceSpecifier') {
			if (specifier.local.name !== 'React') list.push({ type: 'VariableDeclaration', kind: 'const', declarations: [{ type: 'VariableDeclarator', id: identifier(specifier.local.name), init: identifier('React') }] });
		} else if (specifier.type === 'ImportSpecifier') {
			const imported = specifier.imported.type === 'Identifier' ? specifier.imported.name : String(specifier.imported.value);
			// a name taken as it is is in scope already
			if (imported === specifier.local.name) continue;
			list.push({
				type: 'VariableDeclaration', kind: 'const',
				declarations: [{ type: 'VariableDeclarator', id: identifier(specifier.local.name), init: { type: 'MemberExpression', object: identifier('React'), property: identifier(imported), computed: false, optional: false } }],
			});
		}
	}
	return list;
}

// the name a top-level statement declares a component by (a function, a class, a constant), '' none
function statementComponentNameGet(statement) {
	if ((statement.type === 'FunctionDeclaration' || statement.type === 'ClassDeclaration') && statement.id?.name) return statement.id.name;
	if (statement.type === 'VariableDeclaration') {
		for (const declarator of [...statement.declarations].reverse()) {
			const init = declarator.init;
			const isComponentLike = init && (init.type === 'ArrowFunctionExpression' || init.type === 'FunctionExpression' || init.type === 'ClassExpression' || init.type === 'CallExpression');
			if (declarator.id?.type === 'Identifier' && isComponentLike) return declarator.id.name;
		}
	}
	return '';
}

export function drawCodeTranspile(codeInput, { nameWanted = '' } = {}) {
	const code = String(codeInput ?? '');
	if (code.trim() === '') return fail('the code is empty: write a component');
	let tree;
	try {
		tree = ParserJsx.parse(code, { ecmaVersion: 'latest', sourceType: 'module', locations: true, allowReturnOutsideFunction: false });
	} catch (error) {
		const line = error?.loc?.line;
		const column = error?.loc?.column;
		// acorn says where: "Unexpected token (3:14)"
		return fail(`the code does not read: ${String(error?.message ?? error)}`, { ...(line ? { line } : {}), ...(Number.isInteger(column) ? { column: column + 1 } : {}) });
	}
	const bodyList = [];
	let defaultName = '';
	let defaultCount = 0;
	for (const statement of tree.body) {
		if (statement.type === 'ImportDeclaration') {
			const source = String(statement.source?.value ?? '');
			if (!IMPORT_REACT_LIST.includes(source)) {
				return fail(`nothing can be imported here (${source}): React, its hooks and the registered components are in scope already, and nothing else can be reached`, { line: statement.loc?.start?.line });
			}
			bodyList.push(...importReactRewrite(statement));
		} else if (statement.type === 'ExportDefaultDeclaration') {
			defaultCount += 1;
			const declaration = statement.declaration;
			if ((declaration.type === 'FunctionDeclaration' || declaration.type === 'ClassDeclaration') && declaration.id?.name) {
				bodyList.push(declaration);
				defaultName = declaration.id.name;
			} else {
				// export default function () {…} | export default () => … | export default memo(…)
				const expression = declaration.type === 'FunctionDeclaration' ? { ...declaration, type: 'FunctionExpression' }
					: declaration.type === 'ClassDeclaration' ? { ...declaration, type: 'ClassExpression' } : declaration;
				bodyList.push({ type: 'VariableDeclaration', kind: 'const', declarations: [{ type: 'VariableDeclarator', id: identifier(DEFAULT_NAME), init: expression }] });
				defaultName = DEFAULT_NAME;
			}
		} else if (statement.type === 'ExportNamedDeclaration') {
			if (statement.source) return fail('nothing can be exported from another module here', { line: statement.loc?.start?.line });
			if (statement.declaration) bodyList.push(statement.declaration);
		} else if (statement.type === 'ExportAllDeclaration') {
			return fail('nothing can be exported from another module here', { line: statement.loc?.start?.line });
		} else bodyList.push(statement);
	}
	if (defaultCount > 1) return fail('the code has more than one export default: one component is drawn');
	let componentName = defaultName;
	if (!componentName && nameWanted) componentName = bodyList.some((statement) => statementComponentNameGet(statement) === nameWanted) ? nameWanted : '';
	if (!componentName) {
		const nameList = bodyList.map(statementComponentNameGet).filter((name) => NAME_CAPITAL.test(name));
		componentName = nameList.at(-1) ?? '';
	}
	if (!componentName && bodyList.length === 1 && bodyList[0].type === 'ExpressionStatement') {
		const expression = bodyList[0].expression;
		const isFunction = expression.type === 'ArrowFunctionExpression' || expression.type === 'FunctionExpression';
		const isElement = expression.type === 'JSXElement' || expression.type === 'JSXFragment';
		if (isFunction || isElement) {
			// an element alone is a component that draws it
			const init = isFunction ? expression : { type: 'ArrowFunctionExpression', params: [], body: expression, expression: true, async: false, generator: false, id: null };
			bodyList[0] = { type: 'VariableDeclaration', kind: 'const', declarations: [{ type: 'VariableDeclarator', id: identifier(DEFAULT_NAME), init }] };
			componentName = DEFAULT_NAME;
		}
	}
	if (!componentName) return fail('the code says no component: end it with `export default function Drawing() { … }`');
	tree.body = [...bodyList, { type: 'ReturnStatement', argument: identifier(componentName) }];
	tree.sourceType = 'script';

	const declaredSet = declaredNameSetGet(tree);
	const leaveLine = leaveLineGet(tree, declaredSet);
	if (leaveLine) return fail(LEAVE_TEXT, { line: leaveLine });
	const used = nameUsedListGet(tree);
	const jsxNameFreeList = used.jsxList.filter((name) => !declaredSet.has(name));
	const nameFreeList = used.allList.filter((name) => !declaredSet.has(name));
	loopGuardAdd(tree);
	let js;
	try {
		buildJsx(tree, { runtime: 'classic', pragma: 'React.createElement', pragmaFrag: 'React.Fragment' });
		js = toJs(tree).value;
	} catch (error) {
		return fail(`the code could not be made into JavaScript: ${String(error?.message ?? error)}`);
	}
	return {
		code: 0, message: '',
		data: { js: `"use strict";\n${js}`, componentName: componentName === DEFAULT_NAME ? '' : componentName, jsxNameFreeList, nameFreeList },
	};
}
