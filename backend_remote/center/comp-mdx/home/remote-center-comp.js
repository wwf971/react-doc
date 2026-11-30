import { compDefine } from '@wwf971/react-doc';
import { CenterPortal, RemoteCenterHome } from './CenterPortal.jsx';

// The home of a management center (../../type.yaml: remote-center.center): a mode of the frontend
// object, rendered by the entry component ObjectFrontend, and the portal that shows the same in the
// whole window (main/doc_page_impl_portal.md).
export const RemoteCenterHomeDefine = compDefine(RemoteCenterHome, {
	placementList: ['objectFrontend'],
	expose: {
		meta: {
			label: 'Management center: home',
			description: 'The way in to the remote backend (sign in, register) and what the account signed in keeps at each service.',
			isNotInDoc: true,
		},
	},
});

export const RemoteCenterPortalDefine = compDefine(CenterPortal, {
	placementList: ['portal'],
	expose: {
		meta: {
			label: 'Management center: the portal',
			description: 'The home of a management center in the whole window: the page a deployment of the remote backend opens with.',
			isNotInDoc: true,
		},
		portal: { deviceList: ['browser', 'desktop', 'mobile'], switcherPlace: 'own' },
	},
});
