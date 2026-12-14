import { useEffect } from 'react';
import { observer } from 'mobx-react-lite';
import { ChatPanel } from '../chat/ChatPanel.jsx';
import { ConversationControl } from '../conversation/ConversationControl.jsx';
import { AgentServiceBar } from './AgentServiceBar.jsx';
import './AgentService.css';

// The assistant panel (../../doc/README.md#the-assistant-panel): a chat panel on a session of a
// service that asks a model, with the bar of that service as its head. Whoever places it gives
// the store of the service and, once that is ready, a session made of it; the panel reaches the
// service as it is drawn, and while no message can be sent its box is not in use and says why
// (the service is being reached, it was not reached, the model chosen needs a key).
//
//   data.store      the store of the service (AgentServiceStore)
//   data.session    a session of its harness (store.sessionCreate(option)): the host makes it once
//                   the store is ready. without one the panel is the bar alone, which says why
//                   nothing can be said yet
//   data.conversations   optional: the conversations of the assistant (ConversationListStore of
//                   ../conversation/): its control stands in the head, on a row of its own, and the
//                   session drawn is that of the conversation open (data.session then need not be given)
//   data.boxStore   optional: the state of the chat box, kept by the host (ChatPanel)
//   config          title: at the left of the bar; headTrailing: what stands at the right end of its
//                   first row (where the panel stands, the way out of it: AssistantPlaceControl of a
//                   dock); headExtra: what stands after the key (what the assistant asks about first:
//                   AgentConfirmControl); the rest is the chat panel's: emptyText,
//                   placeholder, referenceSourceList, commandList, tokenIdList, attachAccept,
//                   isBranchOffered, … An answer is tagged with the model that wrote it, by the
//                   name the service gives the model
//   onEvent         the events of the bar (modelChange, keyChange) and those the chat panel passes
//                   up (branchRequest, …)
export const AssistantPanel = observer(function AssistantPanel({ data = {}, config = {}, onEvent }) {
	const { store, conversations } = data;
	const session = data.session ?? conversations?.session ?? null;
	// reached once, when the panel is drawn (a store already reaching, or reached, asks nothing again)
	useEffect(() => {
		void store?.connect();
	}, [store]);
	if (!store) return null;
	const { title, headTrailing, headExtra, ...panelConfig } = config;
	const reason = store.unreadyReason;
	const head = (
		<>
			<AgentServiceBar data={{ store }} config={{ title, trailing: headTrailing, extra: headExtra }} onEvent={onEvent} />
			{conversations ? <ConversationControl data={{ store: conversations }} onEvent={onEvent} /> : null}
		</>
	);
	// no session yet: the bar alone, which says why (the service is being reached, or was not)
	if (!session) {
		return (
			<div className="ai-chat-panel not-prose">
				<div className="ai-chat-panel-head">{head}</div>
			</div>
		);
	}
	return (
		<ChatPanel
			data={{ session, boxStore: data.boxStore }}
			config={{
				...panelConfig,
				head,
				modelLabelGet: (id) => store.modelList.find((model) => model.id === id)?.label ?? '',
				// what the model chosen reads at once, as the service lists it: the ring of the context
				contextWindow: store.modelSelected?.contextWindow ?? 0,
				contextModelLabel: store.modelSelected?.label ?? '',
				isDisabled: reason !== '' || panelConfig.isDisabled === true,
				disabledReason: reason || panelConfig.disabledReason,
			}}
			onEvent={onEvent}
		/>
	);
});
