import { Component, Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { timeTextDisplay } from '../../../../main/frontend/src/lib/time-text.js';
import { DocMenu, docMenuEntryBuild } from '../../../../main/comp-doc/edit/DocMenu.jsx';
import { ArrowDown, ChevronDown, ChevronRight, CircleAlert, Ellipsis, GitBranch, ImageIcon, Link2, LoaderCircle, Pencil, SquareFunction, TriangleAlert } from '../../../../main/frontend/UICommon.js';
import { contentTextGet } from '../agent/agent-message.js';
import { STATUS_ERROR, STATUS_LOADING, entryShownListBuild } from '../agent/AgentSession.js';
import {
	TOOL_STATE_CONFIRMING, TOOL_STATE_DECLINED, TOOL_STATE_DONE, TOOL_STATE_FAILED, TOOL_STATE_NONE, TOOL_STATE_RUNNING, TOOL_STATE_WAITING, answerFileViewBuild, answerModelViewBuild,
	codeTextPretty, pauseTextGet, pendingViewBuild, personViewBuild, toolErrorTextGet, toolStateGet, usageTextGet,
} from './chat-message.js';
import { ATTACH_KIND_IMAGE } from './chat-asset.js';
import { ASSET_VIEW_LIST_ALL, assetLocalUrlGet, chatAssetViewStore } from './chat-asset-local.js';
import { ChatAssetGrid, ChatPopover, ChatAssetView, ChatAssetViewSwitch } from './ChatAsset.jsx';
import { ChatAssetChip, ChatReferenceChip } from './ChatChip.jsx';
import { ChatMarkdown } from './ChatMarkdown.jsx';
import { aiWord as w } from '../word/ai-word.js';
import './Chat.css';

// The message list: the log of a session and what is happening now (../../doc/README.md#the-message-list).
//
//   a message of the person   what they typed, as they typed it (never the message the model reads,
//                             which holds more in front of it): its words, and a LABEL where a token
//                             stood (an asset in the text, a thing referred to); under them EVERY
//                             ASSET of the message, as the person chose (small squares, large, a
//                             list: chat-asset-local.js), each one size before and after its picture
//                             arrives. pointing at a label marks its asset and back; a press on
//                             either shows it floating (ChatAsset.jsx). a picture or a file is shown
//                             from what the page holds of it when it was sent from here, else from
//                             where the keeper of the log says (session.fileUrl): a quiet frame while
//                             that is asked, words where it is kept no more
//   a message being sent      drawn at once, from what the box handed (data.pending), its assets from
//                             the page: it is the same message once it stands in the log (its files
//                             kept first, which takes a while)
//   an answer                 its words, drawn as light Markdown (ChatMarkdown); under them the
//                             tools it called, a row each with its state: a click on a row shows,
//                             in place, what the tool was asked and what it answered; a picture a
//                             tool answered (a screenshot the model took) stands under its row, small,
//                             and is enlarged by a click; then, small,
//                             when it was written, THE MODEL THAT WROTE IT as a tag (its name where
//                             the host gives one, config.modelLabelGet), the key it was asked with
//                             where the service said (meta.keyLabel), the model that answered in its
//                             place where another did (a refusal handed on: x_replay.model), and its
//                             token counts. one that was stopped says so. the model may change from
//                             one answer to the next: each says its own
//   while a turn runs         what the model says of its reasoning (its last lines; a click shows
//                             all of it), the answer so far in the same drawing, the tools being
//                             asked for, and a quiet line while nothing has arrived yet (a tool
//                             that runs says so on its row)
//   a tool to be confirmed    a tool that waits for the person to say whether it may run
//                             (session.confirmPending) is asked about at the end of the list: what it
//                             is about to do, in the words its tool gives, and two buttons, one that
//                             lets it run and one that does not. the turn waits for the answer;
//                             stopping the turn declines it
//   a pause                   where a conversation was taken up again (the log read back from its
//                             keeper, or nothing said for a long while: meta.resume of the message
//                             said next), a line across the list saying so, and for how long
//   after it                  why the turn failed (session.statusMessage) in place, with nothing
//                             above it lost; that the log was not kept, and why (session.logMessage);
//                             what of the pictures and files of a message was not kept as a file
//                             (session.fileMessage)
//
// It is as high as the place it is given (a flex child that may shrink), and its inside scrolls.
// It stays at the latest while the reader is there; once they scroll up it stays where they are,
// and a control to go back to the latest floats over its foot.
//
//   a message, branched        where config.isBranchOffered: the ⋯ after a message (and a right
//                             click on it) offers Branch from here (a conversation that goes on from
//                             this message, keeping it) and, on a message of the person, Edit in a
//                             branch (one that goes on from before it, its words in the box). the
//                             host makes the branch: onEvent('branchRequest', { entryId, mode:
//                             'keep' | 'edit', text })
//
//   data.session                 the session (AgentSession), or what draws as one: { entryList, status,
//                                statusMessage, logMessage, streaming, fileUrl?, confirmPending?,
//                                confirmAnswer? }
//   data.pending                 optional: { hand }: what the box handed for a message being sent, not
//                                in the log yet (ChatPanel gives it): drawn after the log, as a message
//                                of the person
//   config.assetView             optional: square | large | list: how the assets of a message are shown,
//                                fixed by the host (no switch); absent: the person's choice, switched
//                                beside a message that has some
//   config.emptyText             what it says while the conversation is empty
//   config.referenceSourceList   optional: [{ kind, label }], so that a thing referred to says
//                                what its kind is called
//   config.modelLabelGet         optional: (modelId) -> what the model is called ('' : its id)
//   config.isBranchOffered       optional: the branch actions of a message
//   config.toolList              optional: [{ name, view }]: A TOOL THAT BRINGS A VIEW DRAWS ITS CALLS
//                                itself, where its row would stand (a drawing: ../tool/). the view gets
//                                data: { tool, state, entryList } (the call as a row has it, its state,
//                                the log). absent: the tools of the session (its toolList), so a host
//                                giving its session such tools needs nothing more; a list of a
//                                conversation it does not run gives them here (COMMON_TOOL_VIEW_LIST)
//   onEvent                      ('branchRequest', { entryId, mode, text })

// how far from its end the list still counts as being at the latest (pixels)
const FOLLOW_SLACK = 24;

// the labels as they are written (English): drawn through the words of the package (w), where a row is drawn
const TOOL_STATE_VIEW = {
	[TOOL_STATE_DONE]: { label: 'done', tone: 'ok' },
	[TOOL_STATE_FAILED]: { label: 'failed', tone: 'error' },
	[TOOL_STATE_RUNNING]: { label: 'running', tone: 'busy' },
	[TOOL_STATE_WAITING]: { label: 'waiting', tone: 'plain' },
	[TOOL_STATE_CONFIRMING]: { label: 'waiting for you', tone: 'busy' },
	[TOOL_STATE_DECLINED]: { label: 'declined', tone: 'plain' },
	[TOOL_STATE_NONE]: { label: 'not run', tone: 'plain' },
};

export const ChatMessageList = observer(function ChatMessageList({ data = {}, config = {}, onEvent }) {
	const session = data.session;
	const scrollRef = useRef(null);
	const contentRef = useRef(null);
	const isFollowingRef = useRef(true);
	const scrollTopLastRef = useRef(0);
	const [isFollowing, isFollowingSet] = useState(true);
	const followSet = (isOn) => {
		if (isFollowingRef.current === isOn) return;
		isFollowingRef.current = isOn;
		isFollowingSet(isOn);
	};
	const latestGo = () => {
		const scroll = scrollRef.current;
		if (scroll) scroll.scrollTop = scroll.scrollHeight;
		followSet(true);
	};

	// whatever makes its content taller (a word arriving, a row opened), or its place smaller (the
	// box under it growing), keeps it at the latest while it follows
	useLayoutEffect(() => {
		const scroll = scrollRef.current;
		const content = contentRef.current;
		if (!scroll || !content) return undefined;
		const follow = () => {
			if (isFollowingRef.current) scroll.scrollTop = scroll.scrollHeight;
		};
		const resizeObserver = new ResizeObserver(follow);
		resizeObserver.observe(content);
		resizeObserver.observe(scroll);
		follow();
		return () => resizeObserver.disconnect();
	}, []);

	const shownList = session ? entryShownListBuild(session.entryList) : [];
	const streaming = session?.streaming ?? null;
	const pending = data.pending ?? null;
	// a message the person just sent is what they look at next (drawn at once, before it is in the log)
	const personCount = shownList.filter((shown) => shown.role === 'user').length + (pending ? 1 : 0);
	useEffect(() => {
		if (personCount > 0) latestGo();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [personCount]);

	// a tool that asks the person is what they answer next
	const confirmId = session?.confirmPending?.id ?? '';
	useEffect(() => {
		if (confirmId) latestGo();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [confirmId]);

	const [menu, menuSet] = useState(null);
	if (!session) return null;
	const toolViewByName = toolViewMapBuild(config.toolList ?? sessionToolListGet(session));
	const kindLabelGet =(kind) => (config.referenceSourceList ?? []).find((source) => source.kind === kind)?.label ?? '';
	// where a picture or a file a message names is shown from: a session that keeps its files says
	const fileUrlGet = (url) => (typeof session.fileUrl === 'function' ? session.fileUrl(url) : url);
	// where an asset of a message is shown from: what the page holds of it (sent from here), else its url
	const assetUrlGet = (asset) => assetLocalUrlGet(asset.id) ?? (asset.url ? fileUrlGet(asset.url) : null);
	const assetViewFixed = ASSET_VIEW_LIST_ALL.includes(config.assetView) ? config.assetView : '';
	// the branch actions of a message: where the host offers them, and no turn runs
	const isBranchOffered = config.isBranchOffered === true && typeof onEvent === 'function';
	const branchWhy = session.isBusy ? w('An answer is being written: wait for it, or stop it') : '';
	const menuOpen = isBranchOffered ? (entry, point) => menuSet({ entry, point }) : null;
	const isEmpty = shownList.length === 0 && !streaming && session.status !== STATUS_LOADING && session.status !== STATUS_ERROR;
	return (
		<div className="ai-chat-list not-prose">
			<div
				ref={scrollRef}
				className="ai-chat-list-scroll"
				onScroll={(event) => {
					// at its end, the list follows; it stops following only when the READER moved it up. a
					// scroll told after the content grew (a picture read, a row opened) finds the list away
					// from its end without anybody having moved it: that is no leaving
					const scroll = event.currentTarget;
					const isMovedUp = scroll.scrollTop < scrollTopLastRef.current - 1;
					scrollTopLastRef.current = scroll.scrollTop;
					if (scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight <= FOLLOW_SLACK) followSet(true);
					else if (isMovedUp) followSet(false);
				}}
			>
				<div ref={contentRef} className="ai-chat-list-content" role="log" aria-label={w('Conversation')}>
					{isEmpty && config.emptyText ? <p className="ai-chat-list-empty">{config.emptyText}</p> : null}
					{shownList.map((shown) => (shown.role === 'user'
						? (
							<Fragment key={shown.entry.id}>
								{/* a conversation taken up again: the pause is drawn where it was */}
								{shown.entry.meta?.resume ? <ChatResumeLine resume={shown.entry.meta.resume} /> : null}
								<ChatEntryPerson entry={shown.entry} kindLabelGet={kindLabelGet} menuOpen={menuOpen} assetUrlGet={assetUrlGet} assetViewFixed={assetViewFixed} />
							</Fragment>
						)
						: <ChatEntryAnswer key={shown.entry.id} shown={shown} streaming={streaming} modelLabelGet={config.modelLabelGet} menuOpen={menuOpen} fileUrlGet={fileUrlGet} toolViewByName={toolViewByName} entryList={session.entryList} />))}
					{pending ? <ChatEntryPerson key="pending" pendingHand={pending.hand} kindLabelGet={kindLabelGet} assetUrlGet={assetUrlGet} assetViewFixed={assetViewFixed} /> : null}
					{streaming ? <ChatStreaming streaming={streaming} /> : null}
					{session.confirmPending ? <ChatConfirm key={session.confirmPending.id} pending={session.confirmPending} onAnswer={(isAllowed) => session.confirmAnswer?.(isAllowed)} /> : null}
					{session.status === STATUS_LOADING ? (
						<p className="doc-status"><LoaderCircle className="doc-spin" size={12} aria-hidden="true" />{w('Reading the conversation')}</p>
					) : null}
					{session.status === STATUS_ERROR ? (
						<p className="ai-chat-list-error" role="alert">
							<CircleAlert size={14} aria-hidden="true" />
							<span>{session.statusMessage || w('The turn failed')}</span>
						</p>
					) : null}
					{session.status !== STATUS_ERROR && session.statusMessage ? <p className="doc-note">{session.statusMessage}</p> : null}
					{session.logMessage ? <p className="doc-note">{w('This conversation is not kept: {message}', { message: session.logMessage })}</p> : null}
					{session.fileMessage ? <p className="doc-note">{session.fileMessage}</p> : null}
				</div>
			</div>
			{menu ? (
				<DocMenu
					point={menu.point}
					minWidth={190}
					itemList={[
						docMenuEntryBuild('keep', GitBranch, w('Branch from here'), { reason: branchWhy, title: w('A conversation of its own that goes on from this message, which it keeps: this one stays as it is') }),
						...(menu.entry.message?.role === 'user' ? [docMenuEntryBuild('edit', Pencil, w('Edit in a branch'), { reason: branchWhy, title: w('A conversation of its own that goes on from before this message, its words in the box to be said again otherwise') })] : []),
					]}
					onClose={() => menuSet(null)}
					onChoose={(id) => {
						const entry = menu.entry;
						menuSet(null);
						onEvent?.('branchRequest', { entryId: entry.id, mode: id === 'edit' ? 'edit' : 'keep', text: id === 'edit' ? personViewBuild(entry).text : '' });
					}}
				/>
			) : null}
			{isFollowing ? null : (
				<button
					type="button"
					className="doc-button ai-chat-list-latest"
					title={w('Go to the latest of the conversation, and stay there')}
					// it goes away once pressed: the focus stays where it was (the text being typed)
					onMouseDown={(event) => event.preventDefault()}
					onClick={latestGo}
				>
					<ArrowDown size={12} aria-hidden="true" />
					<span>{w('To the latest')}</span>
				</button>
			)}
		</div>
	);
});

// the tools of the session itself, where it is one (AgentSession: its toolList); none for what only
// draws as a session (a room of a link)
function sessionToolListGet(session) {
	try {
		return typeof session?.optionValueGet === 'function' ? session.optionValueGet('toolList') ?? [] : [];
	} catch {
		return [];
	}
}

// name -> the view of a tool that draws its calls itself
function toolViewMapBuild(toolList) {
	const map = new Map();
	for (const tool of Array.isArray(toolList) ? toolList : []) if (tool?.name && typeof tool.view === 'function') map.set(tool.name, tool.view);
	return map;
}

// a view of a tool that throws while it is drawn leaves the row of the tool in its place: the list stays
class ChatToolViewBoundary extends Component {
	constructor(props) {
		super(props);
		this.state = { isFailed: false };
	}

	static getDerivedStateFromError() {
		return { isFailed: true };
	}

	render() {
		return this.state.isFailed ? this.props.fallback : this.props.children;
	}
}

// when an entry was written, without its year: a conversation is read near the time it was held
function entryTimeTextGet(entry) {
	return timeTextDisplay(entry.time, { isYearShown: false });
}

// the ⋯ of a message: what can be done from it (branches), as its right click offers it too
function EntryMenuButton({ entry, menuOpen }) {
	if (!menuOpen) return null;
	return (
		<button
			type="button"
			className="ai-chat-entry-menu"
			aria-haspopup="menu"
			aria-label={w('What can be done from this message')}
			title={w('Branch from here')}
			onClick={(event) => {
				const box = event.currentTarget.getBoundingClientRect();
				menuOpen(entry, { x: box.left, y: box.bottom + 2 });
			}}
		>
			<Ellipsis size={13} aria-hidden="true" />
		</button>
	);
}

// a right click on a message opens its menu, where the host offers one (else the browser's own)
function entryContextMenuGet(entry, menuOpen) {
	if (!menuOpen) return undefined;
	return (event) => {
		if (window.getSelection()?.toString()) return;
		event.preventDefault();
		menuOpen(entry, { x: event.clientX, y: event.clientY });
	};
}

// a picture of a message: shown from where it is kept; a quiet frame while that is asked, words
// where it is kept no more. a click opens it whole (not a data address: a browser opens none)
function ChatPicture({ url, index }) {
	if (url === '') return <span className="ai-chat-entry-image ai-chat-picture-wait" role="img" aria-label={w('The picture is being read')}><LoaderCircle className="doc-spin" size={14} aria-hidden="true" /></span>;
	if (!url) {
		return (
			<span className="ai-chat-entry-image ai-chat-picture-gone" title={w('The picture is kept no more where this conversation keeps its files')}>
				<ImageIcon size={14} aria-hidden="true" />
				<span>{w('a picture, kept no more')}</span>
			</span>
		);
	}
	const image = <img className="ai-chat-entry-image" src={url} alt={w('Picture {index} of the message', { index: index + 1 })} />;
	if (url.startsWith('data:')) return image;
	return <a className="ai-chat-picture-link" href={url} target="_blank" rel="noreferrer" title={w('Open the picture')}>{image}</a>;
}

// a conversation taken up again (agent-resume.js): a line across the list where it paused, saying
// for how long. the model was told the same in front of the message under it
function ChatResumeLine({ resume }) {
	const gap = pauseTextGet(resume.gapMs);
	const isReloaded = resume.kind === 'reloaded';
	return (
		<div
			className="ai-chat-resume"
			role="separator"
			title={isReloaded
				? w('This conversation was kept and opened again here. The assistant was told so, and that it has to look again at what it saw before')
				: w('Nothing was said here for a while. The assistant was told so, and that it has to look again at what it saw before')}
		>
			<span className="ai-chat-resume-text">{isReloaded ? w('Taken up again · {gap}', { gap }) : gap}</span>
		</div>
	);
}

// the words of a message as typed: a label where a token stood (an asset in the text, a thing referred
// to). pointing at the label of an asset marks it under the words, and a press shows it
function ChatEntryWords({ partList, hotId, kindLabelGet, onHover, onOpen }) {
	return (
		<div className="ai-chat-entry-text">
			{partList.map((part, index) => {
				if (part.type === 'text') return <Fragment key={index}>{part.text}</Fragment>;
				if (part.type === 'asset') {
					return (
						<button
							key={index}
							type="button"
							className="ai-chat-label"
							data-kind="asset"
							data-hot={hotId === part.id ? '' : undefined}
							title={w('{name}: click to show it', { name: part.name })}
							onPointerEnter={() => onHover(part.id)}
							onPointerLeave={() => onHover(null)}
							onClick={(event) => onOpen(part.id, event.currentTarget)}
						>
							<ImageIcon className="ai-chat-label-icon" size={11} aria-hidden="true" />
							{part.name}
						</button>
					);
				}
				const kindText = kindLabelGet(part.kind) || part.kind;
				return (
					<span key={index} className="ai-chat-label" data-kind="ref" title={[kindText, part.label].filter(Boolean).join(': ')}>
						<Link2 className="ai-chat-label-icon" size={11} aria-hidden="true" />
						{part.label}
					</span>
				);
			})}
		</div>
	);
}

// a message of the person: from the log (entry), or being sent (pendingHand: what the box handed)
// (an observer: where an asset of the message is shown from is read while it is drawn, and may arrive
// later than the message; so is how the person chose to see them)
const ChatEntryPerson = observer(function ChatEntryPerson({ entry, pendingHand, kindLabelGet, menuOpen, assetUrlGet, assetViewFixed = '' }) {
	const [hotId, hotIdSet] = useState('');
	const [open, openSet] = useState(null);
	const view = pendingHand ? pendingViewBuild(pendingHand) : personViewBuild(entry);
	const timeText = entry ? entryTimeTextGet(entry) : '';
	const assetView = assetViewFixed || chatAssetViewStore.view;
	const hover = (id) => hotIdSet(id ?? '');
	// a press on an asset (its label, or itself) shows it; on the one shown, lets it go
	const assetOpen = (id, element) => openSet((before) => (before && before.id === id && before.element === element ? null : { id, element }));
	// the pictures of a message of before, drawn from the parts of the message, have no name
	const assetNamed = (asset) => (asset.name ? asset : { ...asset, name: asset.kind === ATTACH_KIND_IMAGE ? w('a picture') : w('a file') });
	const openAsset = open ? view.assetList.find((asset) => asset.id === open.id) : null;
	return (
		<div className="ai-chat-entry" data-role="user" data-author={view.author ? 'other' : undefined} data-pending={pendingHand ? '' : undefined} onContextMenu={entry ? entryContextMenuGet(entry, menuOpen) : undefined}>
			<div className="ai-chat-bubble">
				{/* a message of before, its words kept without their labels: what it referred to over them */}
				{!view.textPartList && view.refList.length ? (
					<div className="ai-chat-entry-chips" role="list">
						{view.refList.map((reference) => <ChatReferenceChip key={`${reference.kind}:${reference.id}`} reference={reference} kindLabel={kindLabelGet(reference.kind)} />)}
					</div>
				) : null}
				{view.textPartList
					? <ChatEntryWords partList={view.textPartList} hotId={hotId} kindLabelGet={kindLabelGet} onHover={hover} onOpen={assetOpen} />
					: view.text ? <div className="ai-chat-entry-text">{view.text}</div> : null}
				{view.assetList.length ? (
					<ChatAssetGrid
						assetList={view.assetList.map(assetNamed)}
						urlGet={assetUrlGet}
						view={assetView}
						hotId={hotId}
						onHover={hover}
						onOpen={(asset, element) => assetOpen(asset.id, element)}
					/>
				) : null}
			</div>
			{timeText || view.author || menuOpen || pendingHand || view.assetList.length ? (
				<div className="ai-chat-entry-meta">
					{/* a message somebody else wrote says who, before when */}
					{view.author ? <span className="ai-chat-entry-author" title={w('Written by somebody who joined this conversation, not by the person at this page')}>{view.author.name || w('Somebody else')}</span> : null}
					{pendingHand ? <span className="ai-chat-entry-sending"><LoaderCircle className="doc-spin" size={10} aria-hidden="true" />{view.assetList.length ? w('Sending: its files are kept first') : w('Sending')}</span> : null}
					{timeText ? <span>{timeText}</span> : null}
					{/* how the pictures and files of messages are shown: beside a message that has some */}
					{view.assetList.length && !assetViewFixed ? <ChatAssetViewSwitch /> : null}
					{entry ? <EntryMenuButton entry={entry} menuOpen={menuOpen} /> : null}
				</div>
			) : null}
			{openAsset && open.element?.isConnected ? (
				<ChatPopover anchorElement={open.element} label={openAsset.name} onClose={() => openSet(null)}>
					<ChatAssetView
						asset={assetNamed(openAsset)}
						url={assetUrlGet(openAsset)}
						placeText={openAsset.place === 'line' ? w('in the text') : w('with the message')}
						isSaveOffered
						onClose={() => openSet(null)}
					/>
				</ChatPopover>
			) : null}
		</div>
	);
});

function ChatEntryAnswer({ shown, streaming, modelLabelGet, menuOpen, fileUrlGet, toolViewByName, entryList }) {
	const { entry, toolList } = shown;
	const text = contentTextGet(entry.message.content);
	const meta = entry.meta ?? {};
	const model = answerModelViewBuild(entry, modelLabelGet);
	const timeText = entryTimeTextGet(entry);
	const usageText = usageTextGet(meta.usage);
	return (
		<div className="ai-chat-entry" data-role="assistant" onContextMenu={entryContextMenuGet(entry, menuOpen)}>
			{text ? <ChatMarkdown text={text} /> : null}
			{/* the files the answer brought (a chart, a document its provider made), as a person's message shows its own */}
			<ChatAnswerFileList entry={entry} fileUrlGet={fileUrlGet} />
			{toolList.length ? (
				<div className="ai-chat-tool-list">
					{toolList.map((tool) => {
						const state = toolStateGet(tool, streaming);
						const row = <ChatToolRow key={tool.id} tool={tool} state={state} fileUrlGet={fileUrlGet} />;
						// a tool that brings a view draws its call itself; a view that throws leaves the row
						const View = toolViewByName?.get(tool.name);
						return View ? <ChatToolViewBoundary key={tool.id} fallback={row}><View data={{ tool, state, entryList }} /></ChatToolViewBoundary> : row;
					})}
				</div>
			) : null}
			{meta.isPartial || timeText || model || usageText || menuOpen ? (
				<div className="ai-chat-entry-meta">
					{meta.isPartial ? <span className="doc-badge-outline" title={w('This answer was stopped before it was whole')}>{w('stopped')}</span> : null}
					{timeText ? <span>{timeText}</span> : null}
					{model ? <span className="ai-chat-model-tag" title={model.label !== model.id ? w('Written by {model} ({id})', { model: model.label, id: model.id }) : w('Written by {model}', { model: model.label })}>{model.label}</span> : null}
					{model?.answeredBy ? <span className="ai-chat-entry-answered" title={w('{model} declined, and {other} answered in its place', { model: model.label, other: model.answeredBy })}>{w('answered by {model}', { model: model.answeredBy })}</span> : null}
					{meta.keyLabel ? <span title={meta.keySource === 'group' ? w('Asked with the key of the shared key group {label}', { label: meta.keyLabel }) : w('Asked with the key {label}', { label: meta.keyLabel })}>{w('key: {label}', { label: meta.keyLabel })}</span> : null}
					{usageText ? <span>{usageText}</span> : null}
					<EntryMenuButton entry={entry} menuOpen={menuOpen} />
				</div>
			) : null}
		</div>
	);
}

// a tool an answer called: its name and its state on a row; a click on the row shows, under it,
// what it was asked with and what it answered
// (an observer: where a picture it answered is shown from is read while the row is drawn)
const ChatToolRow = observer(function ChatToolRow({ tool, state, fileUrlGet = (url) => url }) {
	const [isOpen, isOpenSet] = useState(false);
	const view = TOOL_STATE_VIEW[state] ?? TOOL_STATE_VIEW[TOOL_STATE_NONE];
	const errorText = state === TOOL_STATE_FAILED ? toolErrorTextGet(tool.resultText) : '';
	const Chevron = isOpen ? ChevronDown : ChevronRight;
	const imageList = tool.resultImageList ?? [];
	return (
		<div className="ai-chat-tool" data-state={state}>
			<button
				type="button"
				className="ai-chat-tool-row"
				aria-expanded={isOpen}
				title={isOpen ? w('Click: the row alone') : w('Click: what it was asked with, and what it answered')}
				onClick={() => isOpenSet(!isOpen)}
			>
				<Chevron className="ai-chat-tool-chevron" size={12} aria-hidden="true" />
				<SquareFunction className="ai-chat-tool-icon" size={13} aria-hidden="true" />
				<span className="ai-chat-tool-name">{tool.name || w('a tool without a name')}</span>
				<span className="doc-status" data-tone={view.tone}>
					{state === TOOL_STATE_RUNNING ? <LoaderCircle className="doc-spin" size={11} aria-hidden="true" /> : <span className="doc-status-dot" />}
					{w(view.label)}
				</span>
				{errorText ? <span className="ai-chat-tool-error" title={errorText}>{errorText}</span> : null}
			</button>
			{imageList.length ? (
				<div className="ai-chat-tool-image-list">
					{imageList.map((url, index) => <ChatToolPicture key={index} url={fileUrlGet(url)} index={index} name={tool.name} />)}
				</div>
			) : null}
			{isOpen ? (
				<div className="ai-chat-tool-detail">
					<div className="ai-chat-tool-part">
						<span className="ai-chat-tool-part-label">{w('Asked with')}</span>
						<pre className="ai-chat-code">{codeTextPretty(tool.argumentsText) || '{}'}</pre>
					</div>
					<div className="ai-chat-tool-part">
						<span className="ai-chat-tool-part-label">{w('Answered')}</span>
						{tool.isDone
							? <pre className="ai-chat-code">{codeTextPretty(tool.resultText) || w('(nothing)')}</pre>
							: <span className="doc-note">{state === TOOL_STATE_NONE ? w('It was not run: the turn ended before it') : w('Nothing yet')}</span>}
					</div>
				</div>
			) : null}
		</div>
	);
});

// a picture a tool answered (a screenshot the model took): small under the row of its tool, as large
// as the list is wide after a click, small again after another
// one kept as a file is shown from where its keeper says: a quiet frame of its size while that is
// asked, and words where it is kept no more
function ChatToolPicture({ url, index, name }) {
	const [isLarge, isLargeSet] = useState(false);
	if (url === '') return <span className="ai-chat-tool-image ai-chat-tool-image-wait" role="img" aria-label={w('The picture is being read')}><LoaderCircle className="doc-spin" size={14} aria-hidden="true" /></span>;
	if (!url) return <span className="doc-note ai-chat-tool-image-gone" title={w('The picture is kept no more where this conversation keeps its files')}><ImageIcon size={12} aria-hidden="true" />{w('a picture, kept no more')}</span>;
	return (
		<button
			type="button"
			className="ai-chat-tool-image"
			data-large={isLarge ? '' : undefined}
			aria-pressed={isLarge}
			title={isLarge ? w('Click: small again') : w('Click: larger')}
			onClick={() => isLargeSet(!isLarge)}
		>
			<img src={url} alt={name ? w('Picture {index} answered by {name}', { index: index + 1, name }) : w('Picture {index} answered by the tool', { index: index + 1 })} />
		</button>
	);
}

// a tool that waits for the person to say whether it may run: what it is about to do, and the two
// answers. the words are the tool's (confirm.title, text, allowLabel, declineLabel)
function ChatConfirm({ pending, onAnswer }) {
	const confirm = pending.confirm ?? {};
	const isDanger = confirm.isDanger === true;
	return (
		<div className="ai-chat-confirm" data-danger={isDanger ? '' : undefined} role="alertdialog" aria-label={confirm.title || w('The assistant asks before it goes on')}>
			<div className="ai-chat-confirm-head">
				<TriangleAlert className="ai-chat-confirm-icon" size={14} aria-hidden="true" />
				<span className="ai-chat-confirm-title">{confirm.title || (pending.call?.name ? w('Let {name} run?', { name: pending.call.name }) : w('Let the tool run?'))}</span>
			</div>
			{confirm.text ? <p className="ai-chat-confirm-text">{confirm.text}</p> : null}
			<div className="ai-chat-confirm-act">
				<button type="button" className="doc-button" onClick={() => onAnswer(false)}>{confirm.declineLabel || w('Do not')}</button>
				<button type="button" className="doc-button" data-primary={isDanger ? undefined : ''} data-danger={isDanger ? '' : undefined} onClick={() => onAnswer(true)}>{confirm.allowLabel || w('Allow')}</button>
			</div>
		</div>
	);
}

// what the model says of its reasoning while it reasons: its last lines, all of it after a click.
// it is gone when the answer is whole
function ChatReasoning({ text }) {
	const [isOpen, isOpenSet] = useState(false);
	return (
		<button
			type="button"
			className="ai-chat-reasoning"
			data-open={isOpen ? '' : undefined}
			aria-expanded={isOpen}
			title={isOpen ? w('Click: its last lines only') : w('Click: all of it')}
			onClick={() => isOpenSet(!isOpen)}
		>
			<span className="ai-chat-reasoning-label">{w('Reasoning')}</span>
			<span className="ai-chat-reasoning-frame"><span className="ai-chat-reasoning-text">{text}</span></span>
		</button>
	);
}

// the files an answer brought (meta.attachList), under its words: a picture drawn as a picture (a click
// opens it), any other file as a chip (a click saves it), each shown from where the keeper of the log
// says (a quiet frame while that is asked, words where it is kept no more)
// (an observer: where a file is shown from is read while it is drawn, and arrives later than the answer)
const ChatAnswerFileList = observer(function ChatAnswerFileList({ entry, fileUrlGet = (url) => url }) {
	const view = answerFileViewBuild(entry);
	if (!view.imageList.length && !view.fileList.length) return null;
	return (
		<div className="ai-chat-answer-files">
			{view.imageList.length ? (
				<div className="ai-chat-entry-images">
					{view.imageList.map((image, index) => (
						<span key={image.url} className="ai-chat-answer-picture" title={image.name || undefined}>
							<ChatPicture url={fileUrlGet(image.url)} index={index} />
						</span>
					))}
				</div>
			) : null}
			{view.fileList.length ? (
				<div className="ai-chat-entry-chips" role="list" aria-label={w('Files of the answer')}>
					{view.fileList.map((attach) => <ChatAssetChip key={attach.url} asset={attach} urlShown={fileUrlGet(attach.url)} />)}
				</div>
			) : null}
		</div>
	);
});

// the answer being written, drawn as an answer is: nothing changes its place when it is whole
function ChatStreaming({ streaming }) {
	const { text = '', reasoningText = '', toolCallList = [], toolRunList = [] } = streaming;
	// a tool running says so on its own row, under the answer that called it
	const isToolRunning = toolRunList.some((run) => run.state === 'running');
	const isQuiet = text === '' && reasoningText === '' && toolCallList.length === 0;
	if (isQuiet && isToolRunning) return null;
	return (
		<div className="ai-chat-entry" data-role="assistant" data-streaming="">
			{reasoningText ? <ChatReasoning text={reasoningText} /> : null}
			{text ? <ChatMarkdown text={text} /> : null}
			{toolCallList.length ? (
				<div className="ai-chat-tool-list">
					{toolCallList.map((call, index) => (
						<div key={call.id || index} className="ai-chat-tool" data-state="asking">
							<div className="ai-chat-tool-row">
								<ChevronRight className="ai-chat-tool-chevron" size={12} aria-hidden="true" />
								<SquareFunction className="ai-chat-tool-icon" size={13} aria-hidden="true" />
								<span className="ai-chat-tool-name">{call.name || w('a tool')}</span>
								<span className="doc-status" data-tone="busy"><LoaderCircle className="doc-spin" size={11} aria-hidden="true" />{w('being asked')}</span>
							</div>
						</div>
					))}
				</div>
			) : null}
			{isQuiet ? (
				<span className="doc-status ai-chat-working">
					<LoaderCircle className="doc-spin" size={12} aria-hidden="true" />
					{w('Working')}
				</span>
			) : null}
			{/* the answer is whole, and the host keeps the files it brought before it stands in the list */}
			{streaming.isAnswerFileKeeping && !isQuiet ? (
				<span className="doc-status ai-chat-working">
					<LoaderCircle className="doc-spin" size={12} aria-hidden="true" />
					{w('Saving the files of the answer')}
				</span>
			) : null}
		</div>
	);
}
