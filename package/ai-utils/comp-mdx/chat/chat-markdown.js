import { markdownParse } from '../../../../main/frontend/src/lib/markdown-render.js';
import { remarkContentSanitize, remarkNodeTypeRestrict } from '../../../../main/frontend/src/lib/remark-content-restrict.js';
import { aiWord as w } from '../word/ai-word.js';

// The Markdown of an answer, read for drawing (no React here). It is parsed by
// the parser of the page and drawn by its fragment renderer
// (lib/markdown-render.js: markdownFragmentRender), as elements, never as a
// text of html. What a model writes is not what an author of the page writes,
// so it is read narrower than a document:
//
//   kept       paragraphs, headings, lists, quotes, rules, tables, line breaks, emphasis, strong,
//              struck words, code in a line, code blocks, links
//   as words   a formula ($…$: a model writing "$5 and $10" means dollars), raw html
//   a link     a picture: its address is never asked for by the page of the reader, since asking
//              tells whoever serves it that the answer was read, and what its address carries
//   dropped    anything else (a definition, a footnote)
//
// and nothing of it is a link of the page: a file name in code, [[a name]] and a relative address
// stay what they are written as.
//
//   chatMarkdownNodeListGet(text)     the nodes of a text (mdast), for markdownFragmentRender
//   CHAT_MARKDOWN_TRANSFORM_LIST      its transforms
//   chatLinkHrefGet(href)             the address a link of an answer may open, '' for one it may not

export const CHAT_MARKDOWN_NODE_TYPE_LIST = [
	'paragraph', 'text', 'heading', 'list', 'listItem', 'blockquote', 'thematicBreak', 'break',
	'emphasis', 'strong', 'delete', 'inlineCode', 'code', 'link', 'table', 'tableRow', 'tableCell',
];

function childrenMap(parent, nodeMap) {
	if (!Array.isArray(parent?.children)) return;
	parent.children = parent.children.map((node) => {
		const mapped = nodeMap(node) ?? node;
		childrenMap(mapped, nodeMap);
		return mapped;
	});
}

// a formula back to the words it was written as, a picture to a link naming it
export function remarkChatPlain() {
	return (tree) => {
		childrenMap(tree, (node) => {
			if (node.type === 'inlineMath') return { type: 'text', value: `$${node.value ?? ''}$` };
			if (node.type === 'math') return { type: 'paragraph', children: [{ type: 'text', value: `$$\n${node.value ?? ''}\n$$` }] };
			if (node.type === 'image') return { type: 'link', url: node.url ?? '', title: node.title ?? null, children: [{ type: 'text', value: node.alt || node.url || w('picture') }] };
			return undefined;
		});
	};
}

export const CHAT_MARKDOWN_TRANSFORM_LIST = [
	remarkChatPlain,
	[remarkNodeTypeRestrict, { nodeTypeAllowedList: CHAT_MARKDOWN_NODE_TYPE_LIST }],
	remarkContentSanitize,
];

export function chatMarkdownNodeListGet(text) {
	return markdownParse(String(text ?? '')).children;
}

// a link of an answer opens an address of the web or of mail, and nothing else: no script, no
// data, no address of the page itself
export function chatLinkHrefGet(hrefInput) {
	const href = String(hrefInput ?? '').trim();
	return /^(https?:\/\/|mailto:)/i.test(href) ? href : '';
}
