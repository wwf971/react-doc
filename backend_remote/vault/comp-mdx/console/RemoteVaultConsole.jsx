import { RemoteConsoleBlock } from '../../../console/comp-mdx/kit/RemoteConsole.jsx';
import { VAULT_CONSOLE } from './VaultConsole.jsx';

// The console of a vault service as a block of a document: a box of one height, so walking its
// places moves nothing below it (param.height, in px; 560 when absent).
export function RemoteVaultConsole(props) {
	return <RemoteConsoleBlock spec={VAULT_CONSOLE} {...props} />;
}
