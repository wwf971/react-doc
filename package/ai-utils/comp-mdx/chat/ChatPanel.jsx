import { useState } from 'react';
import { observer } from 'mobx-react-lite';
import { STATUS_LOADING, STATUS_RUNNING } from '../agent/AgentSession.js';
import { ChatBox } from './ChatBox.jsx';
import { ChatContextRing } from './ChatContext.jsx';
import { ChatMessageList } from './ChatMessageList.jsx';
import { aiWord as w } from '../word/ai-word.js';
import './Chat.css';

// The chat panel: the message list and the chat box of one session, together
// (../../doc/README.md#the-panel). It fills the height of the place it is given: an optional head,
// the list taking the room that is left, the box under it.
//
// What the box hands is sent to the session, and Stop stops its turn: whoever places the panel
// gives a session and nothing more. Any other event of its parts is passed up.
//
// A MESSAGE SENT IS DRAWN AT ONCE. A session keeps the pictures and files of a message before the
// message stands in its log (a service puts them in a bucket: a while), so the list draws what the
// box handed meanwhile, as the message it will be, its pictures from the page; it goes when the
// message stands in the log (or the sending failed: why is said at the end of the list).
//
//   data.session      the session (AgentSession)
//   data.boxStore     optional: the state of the box (ChatBoxStore), kept by whoever wants what is
//                     being written to outlive the panel
//   config            head: what stands over the list (a title, the name of the model);
//                     emptyText, modelLabelGet, isBranchOffered, toolList (the tools that draw their
//                     calls; absent: the session's), assetView (how the assets of a message are
//                     shown, fixed: no switch): of the list (ChatMessageList.jsx);
//                     contextWindow (the most tokens the model reads at once), contextModelLabel,
//                     isContextShown (false: no ring): the ring of the context the conversation fills,
//                     in the foot of the box (ChatContext.jsx);
//                     the rest is the box's: placeholder,
//                     referenceSourceList, commandList, tokenIdList, isDisabled, disabledReason,
//                     attachAccept, imageSizeMax, attachSizeMax, textSizeMax, isFocusedInitial,
//                     sourcePath (ChatBox.jsx)
//   onEvent           the events the panel does not answer itself
export const ChatPanel = observer(function ChatPanel({ data = {}, config = {}, onEvent }) {
	const session = data.session;
	// the message being sent: { hand, personCount: the messages of the person in the log when it was sent }
	const [pending, pendingSet] = useState(null);
	if (!session) return null;
	const { head, emptyText, modelLabelGet, isBranchOffered, toolList, assetView, contextWindow, contextModelLabel, isContextShown, ...boxConfig } = config;
	const isLoading = session.status === STATUS_LOADING;
	const isReadOnly = session.isReadOnly === true;
	const personCount = session.entryList.filter((entry) => entry.message?.role === 'user').length;
	// drawn until the message stands in the log (one more message of the person), or the sending ended
	const pendingShown = pending && pending.session === session && personCount <= pending.personCount ? pending : null;
	const boxEvent = (type, payload) => {
		if (type === 'submit') {
			const sending = { hand: payload, personCount, session };
			pendingSet(sending);
			void Promise.resolve(session.send(payload)).finally(() => pendingSet((before) => (before === sending ? null : before)));
			return undefined;
		}
		if (type === 'stop') {
			session.stop();
			return undefined;
		}
		return onEvent?.(type, payload);
	};
	return (
		<div className="ai-chat-panel not-prose">
			{head ? <div className="ai-chat-panel-head">{head}</div> : null}
			<ChatMessageList data={{ session, pending: pendingShown }} config={{ emptyText, referenceSourceList: config.referenceSourceList, modelLabelGet, isBranchOffered, toolList, assetView }} onEvent={onEvent} />
			<ChatBox
				data={{ store: data.boxStore }}
				config={{
					...boxConfig,
					// how much of what the model reads at once the conversation fills: a ring before the send control
					footExtra: isContextShown === false ? null : <ChatContextRing data={{ session }} config={{ contextWindow, modelLabel: contextModelLabel }} />,
					isRunning: session.status === STATUS_RUNNING,
					// a conversation that is only read here takes no message, whatever else is ready
					isDisabled: boxConfig.isDisabled === true || isLoading || isReadOnly,
					disabledReason: isReadOnly ? w('This conversation is only read here: nothing can be said in it') : boxConfig.isDisabled === true ? boxConfig.disabledReason : isLoading ? w('The conversation is being read') : '',
				}}
				onEvent={boxEvent}
			/>
		</div>
	);
});
