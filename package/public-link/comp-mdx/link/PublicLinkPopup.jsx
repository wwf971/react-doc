import { useEffect } from 'react';
import { PanelPopup } from '../../../../main/comp-doc/popup/PanelPopup.jsx';
import './PublicLink.css';

// A dialog of the links (issuing or changing one, its details): the dialog of the page, mounted
// while it is open. It may stand over another dialog (the links opened by the Share button), so it
// takes Escape itself: this one closes, and the one under it stays.
//
//   panelId     the dialog, for the place and size the page keeps of it
//   className   the size it opens in (PublicLink.css)
export function PublicLinkPopup({ panelId, title, isOpen, onClose, className = '', children }) {
	useEffect(() => {
		if (!isOpen) return undefined;
		const onKeyDown = (event) => {
			if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
			// the dialogs of the page leave alone an Escape somebody took
			event.preventDefault();
			onClose?.();
		};
		document.addEventListener('keydown', onKeyDown, true);
		return () => document.removeEventListener('keydown', onKeyDown, true);
	}, [isOpen, onClose]);
	return (
		<PanelPopup panelId={panelId} title={title} isOpen={isOpen} onClose={onClose} className={className} bodyClassName="doc-console-popup-body">
			{isOpen ? children : null}
		</PanelPopup>
	);
}
