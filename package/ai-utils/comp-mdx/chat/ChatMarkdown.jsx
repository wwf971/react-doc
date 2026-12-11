import { memo, useMemo } from 'react';
import { markdownFragmentRender } from '../../../../main/frontend/src/lib/markdown-render.js';
import { CHAT_MARKDOWN_TRANSFORM_LIST, chatLinkHrefGet, chatMarkdownNodeListGet } from './chat-markdown.js';
import './Chat.css';

// The words of an answer, drawn: its Markdown read narrowly (chat-markdown.js) and drawn as
// elements by the fragment renderer of the page. The same for an answer still being written and
// one that is whole, so nothing changes its look when the last word arrives.
//
// a link opens in another tab, and only an address of the web or of mail: any other is its words.
// a table wider than its place scrolls sideways in a box of its own.

function ChatMarkdownLink({ href, title, children }) {
	const hrefSafe = chatLinkHrefGet(href);
	if (!hrefSafe) return <span title={typeof href === 'string' ? href : undefined}>{children}</span>;
	return <a href={hrefSafe} title={title} target="_blank" rel="noreferrer noopener">{children}</a>;
}

function ChatMarkdownTable({ children }) {
	return <div className="ai-chat-markdown-table"><table>{children}</table></div>;
}

const COMPONENTS = { a: ChatMarkdownLink, table: ChatMarkdownTable };

export const ChatMarkdown = memo(function ChatMarkdown({ text }) {
	const content = useMemo(() => {
		try {
			return markdownFragmentRender({ nodeList: chatMarkdownNodeListGet(text), transformList: CHAT_MARKDOWN_TRANSFORM_LIST, components: COMPONENTS });
		} catch {
			// a text that does not read is shown as the words it is
			return undefined;
		}
	}, [text]);
	return <div className="ai-chat-markdown">{content === undefined ? <p>{text}</p> : content}</div>;
});
