import { useEffect, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { FileText } from '../../../../main/frontend/UICommon.js';
import { publicLinkApiMemoryCreate } from '../link/public-link-api-memory.js';
import { PublicLinkButton } from '../link/PublicLinkButton.jsx';
import { PublicLinkPanel } from '../link/PublicLinkPanel.jsx';
import { PublicLinkStore } from '../link/PublicLinkStore.js';
import './PublicLinkDemo.css';

// The demonstration of the public links: a block of a document holding the links of a made-up
// document, over the link api that keeps its links in memory (../link/public-link-api-memory.js).
// Nothing leaves the page, and what is issued here is gone when the block is.
//
//   <!--renderComp=PublicLinkDemo-->            the panel of the links, as an app shows it in a place
//   <!--renderComp=PublicLinkDemo,view=button-->  the bar of an app with the Share button; the panel
//                                                 opens in a dialog
//
//   data.view   panel (default) | button

const TARGET = { documentId: 'field-notes' };
const TARGET_LABEL = 'this document';
// what a link of the demonstration may give; the first is given by every link
const PERMISSION_LIST = [
	{ id: 'read', label: 'Read', says: 'the document is shown' },
	{ id: 'comment', label: 'Comment', says: 'comments are added to it' },
	{ id: 'edit', label: 'Edit', says: 'its text is changed' },
];
const PERMISSION_FIXED_LIST = [{ id: 'read', why: 'a link always shows the document' }];
const HOUR_MS = 3600 * 1000;
const DAY_MS = 24 * HOUR_MS;

// the api and the store of one block. view panel: four links are there already, one in each state
// (issued days ago: rows as an app keeping its links itself hands them back); view button: none yet
function demoCreate(view) {
	const timeNow = Date.now();
	const row = (linkId, token, patch) => ({
		linkId, token, target: TARGET, permissionList: ['read'], note: '', timeExpireMs: 0,
		stateHistory: [{ state: 'active', time: patch.timeCreatedMs, why: 'issued' }], timeChangedMs: patch.timeCreatedMs, ...patch,
	});
	const rowList = view === 'button' ? [] : [
		row('7k2m9x4qa1cd', 'r8w2k5n0q3t7y1u6i9o4p2a5', {
			timeCreatedMs: timeNow - 5 * DAY_MS, timeChangedMs: timeNow - 4 * DAY_MS, note: 'posted in the wrong channel',
			stateHistory: [{ state: 'active', time: timeNow - 5 * DAY_MS, why: 'issued' }, { state: 'revoked', time: timeNow - 4 * DAY_MS, why: 'revoked' }],
		}),
		row('8d4f1s6hb2ce', 'm3x7c1v9b5n2z8l4k6j0h3g5', { timeCreatedMs: timeNow - 3 * DAY_MS, note: 'the reading group' }),
		// its time has passed, and nothing wrote that yet: the page says it by the clock
		row('9g5h2j7kc3df', 'f6d2s8a4p0o5i1u7y3t9r2e4', { timeCreatedMs: timeNow - 2 * DAY_MS, timeExpireMs: timeNow - DAY_MS, note: 'a look before the meeting' }),
		row('a1j6k3l8d4eg', 'q1w5e9r3t7y2u6i0o4p8a2s6', { timeCreatedMs: timeNow - DAY_MS, timeExpireMs: timeNow + 6 * DAY_MS, permissionList: ['read', 'comment'], note: 'the two reviewers' }),
	];
	const api = publicLinkApiMemoryCreate({
		permissionList: PERMISSION_LIST, rowList, linkCountMax: 5, delayMs: 250,
		// a minute, to see a link end by the clock without waiting an hour
		durationSec: { min: 60, max: 30 * 86400, offerList: [60, 3600, 86400, 604800] },
	});
	const store = new PublicLinkStore({ api, target: TARGET, urlBuild: (link) => `https://example.org/open?link=${link.key ?? link.token}` });
	return { api, store };
}

export const PublicLinkDemo = observer(function PublicLinkDemo({ data = {} }) {
	const view = data.view === 'button' ? 'button' : 'panel';
	const [demo] = useState(() => demoCreate(view));
	const { store } = demo;
	useEffect(() => () => store.dispose(), [store]);
	return (
		<div className="public-link-demo not-prose">
			<div className="public-link-demo-bar">
				<FileText size={14} aria-hidden="true" />
				<span className="public-link-demo-title">Field notes</span>
				<span className="doc-note public-link-demo-says">a made-up document: its links are kept in this page, and nothing is sent anywhere</span>
				{view === 'button' ? <PublicLinkButton store={store} targetLabel={TARGET_LABEL} panelTitle="Public links: Field notes" permissionFixedList={PERMISSION_FIXED_LIST} /> : null}
			</div>
			{view === 'panel' ? (
				<div className="public-link-demo-body">
					<PublicLinkPanel store={store} targetLabel={TARGET_LABEL} permissionFixedList={PERMISSION_FIXED_LIST} tableId="public-link-demo" />
				</div>
			) : null}
		</div>
	);
});
