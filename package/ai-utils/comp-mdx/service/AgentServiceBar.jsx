import { observer } from 'mobx-react-lite';
import { LoaderCircle } from '../../../../main/frontend/UICommon.js';
import { AGENT_SERVICE_STATUS_CONNECTING, AGENT_SERVICE_STATUS_IDLE, AGENT_SERVICE_STATUS_READY } from './AgentServiceStore.js';
import { AGENT_CONNECT_ACTION_RELOAD, agentConnectActionGet } from './agent-service-view.js';
import { AgentKeyControl } from './AgentKeyControl.jsx';
import { AgentModelSelect } from './AgentModelSelect.jsx';
import { aiWord as w } from '../word/ai-word.js';
import './AgentService.css';

// The bar of a service that asks a model (../../doc/README.md#the-bar-of-a-service): one row
// saying how a page stands to the service, and holding what the person decides of it. It fits
// the head of a chat panel, and wraps into more rows where the panel is narrow; every group of it
// is as high as the highest control, so a row is as high whatever it holds.
//
//   while it is reached     a quiet line saying so
//   not reached             why, in words, and Try again; where the module of the service did not
//                           load, Reload the page instead (a browser never asks again for a module
//                           that failed, as long as the page is open)
//   reached                 the model asked, chosen from those the service lists (AgentModelSelect),
//                           and the key it is asked with (AgentKeyControl): one button saying where
//                           the key comes from (the default, this browser, a key kept at the
//                           service, a shared key group), its menu the choices for the provider of
//                           the model and Manage keys… (every key, in a dialog). a model the service
//                           asks itself shows the button of the dialog alone
//
// A key is never put into a title, a label or a log: a field of a key is a password field, and what
// is shown of a key is its two ends.
//
//   data.store     the store of the service (AgentServiceStore)
//   config.title   what stands at the left of the row (the name of the assistant)
//   config.trailing   what stands at the right end of the first row, after the title (where the
//                  panel stands, the way out of it): the model and the key then start a row of their own
//   config.extra   what the host adds after the key (what the assistant asks about first)
//   onEvent        ('modelChange', { model }) a model was chosen; ('keyChange', { isHeld, keep, choice })
//                  a key was chosen, saved, moved or forgotten (never the key)

export const AgentServiceBar = observer(function AgentServiceBar({ data = {}, config = {}, onEvent }) {
	const store = data.store;
	if (!store) return null;
	const isConnecting = store.status === AGENT_SERVICE_STATUS_IDLE || store.status === AGENT_SERVICE_STATUS_CONNECTING;
	const isReady = store.status === AGENT_SERVICE_STATUS_READY;
	const connectAction = agentConnectActionGet(store.status, store.message);

	return (
		<div className="ai-agent-bar not-prose" data-status={store.status}>
			{config.title ? <span className="ai-agent-bar-group ai-agent-bar-title">{config.title}</span> : null}
			{config.trailing ? (
				<>
					<span className="ai-agent-bar-group ai-agent-bar-trailing">{config.trailing}</span>
					<span className="ai-agent-bar-break" aria-hidden="true" />
				</>
			) : null}
			{isConnecting ? (
				<span className="ai-agent-bar-group" role="status">
					<span className="doc-status"><LoaderCircle className="doc-spin" size={12} aria-hidden="true" />{store.unreadyReason}</span>
				</span>
			) : null}
			{connectAction ? (
				<span className="ai-agent-bar-group ai-agent-bar-state" role="alert">
					<span className="ai-agent-bar-state-text">{store.unreadyReason}</span>
					{connectAction === AGENT_CONNECT_ACTION_RELOAD ? (
						<button type="button" className="doc-button" title={w('The module of the service did not load, and a browser does not ask for it again while the page is open: reading the page anew does')} onClick={() => window.location.reload()}>
							{w('Reload the page')}
						</button>
					) : (
						<button type="button" className="doc-button" title={w('Ask the service again')} onClick={() => void store.connect()}>{w('Try again')}</button>
					)}
				</span>
			) : null}
			{isReady ? (
				<span className="ai-agent-bar-group">
					<AgentModelSelect
						data={{ modelList: store.modelList, model: store.model }}
						onEvent={(type, payload) => {
							if (type !== 'modelChoose') return;
							store.modelSet(payload.model);
							onEvent?.('modelChange', { model: payload.model });
						}}
					/>
					{store.modelSelected ? null : <span className="doc-note">{store.unreadyReason}</span>}
				</span>
			) : null}
			{isReady && store.modelSelected ? (
				<span className="ai-agent-bar-group ai-agent-bar-key">
					<AgentKeyControl data={{ store }} onEvent={onEvent} />
				</span>
			) : null}
			{config.extra ? <span className="ai-agent-bar-group ai-agent-bar-extra">{config.extra}</span> : null}
		</div>
	);
});
