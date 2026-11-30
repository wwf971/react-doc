import { observer } from 'mobx-react-lite';
import { BookOpen } from 'lucide-react';
import { PortalSwitcher } from '@wwf971/react-doc';
import { RemoteConsolePortal } from '../../../console/comp-mdx/kit/RemoteConsole.jsx';
import { DEPLOY_CONSOLE } from '../console/DeployConsole.jsx';

// The portal Deploy of a deployment service: the console (console/DeployConsole.jsx) in the whole
// window. The place the reader is at is the address of the portal (config.portal.at), so a
// deployment, a target, a build and a folder of its bundle are links, and Back and Forward are
// the browser's. The standard switcher of portals stands at the left of its bar; the documents of
// the page (where an account turns its authenticator app on) are one click away at the right.
export const DeployPortal = observer(function DeployPortal({ config = {} }) {
	const portal = config.portal;
	return (
		<RemoteConsolePortal
			spec={DEPLOY_CONSOLE}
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
