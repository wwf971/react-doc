import { LOOP_GUARD_NAME, LOOP_MS } from './draw-transpile.js';

// The document of the frame a drawing runs in (../../doc/README.md#the-frame-a-drawing-runs-in).
// Pure: a text built from the program, the look of the page and the runtime, nothing run here.
//
//   sandboxDocumentBuild({ program, theme, runtimeText, key }) -> the html of the frame (its srcdoc)
//     program       { main: { js, label }, registry: [{ name, js }], props? }: what draw-program.js
//                   built. main is drawn; each registered component it uses is in scope by its name
//     theme         { varList: [[name, value]], scheme: light | dark }: the look of the page (sandbox-theme.js)
//     runtimeText   the scripts of the runtime, in their order (preact, its hooks, its compat:
//                   React by its names)
//     key           what tells this frame's messages from another's, with their source
//   SANDBOX_FRAME_ATTR   the attributes of the iframe: sandbox, referrerpolicy
//   SANDBOX_CSP          what the document may reach: nothing outside itself
//
// WHAT THE FRAME IS. An iframe of the attribute sandbox="allow-scripts" and nothing else: no
// allow-same-origin, so its origin is opaque, none of the page's (its storage, its cookies, its
// session, its document are out of reach); no forms, no popups, no dialogs, no navigation of the
// page. Its document says, by a content security policy of its own, that nothing outside it is
// asked for: no fetch, no XHR, no socket, no picture or font of an address (data: and blob:
// pictures are its own). What reaches out and no address rule stops (a peer connection, a frame
// within it) is taken away before the drawing runs.
//
// WHAT NO RULE OF A BROWSER STOPS: a frame going to another address itself (location set, a refresh
// written into it). Its origin being none, it carries nothing of the page or of the person but what
// the drawing itself holds. The transform refuses the plain ways of it (draw-transpile.js), and the
// page, seeing the frame load a second document, takes the frame away and says so (SandboxFrame).
//
// What the frame says to the page, by postMessage alone, each { key, type, … }:
//   { type: 'rendered', width, height, widthPlace }   drawn the first time: its size
//   { type: 'size', width, height, widthPlace }       its size changed
//   { type: 'error', message, isLater? }             it did not run, or threw (isLater: after it
//                                                     was drawn: a press, a timer)
// and what it takes from the page: { key, type: 'theme', theme }, the look of the page anew.

export const SANDBOX_MESSAGE_KEY = 'react-doc.ai-utils.draw';

export const SANDBOX_CSP = [
	"default-src 'none'",
	// the runtime and the drawing are scripts of the document; the drawing is made a function of
	"script-src 'unsafe-inline' 'unsafe-eval'",
	"style-src 'unsafe-inline'",
	'img-src data: blob:',
	'media-src data: blob:',
	'font-src data:',
	"connect-src 'none'",
	"frame-src 'none'",
	"child-src 'none'",
	"worker-src 'none'",
	"object-src 'none'",
	"base-uri 'none'",
	"form-action 'none'",
	"manifest-src 'none'",
].join('; ');

export const SANDBOX_FRAME_ATTR = {
	// scripts, and nothing else: an opaque origin
	sandbox: 'allow-scripts',
	referrerPolicy: 'no-referrer',
};

// what may stand in a value of the look written into the document: no character that ends a rule
function cssValueClean(value) {
	return String(value ?? '').replace(/[<>{};\\]/g, '').slice(0, 300);
}

// a text inside <script>: no "</" that could end it
function scriptTextSafe(text) {
	return String(text ?? '').replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
}

export function themeCssBuild(theme = {}) {
	const lineList = (theme.varList ?? []).filter(([name]) => /^--[a-z][a-z0-9-]*$/.test(String(name))).map(([name, value]) => `${name}: ${cssValueClean(value)};`);
	const scheme = theme.scheme === 'dark' ? 'dark' : 'light';
	return `:root { ${lineList.join(' ')} color-scheme: ${scheme}; }`;
}

// The script that runs the drawing in the frame. Written as a function of this module so that it
// reads as code; it is put into the document as its text (Function.prototype.toString), so it
// reads nothing outside itself and uses nothing a browser of today lacks.
/* eslint-disable */
function sandboxBoot(KEY, LOOP_MS_GIVEN, GUARD_NAME) {
	var hasFailed = false;
	var post = function (message) {
		message.key = KEY;
		try { window.parent.postMessage(message, '*'); } catch (error) { /* the page is gone */ }
	};
	var errorTextGet = function (error, where) {
		var text;
		if (error && typeof error === 'object' && 'message' in error) text = (error.name && error.name !== 'Error' ? error.name + ': ' : '') + String(error.message);
		else text = String(error);
		var place = where || (error && typeof error === 'object' ? error.drawWhere : '');
		return (place ? text + ' (in ' + place + ')' : text).slice(0, 2000);
	};
	var fail = function (error, where, isLater) {
		hasFailed = hasFailed || !isLater;
		post({ type: 'error', message: errorTextGet(error, where), isLater: Boolean(isLater) });
	};
	// what reaches out of the frame and no address rule stops, taken away before the drawing runs
	['RTCPeerConnection', 'webkitRTCPeerConnection', 'RTCDataChannel', 'RTCIceTransport', 'WebTransport', 'Worker', 'SharedWorker', 'BroadcastChannel', 'EventSource', 'WebSocket'].forEach(function (name) {
		try { Object.defineProperty(window, name, { value: undefined, configurable: false, writable: false }); } catch (error) { /* not there */ }
	});
	// no frame inside the frame: it would bring all of that back
	var frameTagIs = function (tagName) { return /^(iframe|frame|object|embed|portal|fencedframe)$/i.test(String(tagName).replace(/^.*:/, '')); };
	var createElementGiven = Document.prototype.createElement;
	var createElementNsGiven = Document.prototype.createElementNS;
	Document.prototype.createElement = function (tagName) {
		if (frameTagIs(tagName)) throw new Error('no frame can be made inside a drawing');
		return createElementGiven.apply(this, arguments);
	};
	Document.prototype.createElementNS = function (namespace, tagName) {
		if (frameTagIs(tagName)) throw new Error('no frame can be made inside a drawing');
		return createElementNsGiven.apply(this, arguments);
	};
	['contentWindow', 'contentDocument'].forEach(function (name) {
		[window.HTMLIFrameElement, window.HTMLFrameElement, window.HTMLObjectElement].forEach(function (type) {
			try { if (type) Object.defineProperty(type.prototype, name, { get: function () { return null; }, configurable: false }); } catch (error) { /* not there */ }
		});
	});
	new MutationObserver(function (recordList) {
		recordList.forEach(function (record) {
			record.addedNodes.forEach(function (node) {
				if (node.nodeType !== 1) return;
				var list = /^(IFRAME|FRAME|OBJECT|EMBED)$/.test(node.nodeName) ? [node] : Array.prototype.slice.call(node.querySelectorAll('iframe,frame,object,embed'));
				list.forEach(function (one) { one.remove(); });
			});
		});
	}).observe(document.documentElement, { childList: true, subtree: true });
	// a link goes nowhere: the frame stays the drawing. heard first of all (the window, as it is
	// captured, before any code of the drawing listens), so nothing stops it being heard
	window.addEventListener('click', function (event) {
		var target = event.target && event.target.closest ? event.target.closest('a[href],area[href]') : null;
		if (target) event.preventDefault();
	}, true);
	window.addEventListener('submit', function (event) { event.preventDefault(); }, true);

	var themeApply = function (theme) {
		if (!theme || typeof theme !== 'object') return;
		var style = document.documentElement.style;
		(theme.varList || []).forEach(function (pair) {
			if (Array.isArray(pair) && /^--[a-z][a-z0-9-]*$/.test(String(pair[0]))) style.setProperty(String(pair[0]), String(pair[1]).replace(/[<>{};\\]/g, ''));
		});
		style.setProperty('color-scheme', theme.scheme === 'dark' ? 'dark' : 'light');
	};
	window.addEventListener('message', function (event) {
		if (event.source !== window.parent) return;
		var data = event.data;
		if (!data || data.key !== KEY) return;
		if (data.type === 'theme') themeApply(data.theme);
	});
	window.addEventListener('error', function (event) { fail(event.error || event.message, '', true); });
	window.addEventListener('unhandledrejection', function (event) { fail(event.reason, '', true); });

	var program;
	try {
		program = JSON.parse(document.getElementById('draw-program').textContent);
	} catch (error) {
		fail(error, 'the program of the frame');
		return;
	}
	var React = window.preactCompat;
	if (!React) {
		fail('the runtime of the frame did not load');
		return;
	}
	var scope = {
		React: React, h: React.createElement, createElement: React.createElement, Fragment: React.Fragment, Children: React.Children,
		cloneElement: React.cloneElement, createContext: React.createContext, memo: React.memo, forwardRef: React.forwardRef,
		useState: React.useState, useEffect: React.useEffect, useLayoutEffect: React.useLayoutEffect, useMemo: React.useMemo,
		useCallback: React.useCallback, useRef: React.useRef, useReducer: React.useReducer, useContext: React.useContext,
		useId: React.useId, useImperativeHandle: React.useImperativeHandle,
	};
	scope[GUARD_NAME] = function (started) {
		if (Date.now() - started > LOOP_MS_GIVEN) throw new Error('a loop ran longer than ' + (LOOP_MS_GIVEN / 1000) + ' s and was stopped');
	};
	// a registered component is in scope by its name; each use asks for what it is when it draws, so
	// the order they were registered in does not matter. an error it throws says its name
	var registryByName = {};
	var proxyMake = function (name) {
		var Proxy = function (props) {
			var real = registryByName[name];
			if (!real) throw new Error('the registered component ' + name + ' is not there');
			var isClass = typeof real === 'function' && real.prototype && (real.prototype.render || real.prototype.isReactComponent);
			if (typeof real !== 'function' || isClass) return React.createElement(real, props);
			try {
				return real(props);
			} catch (error) {
				if (error && typeof error === 'object' && !error.drawWhere) {
					try { error.drawWhere = name; } catch (ignore) { /* frozen */ }
				}
				throw error;
			}
		};
		Proxy.displayName = name;
		return Proxy;
	};
	(program.registry || []).forEach(function (entry) {
		if (/^[A-Z][A-Za-z0-9_]*$/.test(String(entry.name))) scope[entry.name] = proxyMake(entry.name);
	});
	var nameList = Object.keys(scope).filter(function (name) { return /^[A-Za-z_$][\w$]*$/.test(name); });
	// the code is the body of a function within one that gives it its scope: what it declares
	// shadows a name of the scope (const { useState } = React) instead of clashing with it
	var evaluate = function (js, label) {
		var made;
		try {
			var body = 'const { ' + nameList.join(', ') + ' } = __drawScope;\nreturn (function () {\n' + js + '\n})();';
			made = new Function('__drawScope', body)(scope);
		} catch (error) {
			if (error && typeof error === 'object' && !error.drawWhere) {
				try { error.drawWhere = label; } catch (ignore) { /* frozen */ }
			}
			throw error;
		}
		if (made === undefined || made === null) throw new Error('the code of ' + label + ' gives no component');
		return made;
	};
	var Main;
	try {
		(program.registry || []).forEach(function (entry) { registryByName[entry.name] = evaluate(entry.js, entry.name); });
		Main = evaluate(program.main.js, program.main.label || 'the drawing');
	} catch (error) {
		fail(error);
		return;
	}
	var Boundary = function (props) {
		React.Component.call(this, props);
		this.state = { error: null };
	};
	Boundary.prototype = Object.create(React.Component.prototype);
	Boundary.prototype.constructor = Boundary;
	Boundary.getDerivedStateFromError = function (error) { return { error: error }; };
	Boundary.prototype.componentDidCatch = function (error) { fail(error, '', !isFirst); };
	Boundary.prototype.render = function () { return this.state.error ? null : this.props.children; };

	var root = document.getElementById('draw-root');
	var sizeSend = function (type) {
		var rect = root.getBoundingClientRect();
		post({
			type: type,
			height: Math.ceil(Math.max(rect.height, root.scrollHeight)),
			width: Math.ceil(Math.max(rect.width, root.scrollWidth)),
			widthPlace: document.documentElement.clientWidth,
		});
	};
	var isFirst = true;
	try {
		React.render(React.createElement(Boundary, null, React.createElement(Main, program.props || null)), root);
	} catch (error) {
		fail(error);
		return;
	}
	isFirst = false;
	if (hasFailed) return;
	// measured at once: a frame out of sight may be given no frames to paint
	sizeSend('rendered');
	if (typeof ResizeObserver === 'function') new ResizeObserver(function () { if (!isFirst) sizeSend('size'); }).observe(root);
	window.addEventListener('load', function () { sizeSend('size'); });
}
/* eslint-enable */

export const SANDBOX_BOOT_TEXT = sandboxBoot.toString();

export function sandboxDocumentBuild({ program, theme, runtimeText = '', key = '' }) {
	// the program as json no html reads into: every "<" is written as its escape
	const programText = JSON.stringify(program ?? {}).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
	const runtimeList = (Array.isArray(runtimeText) ? runtimeText : [runtimeText]).filter(Boolean);
	return [
		'<!DOCTYPE html>',
		'<html lang="en"><head><meta charset="utf-8">',
		`<meta http-equiv="Content-Security-Policy" content="${SANDBOX_CSP}">`,
		'<meta name="referrer" content="no-referrer">',
		`<style>${themeCssBuild(theme)}`,
		'html, body { margin: 0; padding: 0; background: transparent; }',
		'body { font-family: var(--font, system-ui, sans-serif); font-size: var(--font-size, 14px); line-height: 1.5; color: var(--text, #1f2328); -webkit-font-smoothing: antialiased; }',
		'#draw-root { display: flow-root; }',
		'*, *::before, *::after { box-sizing: border-box; }',
		'</style></head><body><div id="draw-root"></div>',
		`<script type="application/json" id="draw-program">${programText}</script>`,
		...runtimeList.map((text) => `<script>${scriptTextSafe(text)}</script>`),
		`<script>(${scriptTextSafe(SANDBOX_BOOT_TEXT)})(${JSON.stringify(String(key))}, ${LOOP_MS}, ${JSON.stringify(LOOP_GUARD_NAME)});</script>`,
		'</body></html>',
	].join('\n');
}
