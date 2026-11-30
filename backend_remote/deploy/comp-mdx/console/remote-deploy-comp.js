import { compDefine } from '@wwf971/react-doc';
import { RemoteDeployConsole } from './RemoteDeployConsole.jsx';

// The mode of a deployment service (../../type.yaml: remote-deploy.service): a mode of a frontend
// object, rendered by the entry component ObjectFrontend, never written as a block itself.
export const RemoteDeployConsoleDefine = compDefine(RemoteDeployConsole, {
	placementList: ['objectFrontend'],
	expose: {
		meta: {
			label: 'Deployment service: console',
			description: 'The environments, deployments, builds, targets and addresses an account holds at a deployment service, walked by their places, with the actions on them.',
			isNotInDoc: true,
		},
	},
});
