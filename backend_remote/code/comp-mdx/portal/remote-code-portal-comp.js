import { createElement, Fragment } from 'react';
import { compDefine, compIconDefine } from '@wwf971/react-doc';
import { CodePortal } from './CodePortal.jsx';

// The portal of a code service (../../type.yaml: portalList of remote-code.service;
// main/doc_page_impl_portal.md): the console in the whole window, its place in the address.
const CodePortalIcon = compIconDefine(createElement(Fragment, null,
	createElement('circle', { cx: 6, cy: 6, r: 2.2 }),
	createElement('circle', { cx: 6, cy: 18, r: 2.2 }),
	createElement('circle', { cx: 18, cy: 9, r: 2.2 }),
	createElement('path', { d: 'M6 8.2v7.6M18 11.2c0 3.6-5 2.6-9.6 5.2' }),
));

export const RemoteCodePortalDefine = compDefine(CodePortal, {
	placementList: ['portal'],
	expose: {
		meta: {
			label: 'Code service: the portal',
			description: 'A code service as an app of its own in the whole window: repositories, commits, parses and libraries, every place an address.',
			isNotInDoc: true,
		},
		icon: CodePortalIcon,
		portal: { deviceList: ['browser', 'desktop'], switcherPlace: 'own' },
	},
});
