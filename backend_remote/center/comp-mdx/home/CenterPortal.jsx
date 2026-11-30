import { observer } from 'mobx-react-lite';
import { BookOpen } from 'lucide-react';
import { PortalSwitcher } from '@wwf971/react-doc';
import { CenterHome } from './CenterHome.jsx';

// The portal Home of a management center: its home (CenterHome.jsx) in the whole window, the page
// a deployment opens with. The standard switcher of portals stands at the left of its bar (the
// services are portals of the same page), the documents of the page one click away at the right.
export const CenterPortal = observer(function CenterPortal({ config = {} }) {
	const portal = config.portal;
	const center = config.objectFrontend;
	if (!portal || !center) return <p className="doc-error">This component is the portal of a management center.</p>;
	return (
		<div className="doc-console-portal remote-center-portal" data-device={portal.device}>
			<div className="doc-console not-prose">
				<div className="doc-console-bar">
					{portal.isSwitcherOffered ? <PortalSwitcher /> : null}
					<span className="remote-center-bar-fill" />
					<button type="button" className="doc-button" title="The documents of this doc page" onClick={() => portal.docOpen()}>
						<BookOpen size={12} aria-hidden="true" /><span>Documents</span>
					</button>
				</div>
				<div className="doc-console-body remote-center-body">
					<CenterHome center={center} onDocOpen={(target) => portal.docOpen(target || undefined)} />
				</div>
			</div>
		</div>
	);
});

// the same home as a block of a document
export function RemoteCenterHome({ config = {} }) {
	const center = config.objectFrontend;
	if (!center) return <p className="doc-error">This component is a mode of a management center (ObjectFrontend).</p>;
	return <div className="doc-console not-prose remote-center-block-frame"><CenterHome center={center} /></div>;
}
