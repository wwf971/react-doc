import { compDefine } from '../../../../main/comp-doc/registry/comp-registry.js';
import { AssistantPanelDemo } from './AssistantPanelDemo.jsx';
import { ChatPanelDemo } from './ChatPanelDemo.jsx';

// The demonstrations of the package, as blocks of a document (../../doc/demo.md). They keep
// nothing in their block, so nothing of them is edited from the page.
export const chatPanelDemoDefine = compDefine(ChatPanelDemo, {
	placementList: ['commentBlock'],
	expose: {
		meta: {
			label: 'Chat panel: demonstration',
			description: 'A chat panel whose model answers by a script: typing, referring to things, the slash, an asset in the line and over the box, an answer as it is written, a tool, a failure.',
			isReadOnly: true,
		},
	},
});

export const assistantPanelDemoDefine = compDefine(AssistantPanelDemo, {
	placementList: ['commentBlock'],
	expose: {
		meta: {
			label: 'Assistant panel: demonstration',
			description: 'The assistant panel on a scripted service: the service reached or not, the model chosen, a key of one\'s own pasted, kept and forgotten.',
			isReadOnly: true,
		},
	},
});
