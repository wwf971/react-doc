import { compDefine } from '@wwf971/react-doc';
import { RemoteServiceConsole } from './RemoteServiceConsole.jsx';

// The mode of a backend service subsystem (../../type.yaml: remote-service.service): a mode of a frontend
// object, rendered by the entry component ObjectFrontend, never written as a block itself.
export const RemoteServiceConsoleDefine = compDefine(RemoteServiceConsole, {
	placementList: ['objectFrontend'],
	expose: {
		meta: {
			label: 'Backend service subsystem: console',
			description: 'The service templates an account may use at a backend service subsystem and the instances it holds of them, walked by their places: their settings, their apis, their health.',
			isNotInDoc: true,
		},
	},
});
