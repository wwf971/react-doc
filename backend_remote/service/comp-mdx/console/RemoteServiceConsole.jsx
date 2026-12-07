import { RemoteConsoleBlock } from '../../../console/comp-mdx/kit/RemoteConsole.jsx';
import { SERVICE_CONSOLE } from './ServiceConsole.jsx';

// The console of a backend service subsystem as a block of a document: a box of one height, so walking its
// places moves nothing below it (param.height, in px; 560 when absent).
export function RemoteServiceConsole(props) {
	return <RemoteConsoleBlock spec={SERVICE_CONSOLE} {...props} />;
}
