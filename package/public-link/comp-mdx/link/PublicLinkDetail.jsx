import { observer } from 'mobx-react-lite';
import { Check, Copy } from '../../../../main/frontend/UICommon.js';
import { DocTable } from '../../../../main/comp-doc/kit/DocTable.jsx';
import { timeTextDisplay } from '../../../../main/frontend/src/lib/time-text.js';
import { PUBLIC_LINK_STATE_TONE, PUBLIC_LINK_STATE_WORD, PUBLIC_LINK_WHY_WORD, publicLinkPermissionListOf } from './public-link.js';
import { PublicLinkPopup } from './PublicLinkPopup.jsx';
import { publicLinkWord as w } from '../word/public-link-word.js';
import './PublicLink.css';

// The details of one public link, in a dialog (../../doc/README.md#the-details): its address and
// its token (each copied by the button after it), what it gives, when it ends, its note, when it
// was issued and last changed, and the history of its states as a table, the latest first. It
// opens by the view of the store (the panel draws one): store.view.detailOpen(linkId).
//
//   store   the links of the target (PublicLinkStore.js)

export const PublicLinkDetail = observer(function PublicLinkDetail({ store }) {
	const { view } = store;
	const isOpen = view.dialog?.kind === 'detail';
	const link = isOpen ? store.linkGet(view.dialog.linkId) : null;
	return (
		<PublicLinkPopup panelId="publicLinkDetail" title={w('Public link')} isOpen={isOpen} onClose={view.dialogClose} className="public-link-popup-detail">
			{isOpen && link ? <DetailBody store={store} link={link} /> : null}
			{isOpen && !link ? <div className="doc-note">{w('This link is not there any more.')}</div> : null}
		</PublicLinkPopup>
	);
});

// the history is as high as its rows, up to this many; a longer one scrolls inside
const HISTORY_ROW_COUNT_MAX = 4;
// the columns of the history: read when they are drawn, in the language shown then. a reason the
// package does not know is drawn as the service wrote it
const historyColumnListGet = () => [
	{ id: 'state', label: w('State'), width: 110, minWidth: 84, render: (row) => <StateChip state={row.state} /> },
	{ id: 'time', label: w('Since'), width: 200, minWidth: 120, render: (row) => <span className="doc-console-cell-text">{timeTextDisplay(row.time, { part: 'second' }) || '—'}</span> },
	{ id: 'why', label: w('Why'), width: 170, minWidth: 80, render: (row) => <span className="doc-console-cell-text is-muted">{PUBLIC_LINK_WHY_WORD[row.why] ? w(PUBLIC_LINK_WHY_WORD[row.why]) : row.why ?? ''}</span> },
];

const DetailBody = observer(function DetailBody({ store, link }) {
	const state = store.stateOf(link);
	const url = store.urlOf(link);
	const permissionList = publicLinkPermissionListOf(link, store.describe);
	// the latest first: the first row is the state the link is in
	const historyList = store.historyOf(link).map((one, index) => ({ ...one, id: String(index) })).reverse();
	return (
		<div className="doc-console-detail public-link-detail">
			<div className="doc-console-detail-head">
				<StateChip state={state} />
				<span className="doc-console-section-says doc-console-grow">{stateSaysGet(state)}</span>
			</div>
			<div className="doc-fact-grid is-single">
				<FactCopy store={store} label={w('Address')} copyLabel={w('Copy the address')} copyTitle={w('copy the address')} copyKey="detail:url" text={url} emptyText={w('none: the page was given no way to build one')} />
				<FactCopy store={store} label={w('Token')} copyLabel={w('Copy the token')} copyTitle={w('copy the token')} copyKey="detail:token" text={link.token} emptyText="—" />
				{link.key ? <FactCopy store={store} label={w('Key')} copyLabel={w('Copy the key')} copyTitle={w('copy the key')} copyKey="detail:key" text={link.key} emptyText="—" /> : null}
				<Fact label={w('Gives')} title={permissionList.map((one) => (one.says ? w('{label}: {says}', { label: one.label, says: one.says }) : one.label)).join('\n')}>{permissionList.map((one) => one.label).join(w(', ')) || '—'}</Fact>
				<Fact label={state === 'expired' ? w('Ended') : w('Ends')}>{link.timeExpire ? timeTextDisplay(link.timeExpire, { part: 'second' }) : w('no end')}</Fact>
				<Fact label={w('Note')} title={link.note}>{link.note || '—'}</Fact>
				<Fact label={w('Issued')}>{timeTextDisplay(link.timeCreated, { part: 'second' }) || '—'}</Fact>
				<Fact label={w('Changed')}>{timeTextDisplay(link.timeChanged, { part: 'second' }) || '—'}</Fact>
				<Fact label={w('Id')}>{link.linkId}</Fact>
			</div>
			<div className="doc-console-section">
				<span className="doc-console-section-title">{w('History of its states')}</span>
				<span className="doc-console-section-says">{w('the latest first')}</span>
			</div>
			<DocTable tableId="public-link-history" columnList={historyColumnListGet()} rowList={historyList} rowCountMax={HISTORY_ROW_COUNT_MAX} />
		</div>
	);
});

const StateChip = observer(function StateChip({ state }) {
	return (
		<span className="doc-status" data-tone={PUBLIC_LINK_STATE_TONE[state] ?? 'plain'}>
			<span className="public-link-mark"><span className="doc-status-dot" aria-hidden="true" /></span>
			<span>{PUBLIC_LINK_STATE_WORD[state] ? w(PUBLIC_LINK_STATE_WORD[state]) : state}</span>
		</span>
	);
});

// a label and its value, the value at the right of its row
function Fact({ label, title, children }) {
	return (
		<div className="doc-fact" title={title || undefined}>
			<span className="doc-fact-label">{label}</span>
			<span className="doc-fact-value">{children}</span>
		</div>
	);
}

// a value with the button copying it after it; the button says for a moment that it copied
//   copyLabel, copyTitle   what the button does, as its name and under the pointer ("Copy the address")
const FactCopy = observer(function FactCopy({ store, label, copyLabel, copyTitle, copyKey, text, emptyText }) {
	const { view } = store;
	const isCopied = view.copiedKey === copyKey;
	return (
		<div className="doc-fact">
			<span className="doc-fact-label">{label}</span>
			<span className="doc-fact-value public-link-fact-copy">
				<span title={text || undefined}>{text || emptyText}</span>
				<button type="button" className="doc-button-icon" aria-label={copyLabel} title={!text ? w('there is nothing to copy') : isCopied ? w('copied') : copyTitle} disabled={!text} onClick={() => void view.copy(copyKey, text)}>
					{isCopied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
				</button>
			</span>
		</div>
	);
});

function stateSaysGet(state) {
	if (state === 'active') return w('whoever has its address opens it, without signing in');
	if (state === 'expired') return w('its time has passed: it opens nothing until it is given a new validity');
	return w('revoked by its owner: it opens nothing any more');
}
