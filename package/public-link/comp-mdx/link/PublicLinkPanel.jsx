import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { Check, Copy, Info, LoaderCircle, Pencil, Plus, RefreshCw, Trash2, Unplug } from '../../../../main/frontend/UICommon.js';
import { DocMenu, docMenuEntryBuild, docMenuSeparatorBuild } from '../../../../main/comp-doc/edit/DocMenu.jsx';
import { DocTable } from '../../../../main/comp-doc/kit/DocTable.jsx';
import { timeTextDisplay } from '../../../../main/frontend/src/lib/time-text.js';
import { PUBLIC_LINK_STATE_TONE, PUBLIC_LINK_STATE_WORD, publicLinkPermissionListOf, publicLinkStateTimeOf } from './public-link.js';
import { PublicLinkDetail } from './PublicLinkDetail.jsx';
import { PublicLinkDialog } from './PublicLinkDialog.jsx';
import { publicLinkWord as w } from '../word/public-link-word.js';
import './PublicLink.css';

// The public links of one target (../../doc/README.md#the-panel): how many there are and the
// button issuing one, then a row a link: its state, what it gives, when it ends, its note.
//
//   A click on a row copies the address of its link: the click is the action.
//   The ⋯ of a row (and a right click on it): Details, Change…, Revoke, Forget.
//   Revoke is asked first, in the row; a dialog issues a link or changes one (PublicLinkDialog.jsx).
//
//   store                 the links of the target (PublicLinkStore.js). The panel asks for them when
//                         nobody has, and keeps their states by the clock while it is shown
//   title                 the words of its head ("Public links", in the language shown; '' for
//                         none: a dialog that says them already)
//   targetLabel           what a link opens, as it stands in a sentence: "this document"
//   permissionFixedList   what the host says every link gives: [{ id, why }], shown fixed with why
//   durationSecDefault    the validity a new link starts with (0: no end)
//   isFill                as high as its place gives (a dialog, a panel of one height): the rows
//                         scroll inside. Otherwise as high as its rows
//   tableId               the id its table keeps its column widths under
//   says                  optional: one line of the host under the head, what holds for every
//                         link of the target (who answers what a visitor writes, and when)
//
// One store is shown by one panel at a time: what is open (a menu, a dialog) is kept in store.view.

// what a click does: read when it is drawn, in the language shown then
const hintTextGet = () => w('A click on a link copies its address. Its ⋯ has its details, and changes, revokes or forgets it.');
// the widths of the columns; the note takes what the others leave of the table
const WIDTH = { state: 90, gives: 120, ends: 206, note: 150, act: 138, menu: 38 };
const NOTE_WIDTH_MIN = 110;
// the two borders of the frame of the table
const TABLE_FRAME_WIDTH = 2;

export const PublicLinkPanel = observer(function PublicLinkPanel({
	store, title = w('Public links'), targetLabel = w('this'), permissionFixedList = [], durationSecDefault = 0, isFill = false, tableId = 'public-link', says = '', className = '',
}) {
	const { view } = store;
	const tableRef = useRef(null);
	const [tableWidth, tableWidthSet] = useState(0);
	// the width the columns have, measured before the browser paints: the note column fills it. The
	// table keeps the room of a scroll bar at its right where the browser draws one beside the rows
	useLayoutEffect(() => {
		const element = tableRef.current;
		if (!element) return undefined;
		const scrollBarWidth = scrollBarWidthGet();
		const measure = () => tableWidthSet(Math.floor(element.clientWidth) - TABLE_FRAME_WIDTH - scrollBarWidth);
		measure();
		const observerResize = new ResizeObserver(measure);
		observerResize.observe(element);
		return () => observerResize.disconnect();
	}, []);
	// the states by the clock, while the links are shown
	useEffect(() => { store.watch(); }, [store]);
	useEffect(() => { if (store.status === 'idle') void store.load(); }, [store, store.status]);
	// a question asked in a row is withdrawn by a pointer going down anywhere else, and by Escape
	// (a click in the table is the table's: it withdraws the question and does nothing else)
	const { confirm } = view;
	useEffect(() => {
		if (!confirm) return undefined;
		const onPointerDown = (event) => { if (!tableRef.current?.contains(event.target)) view.confirmSet(''); };
		const onKeyDown = (event) => {
			if (event.key !== 'Escape') return;
			event.preventDefault();
			view.confirmSet('');
		};
		document.addEventListener('pointerdown', onPointerDown, true);
		document.addEventListener('keydown', onKeyDown, true);
		return () => {
			document.removeEventListener('pointerdown', onPointerDown, true);
			document.removeEventListener('keydown', onKeyDown, true);
		};
	}, [view, confirm]);

	const { linkList } = store;
	const isFirstLoad = store.status === 'loading' || store.status === 'idle';
	const issueWhy = isFirstLoad ? w('the links are being read')
		: !store.describe ? w('the links could not be read: {message}', { message: store.message })
			: store.issueReason;
	const countText = isFirstLoad ? '' : linkList.length === 0 ? w('none yet') : w(linkList.length === 1 ? '{count} link, {active} active' : '{count} links, {active} active', { count: linkList.length, active: store.countActive });
	const countMax = Number(store.describe?.linkCountMax) || 0;
	// what the last change was told, then why no link can be issued now; neither: what a click does,
	// while there is a link to click
	const noteText = store.status === 'error' ? w('The links could not be read: {message}', { message: store.message })
		: [view.notice, issueWhy && !isFirstLoad && !view.isNoticeError ? w('{reason}.', { reason: capitalize(issueWhy) }) : ''].filter(Boolean).join(' ') || (linkList.length ? hintTextGet() : '');
	const isNoteError = store.status === 'error' || (Boolean(view.notice) && view.isNoticeError);

	const told = (result, done) => view.noticeSet(result.code === 0 ? done : capitalize(store.refusalTextOf(result)), result.code !== 0);
	const copy = (link) => {
		if (view.confirm) {
			view.confirmSet('');
			return;
		}
		if (store.stateOf(link) === 'revoked') {
			view.noticeSet(w('A revoked link opens nothing: its address is not copied (its details still show it).'), true);
			return;
		}
		const url = store.urlOf(link);
		if (!url) {
			view.noticeSet(w('This link has no address here: the page was given no way to build one.'), true);
			return;
		}
		if (view.notice) view.noticeSet('');
		void view.copy(`row:${link.linkId}`, url);
	};
	const revoke = async (link) => {
		view.confirmSet('');
		told(await store.revoke(link), w('Revoked: the link stopped working at once.'));
	};
	const remove = async (link) => {
		view.confirmSet('');
		told(await store.remove(link), w('Forgotten: the link is kept nowhere any more.'));
	};

	const menuLink = view.menu ? store.linkGet(view.menu.linkId) : null;
	const menuState = menuLink ? store.stateOf(menuLink) : '';
	const busyWhy = store.isBusy ? w('a change of the links is on its way') : '';
	const menuItemList = !menuLink ? [] : [
		docMenuEntryBuild('detail', Info, w('Details'), { title: w('its address, its token, its times and the history of its states') }),
		docMenuSeparatorBuild('rule'),
		docMenuEntryBuild('change', Pencil, w('Change…'), {
			reason: menuState === 'revoked' ? w('a revoked link is final: issue a new one') : busyWhy,
			title: menuState === 'expired' ? w('a new validity makes it active again') : w('what it gives, how long it is valid, its note'),
		}),
		docMenuEntryBuild('revoke', Unplug, w('Revoke'), { reason: menuState === 'revoked' ? w('it is revoked already') : busyWhy, title: w('it stops working at once, for good; asked first'), isDanger: true }),
		docMenuEntryBuild('remove', Trash2, w('Forget'), {
			reason: menuState === 'active' ? w('this link still works: revoke it first') : busyWhy,
			title: menuState === 'expired' ? w('it is kept nowhere any more, and cannot be made valid again; asked first') : w('it is kept nowhere any more'),
			isDanger: true,
		}),
	];
	const menuAct = {
		detail: () => view.detailOpen(menuLink.linkId),
		change: () => view.changeOpen(menuLink.linkId),
		revoke: () => view.confirmSet(`revoke:${menuLink.linkId}`),
		// a revoked link is final already: forgetting it loses nothing, and is not asked
		remove: () => (menuState === 'revoked' ? void remove(menuLink) : view.confirmSet(`remove:${menuLink.linkId}`)),
	};

	const noteWidth = tableWidth > 0 ? Math.max(NOTE_WIDTH_MIN, tableWidth - WIDTH.state - WIDTH.gives - WIDTH.ends - WIDTH.act - WIDTH.menu) : WIDTH.note;
	const columnList = [
		{ id: 'state', label: w('State'), width: WIDTH.state, minWidth: 84, render: (link) => <LinkState store={store} link={link} /> },
		{ id: 'gives', label: w('Gives'), width: WIDTH.gives, minWidth: 80, render: (link) => <LinkGives store={store} link={link} /> },
		{ id: 'ends', label: w('Ends'), width: WIDTH.ends, minWidth: 110, render: (link) => <LinkEnds store={store} link={link} /> },
		{ id: 'note', label: w('Note'), width: noteWidth, minWidth: 70, render: (link) => <span className={`doc-console-cell-text${link.note ? '' : ' is-muted'}`} title={link.note || w('no note')}>{link.note || '—'}</span> },
		{ id: 'act', label: '', width: WIDTH.act, minWidth: WIDTH.act, isFixed: true, align: 'right', render: (link) => <LinkAct store={store} link={link} onRevoke={revoke} onRemove={remove} /> },
	];

	return (
		<div className={`public-link-panel not-prose${isFill ? ' is-fill' : ''}${className ? ` ${className}` : ''}`}>
			<div className="doc-console-section">
				{title ? <span className="doc-console-section-title">{title}</span> : null}
				<span className="doc-console-section-says doc-console-grow" title={countMax ? w('at most {countMax} links that are not revoked are kept; {count} are now', { countMax, count: store.countKept }) : undefined}>
					{isFirstLoad ? <span className="doc-status"><LoaderCircle size={11} className="doc-spin" aria-hidden="true" />{w('Reading the links')}</span> : countText}
				</span>
				<button type="button" className="doc-button-icon is-panel" aria-label={w('Ask the service again')} title={store.isLoading ? w('the links are being read') : w('ask the service again')} disabled={store.isLoading} onClick={() => void store.load()}>
					<RefreshCw size={13} className={store.isLoading ? 'doc-spin' : ''} aria-hidden="true" />
				</button>
				<span title={issueWhy || w('a link opens {target} to anyone who has its address; it works the moment it is issued', { target: targetLabel })}>
					<button type="button" className="doc-button" data-primary disabled={Boolean(issueWhy)} onClick={view.issueOpen}>
						<Plus size={12} aria-hidden="true" />{w('Issue a link')}
					</button>
				</span>
			</div>
			{says ? <div className="doc-note public-link-says" title={says}>{says}</div> : null}
			<div className="doc-note public-link-note" role="status" title={noteText} {...(isNoteError ? { 'data-error': true } : {})}>{noteText}</div>
			{/* a click in the table that is not an answer to the question of a row withdraws it */}
			<div ref={tableRef} className="public-link-table" onClick={() => { if (view.confirm) view.confirmSet(''); }}>
				<DocTable
					tableId={tableId} columnList={columnList} rowList={linkList} rowIdGet={(link) => link.linkId} isFill={isFill}
					onRowClick={copy} onRowMenu={(link, point) => view.menuOpen(link.linkId, point)}
					emptyText={isFirstLoad ? '' : store.status === 'error' ? w('Nothing was read.') : w('No link yet. A public link opens {target} to anyone who has its address, without signing in.', { target: targetLabel })}
				/>
			</div>
			{view.menu && menuItemList.length ? (
				<DocMenu point={view.menu.point} itemList={menuItemList} minWidth={170} onClose={view.menuClose}
					onChoose={(id) => {
						view.menuClose();
						menuAct[id]?.();
					}} />
			) : null}
			<PublicLinkDialog store={store} targetLabel={targetLabel} permissionFixedList={permissionFixedList} durationSecDefault={durationSecDefault} />
			<PublicLinkDetail store={store} />
		</div>
	);
});

// the state of a link in one word; a turning mark while it is written
const LinkState = observer(function LinkState({ store, link }) {
	const state = store.stateOf(link);
	const isBusy = store.busyLinkId === link.linkId;
	return (
		<span className="doc-status" data-tone={PUBLIC_LINK_STATE_TONE[state]} title={stateTitleGet(state)}>
			<span className="public-link-mark">{isBusy ? <LoaderCircle size={11} className="doc-spin" aria-hidden="true" /> : <span className="doc-status-dot" aria-hidden="true" />}</span>
			<span>{w(PUBLIC_LINK_STATE_WORD[state])}</span>
		</span>
	);
});

// what it gives: the labels the service declares, what each says under the pointer
const LinkGives = observer(function LinkGives({ store, link }) {
	const permissionList = publicLinkPermissionListOf(link, store.describe);
	return (
		<span className="doc-console-cell-text" title={permissionList.map((one) => (one.says ? w('{label}: {says}', { label: one.label, says: one.says }) : one.label)).join('\n')}>
			{permissionList.map((one) => one.label).join(w(', ')) || '—'}
		</span>
	);
});

// when it ends, with its zone; no end; when it ended, or was revoked
const LinkEnds = observer(function LinkEnds({ store, link }) {
	const state = store.stateOf(link);
	if (state === 'revoked') {
		const time = publicLinkStateTimeOf(link, store.timeNow);
		return <span className="doc-console-cell-text is-muted" title={w('revoked: it opens nothing any more')}>{time ? w('revoked {time}', { time: timeTextDisplay(time) }) : w('revoked')}</span>;
	}
	if (state === 'expired') {
		return <span className="doc-console-cell-text public-link-ended" title={w('its time has passed: a new validity (Change…) makes it active again')}>{w('ended {time}', { time: timeTextDisplay(link.timeExpire) })}</span>;
	}
	if (!link.timeExpire) return <span className="doc-console-cell-text" title={w('valid until it is revoked')}>{w('no end')}</span>;
	return <span className="doc-console-cell-text" title={w('valid until then')}>{timeTextDisplay(link.timeExpire)}</span>;
});

// the slot at the end of a row, of one width: what a click on the row does, that it was done, or
// the question asked before the link is revoked (or, expired, forgotten)
const LinkAct = observer(function LinkAct({ store, link, onRevoke, onRemove }) {
	const { view } = store;
	const state = store.stateOf(link);
	const stop = (run) => (event) => {
		event.stopPropagation();
		run();
	};
	if (view.confirm === `revoke:${link.linkId}` || view.confirm === `remove:${link.linkId}`) {
		const isRevoke = view.confirm.startsWith('revoke:');
		return (
			<span className="public-link-act public-link-confirm" role="group" aria-label={isRevoke ? w('Revoke this link?') : w('Forget this link?')}>
				<button type="button" className="doc-button doc-console-danger" title={isRevoke ? w('the link stops working at once, for good') : w('the link is kept nowhere any more')} onClick={stop(() => void (isRevoke ? onRevoke(link) : onRemove(link)))}>{isRevoke ? w('Revoke') : w('Forget')}</button>
				<button type="button" className="doc-button" onClick={stop(() => view.confirmSet(''))}>{w('Cancel')}</button>
			</span>
		);
	}
	if (store.busyLinkId === link.linkId) return <span className="public-link-act">{store.busy === 'remove' ? w('Forgetting') : store.busy === 'revoke' ? w('Revoking') : w('Saving')}</span>;
	if (view.copiedKey === `row:${link.linkId}`) return <span className="public-link-act" data-copied><Check size={12} aria-hidden="true" />{w('Copied')}</span>;
	if (state === 'revoked') return <span className="public-link-act" title={w('a revoked link opens nothing: its address is not copied')}>—</span>;
	if (!store.urlOf(link)) return <span className="public-link-act" title={w('the page was given no way to build the address of a link')}>{w('no address')}</span>;
	return (
		<span className="public-link-act" title={state === 'expired' ? w('a click copies its address, which opens nothing until the link is made valid again') : w('a click copies its address')}>
			<Copy size={12} aria-hidden="true" />{w('Copy')}
		</span>
	);
});

// the room this browser keeps for a scroll bar beside rows that may scroll, as the table asks for
// it (a stable gutter); 0 where a scroll bar floats over what it scrolls
function scrollBarWidthGet() {
	const probe = document.createElement('div');
	probe.style.cssText = 'position:absolute;top:-999px;width:60px;height:60px;overflow-y:auto;scrollbar-gutter:stable;';
	document.body.appendChild(probe);
	const width = probe.offsetWidth - probe.clientWidth;
	probe.remove();
	return width;
}

function stateTitleGet(state) {
	if (state === 'active') return w('whoever has its address opens it');
	if (state === 'expired') return w('its time has passed: it opens nothing until it is given a new validity');
	return w('revoked by its owner: it opens nothing any more');
}

function capitalize(text) {
	return text ? text[0].toUpperCase() + text.slice(1) : text;
}
