import { observer } from 'mobx-react-lite';
import { STATUS_LOADING, STATUS_RUNNING } from '../agent/AgentSession.js';
import { ChatBox } from './ChatBox.jsx';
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
//   data.session      the session (AgentSession)
//   data.boxStore     optional: the state of the box (ChatBoxStore), kept by whoever wants what is
//                     being written to outlive the panel
//   config            head: what stands over the list (a title, the name of the model);
//                     emptyText, modelLabelGet, isBranchOffered, toolList (the tools that draw their
//                     calls; absent: the session's): of the list (ChatMessageList.jsx);
//                     the rest is the box's: placeholder,
//                     referenceSourceList, commandList, tokenIdList, isDisabled, disabledReason,
//                     attachAccept, imageSizeMax, attachSizeMax, textSizeMax, isFocusedInitial,
//                     sourcePath (ChatBox.jsx)
//   onEvent           the events the panel does not answer itself
export const ChatPanel = observer(function ChatPanel({ data = {}, config = {}, onEvent }) {
	const session = data.session;
	if (!session) return null;
	const { head, emptyText, modelLabelGet, isBranchOffered, toolList, ...boxConfig } = config;
	const isLoading = session.status === STATUS_LOADING;
	const isReadOnly = session.isReadOnly === true;
	const boxEvent = (type, payload) => {
		if (type === 'submit') {
			void session.send(payload);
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
			<ChatMessageList data={{ session }} config={{ emptyText, referenceSourceList: config.referenceSourceList, modelLabelGet, isBranchOffered, toolList }} onEvent={onEvent} />
			<ChatBox
				data={{ store: data.boxStore }}
				config={{
					...boxConfig,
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
