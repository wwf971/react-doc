import { observer } from 'mobx-react-lite';
import { CodeConsole } from './CodeConsole.jsx';

// The console of a code service as a block of a document: a box of one height, so walking its
// places moves nothing below it (param.height, in px; 560 when absent).
const HEIGHT_DEFAULT = 560;
const HEIGHT_MIN = 320;

export const RemoteCodeConsole = observer(function RemoteCodeConsole({ data = {}, config = {} }) {
	const service = config.objectFrontend;
	if (!service) return <p className="doc-error">RemoteCodeConsole is a mode of a code service (ObjectFrontend).</p>;
	const height = Math.max(HEIGHT_MIN, Number(data.param?.height) || HEIGHT_DEFAULT);
	return (
		<div className="remote-code-block" style={{ height }}>
			<CodeConsole service={service} config={config} />
		</div>
	);
});
