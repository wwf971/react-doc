import { RemoteConsoleBlock } from '../../../console/comp-mdx/kit/RemoteConsole.jsx';
import { DEPLOY_CONSOLE } from './DeployConsole.jsx';

// The console of a deployment service as a block of a document: a box of one height, so walking
// its places moves nothing below it (param.height, in px; 560 when absent).
export function RemoteDeployConsole(props) {
	return <RemoteConsoleBlock spec={DEPLOY_CONSOLE} {...props} />;
}
