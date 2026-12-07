import { observer } from 'mobx-react-lite';
import { BookOpen } from 'lucide-react';
import { PortalSwitcher } from '@wwf971/react-doc';
import { RemoteConsolePortal } from '../../../console/comp-mdx/kit/RemoteConsole.jsx';
import { SERVICE_CONSOLE } from '../console/ServiceConsole.jsx';

// The portal Services of a backend service subsystem: the console (console/ServiceConsole.jsx) in the whole
// window. The place the reader is at is the address of the portal (?portal=…&at=/instance/{id}),
// so a place is a link, and Back and Forward are the browser's. The switcher of portals stands at
// the left of its bar, the way back to the documents at the right.
export const ServicePortal = observer(function ServicePortal({ config = {} }) {
	const portal = config.portal;
	return (
		<RemoteConsolePortal
			spec={SERVICE_CONSOLE}
			config={config}
			barLeading={portal?.isSwitcherOffered ? <PortalSwitcher /> : null}
			barTrailing={(
				<button type="button" className="doc-button" title="The documents of this doc page" onClick={() => portal?.docOpen()}>
					<BookOpen size={12} aria-hidden="true" /><span>Documents</span>
				</button>
			)}
		/>
	);
});
