import { RemoteConsoleBlock } from '../../../console/comp-mdx/kit/RemoteConsole.jsx';
import { CODE_CONSOLE } from './CodeConsole.jsx';

// The console of a code service as a block of a document: a box of one height, so walking its
// places moves nothing below it (param.height, in px; 560 when absent).
export function RemoteCodeConsole(props) {
	return <RemoteConsoleBlock spec={CODE_CONSOLE} {...props} />;
}
