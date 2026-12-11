import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { markdownFragmentRender } from '../../../../main/frontend/src/lib/markdown-render.js';
import { CHAT_MARKDOWN_TRANSFORM_LIST, chatLinkHrefGet, chatMarkdownNodeListGet } from './chat-markdown.js';

// an answer as the list draws it, without the components of the list (a link as the element it is)
const draw = (text) => renderToStaticMarkup(markdownFragmentRender({ nodeList: chatMarkdownNodeListGet(text), transformList: CHAT_MARKDOWN_TRANSFORM_LIST }));

test('the light Markdown of an answer is drawn as elements', () => {
	const html = draw('A **bold** and *slanted* word with `code`.\n\n- one\n- two\n\n1. first\n\n```js\nconst a = 1;\n```\n\n[site](https://example.com)');
	assert.match(html, /<p>A <strong>bold<\/strong> and <em>slanted<\/em> word with <code class="doc-code-inline">code<\/code>\.<\/p>/);
	assert.match(html, /<ul>\s*<li>one<\/li>\s*<li>two<\/li>\s*<\/ul>/);
	assert.match(html, /<ol>\s*<li>first<\/li>\s*<\/ol>/);
	assert.match(html, /<pre><code class="language-js">const a = 1;\n<\/code><\/pre>/);
	assert.match(html, /<a href="https:\/\/example\.com">site<\/a>/);
});

test('a fence still being written is a code block to its end', () => {
	assert.match(draw('so far:\n\n```py\nprint(1'), /<pre><code class="language-py">print\(1\n?<\/code><\/pre>/);
});

test('raw html is words, never elements', () => {
	const html = draw('before <script>alert(1)</script> after\n\n<img src="https://example.com/x.png" onerror="alert(1)">');
	assert.doesNotMatch(html, /<script|<img/);
	assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
	assert.match(html, /&lt;img src=/);
});

test('a formula stays the words it was written as', () => {
	assert.match(draw('it costs $5 and $10 more'), /<p>it costs \$5 and \$10 more<\/p>/);
	assert.doesNotMatch(draw('$$\nx^2\n$$'), /katex/);
	assert.match(draw('$$\nx^2\n$$'), /\$\$\nx\^2\n\$\$/);
});

test('a picture is a link naming it: its address is not asked for', () => {
	const html = draw('![a chart](https://example.com/chart.png?q=secret)');
	assert.doesNotMatch(html, /<img/);
	assert.match(html, /<a href="https:\/\/example\.com\/chart\.png\?q=secret">a chart<\/a>/);
});

test('nothing of an answer is a link of the page', () => {
	const html = draw('see `guide.md` and [[notes]] and [here](./local.md)');
	assert.doesNotMatch(html, /DocLink/);
	assert.match(html, /<code class="doc-code-inline">guide\.md<\/code>/);
	assert.match(html, /\[\[notes\]\]/);
});

test('a link opens an address of the web or of mail only', () => {
	assert.equal(chatLinkHrefGet('https://example.com/a?b=1'), 'https://example.com/a?b=1');
	assert.equal(chatLinkHrefGet('HTTP://example.com'), 'HTTP://example.com');
	assert.equal(chatLinkHrefGet('mailto:someone@example.com'), 'mailto:someone@example.com');
	assert.equal(chatLinkHrefGet('javascript:alert(1)'), '');
	assert.equal(chatLinkHrefGet(' JavaScript:alert(1)'), '');
	assert.equal(chatLinkHrefGet('data:text/html,<b>x</b>'), '');
	assert.equal(chatLinkHrefGet('./local.md'), '');
	assert.equal(chatLinkHrefGet('//example.com'), '');
	assert.equal(chatLinkHrefGet(undefined), '');
});
