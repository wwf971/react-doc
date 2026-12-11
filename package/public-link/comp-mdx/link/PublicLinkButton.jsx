import { useEffect } from 'react';
import { observer } from 'mobx-react-lite';
import { Globe } from '../../../../main/frontend/UICommon.js';
import { PanelPopup } from '../../../../main/comp-doc/popup/PanelPopup.jsx';
import { PublicLinkPanel } from './PublicLinkPanel.jsx';
import { publicLinkWord as w } from '../word/public-link-word.js';
import './PublicLink.css';

// The button of the public links for the bar of an app (../../doc/README.md#the-button): "Share",
// with how many links of the target work now on it, opening the panel of the links in a dialog.
//
//   store                 the links of the target (PublicLinkStore.js). The button asks for them
//                         when nobody has, so its count is there before the dialog is opened
//   label                 its word ("Share", in the language shown)
//   panelTitle            the title of the dialog ("Public links", in the language shown)
//   disabledReason        why the links cannot be opened now ('' when they can): the button is
//                         greyed out and says it
//   targetLabel, permissionFixedList, durationSecDefault, says   handed to the panel (PublicLinkPanel.jsx)

export const PublicLinkButton = observer(function PublicLinkButton({
	store, label = w('Share'), panelTitle = w('Public links'), disabledReason = '', targetLabel = w('this'), permissionFixedList = [], durationSecDefault = 0, says = '', className = '',
}) {
	const { view } = store;
	useEffect(() => { store.watch(); }, [store]);
	useEffect(() => { if (store.status === 'idle') void store.load(); }, [store, store.status]);
	const count = store.countActive;
	const countSays = w(count === 0 ? 'public links of {target}: none works now' : count === 1 ? 'public links of {target}: {count} works now' : 'public links of {target}: {count} work now', { target: targetLabel, count });
	return (
		<>
			<span title={disabledReason || countSays}>
				<button type="button" className={`doc-button public-link-button${className ? ` ${className}` : ''}`} aria-haspopup="dialog" disabled={Boolean(disabledReason)} onClick={view.panelOpen}>
					<Globe size={12} aria-hidden="true" /><span>{label}</span>
					{count > 0 ? <span className="public-link-button-count" aria-label={w('{count} active', { count })}>{count}</span> : null}
				</button>
			</span>
			<PanelPopup panelId="publicLinkPanel" title={panelTitle} isOpen={view.isPanelOpen} onClose={view.panelClose} className="doc-console-popup is-wide" bodyClassName="doc-console-popup-body">
				{view.isPanelOpen ? (
					<PublicLinkPanel store={store} title="" targetLabel={targetLabel} permissionFixedList={permissionFixedList} durationSecDefault={durationSecDefault} says={says} isFill tableId="public-link-dialog" />
				) : null}
			</PanelPopup>
		</>
	);
});
