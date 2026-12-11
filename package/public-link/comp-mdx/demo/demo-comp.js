import { compDefine } from '../../../../main/comp-doc/registry/comp-registry.js';
import { PublicLinkDemo } from './PublicLinkDemo.jsx';

// The demonstration of the public links, as a block of a document (../../doc/demo.md). It keeps
// nothing in its block, so nothing of it is edited from the page.
export const publicLinkDemoDefine = compDefine(PublicLinkDemo, {
	placementList: ['commentBlock'],
	expose: {
		meta: {
			label: 'Public links: demonstration',
			description: 'The public links of a made-up document, over a link api kept in the page: issuing a link, copying its address, changing it, revoking it, its details and the history of its states.',
			isReadOnly: true,
		},
	},
});
