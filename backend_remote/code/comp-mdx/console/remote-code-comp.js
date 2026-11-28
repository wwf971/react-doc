import { compDefine } from '@wwf971/react-doc';
import { RemoteCodeConsole } from './RemoteCodeConsole.jsx';

// The mode of a code service (../../type.yaml: remote-code.service): a mode of a frontend object,
// rendered by the entry component ObjectFrontend, never written as a block itself.
export const RemoteCodeConsoleDefine = compDefine(RemoteCodeConsole, {
	placementList: ['objectFrontend'],
	expose: {
		meta: {
			label: 'Code service: console',
			description: 'The repositories, commits, parses and libraries an account holds at a code service, walked by their places, with the actions on them.',
			isNotInDoc: true,
		},
	},
});
