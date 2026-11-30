import { useState } from 'react';
import { Check, ChevronRight, Copy, Ellipsis, LoaderCircle } from 'lucide-react';
import { timeTextDisplay } from '@wwf971/react-doc';
import { menuPointOf } from '../../../console/comp-mdx/kit/RemoteDialog.jsx';
import { CellTwoLine, StatusBadge } from '../../../console/comp-mdx/kit/RemoteTable.jsx';
import { BUILD_STATE_BY_ID, buildWhoText, urlShortText } from './deploy-format.js';

// The small pieces several places and dialogs of the console draw: the ⋯ of a thing, an address
// that opens in a new tab with the button copying it, the state of a build, a state in the tone
// its contract gives it, a history of changes, and what a lane is drawn of (the node of a thing,
// the line from one column to the next): the lanes of the deployments and of the products.

// the ⋯ of a thing, at the end of its head or its row: its menu opens under it
export function RowMenuButton({ title, onOpen }) {
	return (
		<button type="button" className="doc-console-row-menu" title={title} aria-label={title} onClick={(event) => { event.stopPropagation(); onOpen(menuPointOf(event.currentTarget)); }}>
			<Ellipsis size={15} aria-hidden="true" />
		</button>
	);
}

// the button copying a value that is pasted elsewhere (an address): a check for a moment once it is copied
export function CopyButton({ text, label = 'Copy the address' }) {
	const [isCopied, isCopiedSet] = useState(false);
	const copy = async (event) => {
		event.stopPropagation();
		try {
			await navigator.clipboard.writeText(text);
			isCopiedSet(true);
			setTimeout(() => isCopiedSet(false), 1200);
		} catch {
			// a page without the clipboard: the address is there to select
		}
	};
	return (
		<button type="button" className="doc-console-row-menu remote-deploy-copy" title={isCopied ? 'Copied' : label} aria-label={label} onClick={copy}>
			{isCopied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
		</button>
	);
}

// an address: a link that opens in a new tab, and the button that copies it. isShort: without its
// scheme, where the place is tight (the whole address is copied and opened all the same)
export function AddressLink({ url, isShort = false }) {
	if (!url) return null;
	return (
		<span className="remote-deploy-address">
			<a className="doc-console-link remote-deploy-address-link" href={url} target="_blank" rel="noreferrer" title={`${url}: open it in a new tab`} onClick={(event) => event.stopPropagation()}>
				{isShort ? urlShortText(url) : url}
			</a>
			<CopyButton text={url} />
		</span>
	);
}

// the state of a build in one word; while it is not ended, who has it is said on hover
export function BuildState({ build }) {
	if (!build) return <StatusBadge status="none" label="not built yet" tone="plain" />;
	return <StatusBadge status={build.status} tone={BUILD_STATE_BY_ID[build.status]?.tone ?? 'plain'} title={build.message || buildWhoText(build)} />;
}

// a state of the contract in the tone the console gives it: toneById is one of the maps of deploy-format.js
export function ToneBadge({ status, toneById, label, title }) {
	return <StatusBadge status={status} label={label} tone={toneById[status] ?? 'plain'} title={title} />;
}

// a history of changes, the latest first: what it became (itemRender), when (with its zone) and
// who. who is the account; the running page that asked, when the request named one, is said on
// hover. other: who took a step nobody of the account took
export function HistoryList({ store, historyList, itemRender, other }) {
	const list = [...(historyList ?? [])].reverse();
	return (
		<div className="doc-console-list remote-deploy-history">
			{list.length === 0 ? <div className="doc-console-list-empty">Nothing was kept of it.</div> : null}
			{list.map((one, index) => (
				<div key={`${one.time}-${index}`} className="doc-console-list-row" title={one.actor?.clientInstanceId ? `asked by the running page ${one.actor.clientInstanceId}` : undefined}>
					<span className="doc-console-list-index">{list.length - index}</span>
					<CellTwoLine
						main={<span className="remote-deploy-inline">{itemRender(one)}{index === 0 ? <span className="doc-console-cell-sub">what it is now</span> : null}</span>}
						sub={`${timeTextDisplay(one.time, { part: 'second' })} · ${store.whoGet(one.actor, other)}`}
					/>
				</div>
			))}
		</div>
	);
}

// a thing of a lane: an icon, its name, one more thing about it below. tone: the tone of its
// state (ok, busy, error); isEmpty: nothing is there yet, the node says what would be
export function LaneNode({ Icon, name, sub, title, tone, isBusy = false, isEmpty = false, onClick }) {
	return (
		<button type="button" className={`remote-deploy-node${isEmpty ? ' is-empty' : ''}`} data-tone={tone} title={title} onClick={onClick}>
			<span className="remote-deploy-node-icon">{isBusy ? <LoaderCircle size={15} aria-hidden="true" className="doc-spin" /> : <Icon size={15} aria-hidden="true" />}</span>
			<span className="remote-deploy-node-name">{name}</span>
			<span className="remote-deploy-node-sub">{sub}</span>
		</button>
	);
}

// the line from one column of a lane to the next: straight, its word above it
export function LaneLink({ word }) {
	return (
		<span className="remote-deploy-lane-link">
			<span className="remote-deploy-lane-line" aria-hidden="true" />
			<span className="remote-deploy-lane-word">{word}</span>
			<ChevronRight size={14} aria-hidden="true" />
		</span>
	);
}
