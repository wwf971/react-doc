import { observer } from 'mobx-react-lite';
import { BookOpen } from 'lucide-react';
import { PortalSwitcher } from '@wwf971/react-doc';
import { RemoteConsolePortal } from '../../../console/comp-mdx/kit/RemoteConsole.jsx';
import { CODE_CONSOLE } from '../console/CodeConsole.jsx';

// The portal Code of a code service: the console (console/CodeConsole.jsx) in the whole window.
// The place the reader is at is the address of the portal (config.portal.at), so a repository, a
// folder of a commit, the components of a parse and a library are links, and Back and Forward are
// the browser's. The standard switcher of portals stands at the left of its bar; the documents of
// the page (where an account turns its authenticator app on) are one click away at the right.
export const CodePortal = observer(function CodePortal({ config = {} }) {
	const portal = config.portal;
	return (
		<RemoteConsolePortal
			spec={CODE_CONSOLE}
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
