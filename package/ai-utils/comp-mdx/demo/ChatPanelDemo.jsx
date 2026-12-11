import { useState } from 'react';
import { observer } from 'mobx-react-lite';
import { BlockPopupSurface } from '../../../../main/comp-doc/popup/BlockPopupSurface.jsx';
import { AgentSession } from '../agent/AgentSession.js';
import { usageTextGet } from '../chat/chat-message.js';
import { ChatPanel } from '../chat/ChatPanel.jsx';
import { DEMO_SOURCE_LIST, demoModelCreate, demoReferenceResolve, demoToolListCreate } from './demo-model.js';
import './ChatPanelDemo.css';

// The demonstration of the chat panel: a block of a document holding a panel on a session of its
// own, whose model is a script (demo-model.js). Nothing leaves the page, and the conversation is
// kept in memory: gone when the block is.
//
//   <!--renderComp=ChatPanelDemo,height=34rem-->
//   ```text
//   (what a plain Markdown viewer shows)
//   ```
//
//   data.height       how high the block is (34rem); in the block popup it fills the popup
//   data.isDisabled   the box is not in use, and says why: how a box that cannot be typed in looks

const HEIGHT_DEFAULT = '34rem';

function sessionCreate() {
	const session = new AgentSession({
		complete: demoModelCreate(),
		toolList: demoToolListCreate(),
		systemText: 'You are the scripted model of a demonstration.',
		// what is true now, sent in front of what the person typed and never shown as typed
		contextTextGet: () => '[Demo: the reader is on the demo page]',
		request: { model: 'scripted' },
		referenceResolve: demoReferenceResolve,
	});
	return session;
}

export const ChatPanelDemo = observer(function ChatPanelDemo({ data = {}, config = {} }) {
	const [session] = useState(sessionCreate);
	const [commandList] = useState(() => [
		{ name: 'clear', label: 'Clear', description: 'empty the conversation', run: () => session.clear() },
	]);
	const isDisabled = data.isDisabled === true || data.isDisabled === 'true';
	const usageText = usageTextGet(session.usage);
	const head = (
		<div className="ai-chat-stage-head">
			<span className="ai-chat-stage-title">Scripted model</span>
			<span className="doc-note ai-chat-stage-note">the answers are written by a script of this page: nothing is sent anywhere</span>
			{usageText ? <span className="doc-note ai-chat-stage-usage" title="The token counts of this conversation, added up">{usageText}</span> : null}
		</div>
	);
	return (
		<BlockPopupSurface config={config} title="Chat panel: demonstration" className="ai-chat-stage not-prose">
			{({ isInPopup }) => (
				<div className="ai-chat-stage-frame" style={{ height: isInPopup ? '100%' : (data.height || HEIGHT_DEFAULT) }}>
					<ChatPanel
						data={{ session }}
						config={{
							head,
							placeholder: 'Write to the scripted model: try the words time, broken, think, long, fail',
							emptyText: 'Nothing was said yet. Type a message, paste a picture into it, drop a file on the box, type {{ to refer to something, or / for what can be done.',
							referenceSourceList: DEMO_SOURCE_LIST,
							commandList,
							tokenIdList: ['nav/link'],
							isDisabled,
							disabledReason: isDisabled ? 'This box is switched off by its block (isDisabled): a box that cannot be typed in says why' : '',
							sourcePath: config.sourcePath,
						}}
					/>
				</div>
			)}
		</BlockPopupSurface>
	);
});
