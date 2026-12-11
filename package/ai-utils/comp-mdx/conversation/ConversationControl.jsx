import { useEffect, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { AnchoredPopover } from '../../../../main/comp-doc/popup/AnchoredPopover.jsx';
import { DocMenu, docMenuEntryBuild } from '../../../../main/comp-doc/edit/DocMenu.jsx';
import { timeTextDisplay } from '../../../../main/frontend/src/lib/time-text.js';
import { Check, ChevronsUpDown, Ellipsis, LoaderCircle, MessageSquare, Pencil, Search, SquarePen, Trash2 } from '../../../../main/frontend/UICommon.js';
import { STATUS_RUNNING } from '../agent/AgentSession.js';
import { aiWord as w } from '../word/ai-word.js';
import { CONVERSATION_STATUS_ERROR, CONVERSATION_STATUS_LOADING } from './ConversationListStore.js';
import './Conversation.css';

// The conversations of an assistant, as one control of the head of its panel
// (../../doc/README.md#conversations-kept): the conversation that is open, by its name, and under
// it the ones that are kept.
//
//   [ ▢ Draw Kanto as a map                    ⌃⌄ ] [ ✎ ]      the one open; a new one
//   ┌───────────────────────────────────────────────┐
//   │ ⌕ Find a conversation                         │  from CONVERSATION_SEARCH_COUNT_MIN on
//   │ ✓ Draw Kanto as a map                       ⋯ │  the one open
//   │   12-11 14:03 +09 · 14 messages               │  when it was last talked in, how long it is
//   │   Color the northern blocks                 ⋯ │
//   │   12-09 21:40 +09 · 6 messages                │
//   │ Kept in this browser only.                    │  where they are kept
//   └───────────────────────────────────────────────┘
//
// A click on a row opens that conversation: its log is read back, and what is said next takes it
// up again. The ⋯ of a row, and a right click on it, offer Rename… (typed in the row, saved once by
// Enter or Save, dropped by Escape or Cancel) and Delete… (asked in the row: it is removed for
// good). Who only reads (store.isReadOnly) is offered neither, and no new conversation.
//
// The panel is the page's popover under its button, its field and rows the shared ones of a search.
//
//   data.store    the conversations (ConversationListStore)
//   onEvent       ('conversationOpen', { id }), ('conversationNew', {}), ('conversationRemove', { id })

export const CONVERSATION_SEARCH_COUNT_MIN = 8;

// where a keeper keeps, in words (keeper.id begins with what kind it is; isVolatile: nowhere)
function keeperNoteGet(keeper) {
	if (!keeper) return '';
	if (keeper.isVolatile) return w('This browser gives no storage here: a conversation lasts as long as the page.');
	if (keeper.isReadOnly) return w('The conversations of the account you are reading. You can read them, and say nothing in them.');
	if (String(keeper.id).startsWith('browser:')) return w('Kept in this browser only: not on another device, and gone when the data of this site is emptied.');
	return w('Kept for your account: there again wherever you sign in.');
}

function conversationTitleGet(conversation) {
	return conversation?.title || w('Untitled conversation');
}

function conversationDetailGet(conversation) {
	const time = timeTextDisplay(Number(conversation.timeUpdated) || 0, { isYearShown: false });
	const count = Number(conversation.messageCount) || 0;
	return [time, count === 1 ? w('1 message') : w('{count} messages', { count })].filter(Boolean).join(' · ');
}

// the words of a title, a detail: found by words in any order
function conversationListFind(list, text) {
	const wordList = String(text ?? '').toLowerCase().split(/\s+/).filter(Boolean);
	if (!wordList.length) return list;
	return list.filter((one) => {
		const hay = `${one.title ?? ''} ${timeTextDisplay(Number(one.timeUpdated) || 0)}`.toLowerCase();
		return wordList.every((word) => hay.includes(word));
	});
}

export const ConversationControl = observer(function ConversationControl({ data = {}, onEvent }) {
	const store = data.store;
	const rootRef = useRef(null);
	const anchorRef = useRef(null);
	const [isOpen, isOpenSet] = useState(false);

	// a pointer going down outside it closes it (its own menu is outside it, and is its own)
	useEffect(() => {
		if (!isOpen) return undefined;
		const pointerDownHandle = (event) => {
			if (rootRef.current?.contains(event.target) || event.target?.closest?.('.doc-edit-popup, .ai-conversation-panel')) return;
			isOpenSet(false);
		};
		document.addEventListener('pointerdown', pointerDownHandle, true);
		return () => document.removeEventListener('pointerdown', pointerDownHandle, true);
	}, [isOpen]);

	if (!store || !store.keeper) return null;
	const current = store.current;
	const isRunning = store.session?.status === STATUS_RUNNING;
	const isEmptyNew = !store.currentId && (store.session?.entryList.length ?? 0) === 0;
	const isLoading = store.status === CONVERSATION_STATUS_LOADING;
	const label = current ? conversationTitleGet(current) : store.isReadOnly ? w('No conversation') : w('New conversation');
	const newWhy = store.isReadOnly ? w('These conversations are only read here')
		: isEmptyNew ? w('This is a new conversation already: nothing was said in it yet') : '';
	const close = () => {
		isOpenSet(false);
		anchorRef.current?.focus({ preventScroll: true });
	};
	return (
		<span ref={rootRef} className="ai-conversation not-prose">
			<button
				ref={anchorRef}
				type="button"
				className="doc-button ai-conversation-button"
				aria-haspopup="listbox"
				aria-expanded={isOpen}
				title={w('The conversation open: {label}. Click for the ones that are kept', { label })}
				onClick={() => isOpenSet(!isOpen)}
			>
				{isLoading || store.busy?.kind === 'open' ? <LoaderCircle className="doc-spin ai-conversation-button-icon" size={13} aria-hidden="true" /> : <MessageSquare className="ai-conversation-button-icon" size={13} aria-hidden="true" />}
				<span className="ai-conversation-button-label" data-muted={current?.title ? undefined : ''}>{label}</span>
				<ChevronsUpDown className="ai-conversation-button-chevron" size={12} aria-hidden="true" />
			</button>
			<button
				type="button"
				className="doc-button ai-conversation-new"
				aria-label={w('New conversation')}
				title={newWhy || (isRunning ? w('Start a new conversation: the turn that runs is stopped, and this conversation stays kept') : w('Start a new conversation: this one stays kept'))}
				disabled={Boolean(newWhy)}
				onClick={() => {
					store.startNew();
					onEvent?.('conversationNew', {});
				}}
			>
				<SquarePen size={13} aria-hidden="true" />
			</button>
			{isOpen ? (
				<AnchoredPopover anchorRef={anchorRef} className="doc-popover ai-conversation-panel not-prose" isShownFirst>
					<ConversationPanel store={store} close={close} onEvent={onEvent} />
				</AnchoredPopover>
			) : null}
		</span>
	);
});

const ConversationPanel = observer(function ConversationPanel({ store, close, onEvent }) {
	const [text, textSet] = useState('');
	const [menu, menuSet] = useState(null);
	// a row whose name is being typed: { id, title }; a row asked about before it is removed: its id
	const [rename, renameSet] = useState(null);
	const [removeId, removeIdSet] = useState('');
	const focusRef = useRef(null);
	const isSearchOffered = store.list.length >= CONVERSATION_SEARCH_COUNT_MIN;
	const rowList = conversationListFind(store.list, text);

	useEffect(() => {
		focusRef.current?.focus({ preventScroll: true });
	}, []);

	const open = (conversation) => {
		close();
		if (conversation.id === store.currentId) return;
		void store.open(conversation.id);
		onEvent?.('conversationOpen', { id: conversation.id });
	};
	const renameSave = async () => {
		const given = rename;
		if (!given) return;
		const result = await store.rename(given.id, given.title);
		if (result.code === 0) renameSet(null);
	};
	const menuItemList = (conversation) => [
		docMenuEntryBuild('rename', Pencil, w('Rename…'), { reason: store.busy?.id === conversation.id ? w('It is being changed') : '' }),
		docMenuEntryBuild('remove', Trash2, w('Delete…'), { isDanger: true, reason: store.busy?.id === conversation.id ? w('It is being changed') : '' }),
	];
	const note = keeperNoteGet(store.keeper);
	return (
		<div
			className="ai-conversation-body"
			onKeyDown={(event) => {
				if (event.key !== 'Escape' || event.nativeEvent?.isComposing) return;
				event.preventDefault();
				event.stopPropagation();
				// first what is being typed or asked, then the panel
				if (rename) renameSet(null);
				else if (removeId) removeIdSet('');
				else if (text) textSet('');
				else close();
			}}
		>
			{isSearchOffered ? (
				<label className="doc-search-field ai-conversation-find">
					<Search size={12} className="doc-search-field-icon" aria-hidden="true" />
					<input
						ref={focusRef}
						className="doc-search-field-input"
						type="search"
						value={text}
						placeholder={w('Find a conversation')}
						aria-label={w('Find a conversation by its name')}
						spellCheck={false}
						autoComplete="off"
						onChange={(event) => textSet(event.target.value)}
					/>
				</label>
			) : null}
			<div ref={isSearchOffered ? undefined : focusRef} className="ai-conversation-list" role="listbox" aria-label={w('Conversations')} tabIndex={isSearchOffered ? undefined : -1}>
				{store.status === CONVERSATION_STATUS_LOADING ? <div className="doc-search-none">{w('Reading the conversations…')}</div> : null}
				{store.status === CONVERSATION_STATUS_ERROR ? (
					<div className="ai-conversation-says" data-error="">
						<span>{store.message || w('The conversations were not read')}</span>
						<button type="button" className="doc-button" onClick={() => void store.refresh()}>{w('Try again')}</button>
					</div>
				) : null}
				{store.status !== CONVERSATION_STATUS_LOADING && store.status !== CONVERSATION_STATUS_ERROR && store.list.length === 0 ? (
					<div className="doc-search-none">{store.isReadOnly ? w('No conversation is kept here.') : w('No conversation is kept yet. One is kept from its first message on.')}</div>
				) : null}
				{store.list.length > 0 && rowList.length === 0 ? <div className="doc-search-none">{w('No conversation is named so.')}</div> : null}
				{rowList.map((conversation) => {
					const isChosen = conversation.id === store.currentId;
					const isBusy = store.busy?.id === conversation.id;
					if (rename?.id === conversation.id) {
						return (
							<form key={conversation.id} className="ai-conversation-row ai-conversation-row-edit" onSubmit={(event) => { event.preventDefault(); void renameSave(); }}>
								<input
									className="doc-auth-input ai-conversation-row-input"
									value={rename.title}
									maxLength={80}
									autoFocus
									aria-label={w('The name of the conversation')}
									onChange={(event) => renameSet({ id: conversation.id, title: event.target.value })}
								/>
								<button type="submit" className="doc-button" data-primary="" disabled={isBusy || rename.title.trim() === ''} title={rename.title.trim() === '' ? w('Give it a name first') : undefined}>{w('Save')}</button>
								<button type="button" className="doc-button" disabled={isBusy} onClick={() => renameSet(null)}>{w('Cancel')}</button>
							</form>
						);
					}
					if (removeId === conversation.id) {
						return (
							<div key={conversation.id} className="ai-conversation-row ai-conversation-row-ask" role="alert">
								<span className="ai-conversation-row-ask-text">{w('Delete “{title}”? It is removed for good.', { title: conversationTitleGet(conversation) })}</span>
								<button
									type="button"
									className="doc-button"
									data-danger=""
									disabled={isBusy}
									onClick={async () => {
										const result = await store.remove(conversation.id);
										if (result.code === 0) {
											removeIdSet('');
											onEvent?.('conversationRemove', { id: conversation.id });
										}
									}}
								>
									{isBusy ? <LoaderCircle className="doc-spin" size={12} aria-hidden="true" /> : null}{w('Delete')}
								</button>
								<button type="button" className="doc-button" disabled={isBusy} onClick={() => removeIdSet('')}>{w('Cancel')}</button>
							</div>
						);
					}
					return (
						<div
							key={conversation.id}
							className="doc-search-result ai-conversation-row"
							role="option"
							aria-selected={isChosen}
							title={`${conversationTitleGet(conversation)}\n${timeTextDisplay(Number(conversation.timeUpdated) || 0)}`}
							onClick={() => open(conversation)}
							onContextMenu={(event) => {
								if (store.isReadOnly) return;
								event.preventDefault();
								menuSet({ conversation, point: { x: event.clientX, y: event.clientY } });
							}}
						>
							<Check className="ai-conversation-row-check" size={13} aria-hidden="true" data-shown={isChosen ? '' : undefined} />
							<span className="ai-conversation-row-text">
								<span className="ai-conversation-row-label" data-muted={conversation.title ? undefined : ''}>{conversationTitleGet(conversation)}</span>
								<span className="ai-conversation-row-note">{conversationDetailGet(conversation)}</span>
							</span>
							{store.isReadOnly ? null : (
								<button
									type="button"
									className="ai-conversation-row-more"
									aria-label={w('Rename or delete this conversation')}
									title={w('Rename or delete this conversation')}
									onClick={(event) => {
										event.stopPropagation();
										const box = event.currentTarget.getBoundingClientRect();
										menuSet({ conversation, point: { x: box.left, y: box.bottom + 2 }, anchorElement: event.currentTarget });
									}}
								>
									<Ellipsis size={14} aria-hidden="true" />
								</button>
							)}
						</div>
					);
				})}
			</div>
			{store.message && store.status !== CONVERSATION_STATUS_ERROR ? <div className="ai-conversation-says" data-error="">{store.message}</div> : null}
			{note ? <div className="ai-conversation-note">{note}</div> : null}
			{menu ? (
				<DocMenu
					point={menu.point}
					anchorElement={menu.anchorElement}
					itemList={menuItemList(menu.conversation)}
					minWidth={160}
					onClose={() => menuSet(null)}
					onChoose={(id) => {
						const conversation = menu.conversation;
						menuSet(null);
						if (id === 'rename') {
							removeIdSet('');
							renameSet({ id: conversation.id, title: conversation.title ?? '' });
						} else if (id === 'remove') {
							renameSet(null);
							removeIdSet(conversation.id);
						}
					}}
				/>
			) : null}
		</div>
	);
});
