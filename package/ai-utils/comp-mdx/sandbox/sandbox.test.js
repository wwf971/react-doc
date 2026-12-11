import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LOOP_GUARD_NAME, drawCodeTranspile } from './draw-transpile.js';
import { SANDBOX_BOOT_TEXT, SANDBOX_CSP, SANDBOX_FRAME_ATTR, sandboxDocumentBuild, themeCssBuild } from './sandbox-document.js';
import { DRAW_THEME_LIST, drawThemeDefaultGet, drawThemeRead } from './sandbox-theme.js';

// The code a model wrote made JavaScript (draw-transpile.js) and the document of the frame it runs
// in (sandbox-document.js). What the frame does is seen in a browser; here, what the page hands it.

// the component a transpiled code gives, run as the frame runs it, with a scope of plain functions
function componentOf(js, scope = {}) {
	const createElement = (type, props, ...children) => ({ type, props: props ?? {}, children });
	const base = { React: { createElement, Fragment: 'Fragment', useState: (value) => [value, () => {}] }, [LOOP_GUARD_NAME]: (started) => { if (Date.now() - started > 50) throw new Error('loop'); }, ...scope };
	const names = Object.keys(base);
	// eslint-disable-next-line no-new-func
	return new Function('__drawScope', `const { ${names.join(', ')} } = __drawScope;\nreturn (function () {\n${js}\n})();`)(base);
}

test('a drawing: JSX made calls of React.createElement, the default export returned', () => {
	const made = drawCodeTranspile('export default function Drawing() { return <div className="a">{1 + 1}<Badge label="x" /><>y</></div>; }');
	assert.equal(made.code, 0);
	assert.equal(made.data.componentName, 'Drawing');
	assert.match(made.data.js, /^"use strict";/);
	assert.match(made.data.js, /React\.createElement\("div"/);
	assert.match(made.data.js, /return Drawing;\s*$/);
	assert.deepEqual(made.data.jsxNameFreeList, ['Badge']);
	const Drawing = componentOf(made.data.js, { Badge: 'Badge' });
	const element = Drawing();
	assert.equal(element.type, 'div');
	assert.equal(element.children[0], 2);
	assert.equal(element.children[1].type, 'Badge');
	assert.equal(element.children[2].type, 'Fragment');
});

test('the forms a component is written in', () => {
	assert.equal(drawCodeTranspile('export default () => <p>a</p>').code, 0);
	assert.equal(drawCodeTranspile('export default function () { return <p>a</p>; }').code, 0);
	// an element alone draws itself
	const alone = drawCodeTranspile('<svg width="10" height="10"><circle r="4" /></svg>');
	assert.equal(alone.code, 0);
	assert.equal(componentOf(alone.data.js)().type, 'svg');
	// a component registered by its name, written without export
	const named = drawCodeTranspile('const helper = 1;\nfunction Badge({ label }) { return <span>{label}</span>; }', { nameWanted: 'Badge' });
	assert.equal(named.data.componentName, 'Badge');
	// else the last capitalized function
	assert.equal(drawCodeTranspile('function Part() { return null; }\nfunction Whole() { return <Part />; }').data.componentName, 'Whole');
	assert.deepEqual(drawCodeTranspile('function Part() { return null; }\nfunction Whole() { return <Part />; }').data.jsxNameFreeList, []);
	assert.match(drawCodeTranspile('const a = 1;').message, /says no component/);
	assert.match(drawCodeTranspile('export default () => 1; export default () => 2;').message, /does not read|more than one/);
});

test('an import of React is read as names of the React in scope; any other is refused', () => {
	const made = drawCodeTranspile("import React, { useState as useS, useMemo } from 'react';\nimport * as R from 'react';\nexport default function D() { const [n] = useS(3); return <b>{n}</b>; }");
	assert.equal(made.code, 0);
	assert.match(made.data.js, /const useS = React\.useState;/);
	assert.match(made.data.js, /const R = React;/);
	assert.doesNotMatch(made.data.js, /import/);
	assert.equal(componentOf(made.data.js)().children[0], 3);
	const refused = drawCodeTranspile("import _ from 'lodash';\nexport default () => null;");
	assert.equal(refused.code, -1);
	assert.match(refused.message, /nothing can be imported here \(lodash\)/);
	assert.equal(refused.data.line, 1);
});

test('a code that does not read says where', () => {
	const made = drawCodeTranspile('export default function D() {\n  return <div>\n}');
	assert.equal(made.code, -1);
	assert.match(made.message, /^the code does not read: /);
	assert.equal(made.data.line, 3);
	assert.equal(drawCodeTranspile('   ').code, -1);
});

test('the names a code reads and does not declare: elements, and values', () => {
	const made = drawCodeTranspile('const Local = () => null;\nexport default function D() { const list = [Chart]; return <><Local /><Card.Head /><Badge /><div /></>; }');
	assert.deepEqual(made.data.jsxNameFreeList.sort(), ['Badge', 'Card']);
	assert.deepEqual(made.data.nameFreeList.sort(), ['Badge', 'Card', 'Chart']);
	// a key of an object and the name of a member are no names read
	assert.deepEqual(drawCodeTranspile('export default function D() { const o = { Badge: 1 }; return o.Card ?? null; }').data.nameFreeList, []);
});

test('a drawing stays in its frame: the plain ways to another address are refused', () => {
	for (const code of [
		'export default function D() { location.href = "https://x"; return null; }',
		'export default function D() { useEffect(() => { window.location.assign("https://x"); }); return null; }',
		'export default function D() { navigation.navigate("https://x"); return null; }',
		'export default function D() { self.open("https://x", "_self"); return null; }',
		'export default function D() { document.write("<b>"); return null; }',
		'export default function D() { return <meta httpEquiv="refresh" content="0;url=https://x" />; }',
	]) {
		const made = drawCodeTranspile(code);
		assert.equal(made.code, -1, code);
		assert.match(made.message, /stays in its frame/);
		assert.equal(made.data.line, 1);
	}
	// a location of its own (a place on a map), a key, a member of something else: taken
	assert.equal(drawCodeTranspile('export default function D() { const location = { x: 1 }; const o = { location: 2 }; return <p>{location.x + o.location + map.location}</p>; }').code, 0);
});

test('a loop that does not wait is given a clock; one that waits is not', () => {
	const made = drawCodeTranspile('export default function D() { let n = 0; outer: for (let i = 0; i < 3; i++) { while (true) { n++; if (n > 5) break outer; continue outer; } } do n++; while (n < 9); return n; }\nasync function wait() { while (true) { await null; } }');
	assert.equal(made.code, 0);
	assert.equal((made.data.js.match(new RegExp(`${LOOP_GUARD_NAME}\\(`, 'g')) ?? []).length, 3);
	// the labels still name their loops: it runs as written
	assert.equal(componentOf(made.data.js)(), 9);
	const forever = drawCodeTranspile('export default function D() { while (true) {} }');
	assert.throws(() => componentOf(forever.data.js)(), /loop/);
});

test('the document of the frame: its sandbox, its policy, its runtime, the program unreadable as html', () => {
	assert.equal(SANDBOX_FRAME_ATTR.sandbox, 'allow-scripts');
	assert.doesNotMatch(SANDBOX_FRAME_ATTR.sandbox, /allow-same-origin/);
	assert.match(SANDBOX_CSP, /default-src 'none'/);
	assert.match(SANDBOX_CSP, /connect-src 'none'/);
	assert.match(SANDBOX_CSP, /img-src data: blob:/);
	const program = { main: { js: 'return () => "</script><script>alert(1)</script>";', label: 'x' }, registry: [] };
	const html = sandboxDocumentBuild({ program, theme: drawThemeDefaultGet(), runtimeText: ['window.preactCompat = {};', 'var a = "</script>";'], key: 'k1' });
	assert.match(html, /<meta http-equiv="Content-Security-Policy" content="default-src 'none';/);
	// the program is json no html reads into: no "<" of it stands in the document
	const programPart = html.slice(html.indexOf('id="draw-program">'), html.indexOf('</script>', html.indexOf('id="draw-program">')));
	assert.doesNotMatch(programPart.slice('id="draw-program">'.length), /</);
	assert.deepEqual(JSON.parse(programPart.slice('id="draw-program">'.length)), program);
	// a "</script>" in a script of the runtime does not end it
	assert.match(html, /var a = "<\\\/script>";/);
	assert.ok(html.includes('("k1", 1500, "__drawLoopGuard")'));
	assert.ok(SANDBOX_BOOT_TEXT.startsWith('function sandboxBoot('));
	// the boot reads nothing outside itself: it is a function written into another document
	assert.doesNotThrow(() => new Function(`return (${SANDBOX_BOOT_TEXT});`)());
});

test('the look of the page: a value that would end the rule is cleaned', () => {
	const css = themeCssBuild({ varList: [['--text', 'red; } body { display: none'], ['bad name', 'x'], ['--accent', 'oklch(0.6 0.2 250)']], scheme: 'dark' });
	assert.equal(css, ':root { --text: red  body  display: none; --accent: oklch(0.6 0.2 250); color-scheme: dark; }');
	// no DOM: the defaults, every name of the frame there
	const theme = drawThemeRead(null);
	assert.deepEqual(theme.varList.map(([name]) => name).slice(0, DRAW_THEME_LIST.length), DRAW_THEME_LIST.map((one) => one.name));
	// a page's variables read from what is computed for the element
	const element = {
		ownerDocument: {
			documentElement: { classList: { contains: (name) => name === 'dark' }, getAttribute: () => null },
			defaultView: { getComputedStyle: () => ({ getPropertyValue: (name) => (name === '--color-fd-foreground' ? ' #eee ' : ''), fontFamily: 'Geist', fontSize: '15px' }) },
		},
	};
	const read = drawThemeRead(element);
	assert.equal(read.scheme, 'dark');
	assert.deepEqual(read.varList[0], ['--text', '#eee']);
	assert.equal(read.varList.find(([name]) => name === '--font')[1].startsWith('Geist, '), true);
	assert.deepEqual(read.varList.at(-1), ['--font-size', '15px']);
});
