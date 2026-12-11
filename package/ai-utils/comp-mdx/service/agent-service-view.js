import { AGENT_KEY_CHOICE_BROWSER, AGENT_KEY_KEEP_BROWSER, AGENT_KEY_KEEP_TAB, AGENT_KEY_SOURCE_NONE, AGENT_SERVICE_STATUS_ERROR, AGENT_SERVICE_STATUS_UNAVAILABLE } from './AgentServiceStore.js';
import { aiWord as w } from '../word/ai-word.js';

// What the bar of a service draws of its store (AgentServiceStore.js), pure (no page, no MobX):
// the models as a dropdown lists them, what is offered when the service is not reached, the
// words of where a key is kept.
//
//   agentModelLabelGet(model)                  what a model is called
//   agentModelGroupListBuild(modelList, text)  the models by provider, those a text typed finds
//   agentModelProviderCountGet(modelList)      how many providers the models are of
//   agentConnectActionGet(status, message)     'retry' | 'reload' | '': what a service not reached offers
//   AGENT_KEY_KEEP_SEG_LIST                    the two places a key is kept, as a state to switch
//   agentKeyResolvedTextGet(resolved, hint)    what a key chosen is called: where it comes from
//   agentKeyProviderLabelGet(list, name)       what a provider is called
//   agentKeyGroupModelTextGet(group, modelList) the models a key group gives, in words

// from this many models on, the dropdown has a field to find one in
export const AGENT_MODEL_SEARCH_COUNT_MIN = 8;

export const AGENT_CONNECT_ACTION_RETRY = 'retry';
export const AGENT_CONNECT_ACTION_RELOAD = 'reload';

export function agentModelLabelGet(model) {
	return String(model?.label || model?.id || '');
}

export function agentModelProviderCountGet(modelList) {
	return new Set((modelList ?? []).map((model) => String(model?.provider ?? ''))).size;
}

// the models a dropdown lists: a group per provider, the providers in the order their first model
// stands in, the models of each in the order the service lists them
//   [{ provider, modelList }]
// with a text typed, the models every word of it is found in (their name, id, note or provider),
// in any order and any case; a group left with none is not listed
export function agentModelGroupListBuild(modelList, queryText = '') {
	const wordList = String(queryText ?? '').toLowerCase().split(/\s+/).filter(Boolean);
	const groupList = [];
	for (const model of modelList ?? []) {
		if (!model || !model.id) continue;
		const hay = [model.label, model.id, model.note, model.provider].map((part) => String(part ?? '').toLowerCase()).join('\n');
		if (!wordList.every((word) => hay.includes(word))) continue;
		const provider = String(model.provider ?? '');
		let group = groupList.find((one) => one.provider === provider);
		if (!group) {
			group = { provider, modelList: [] };
			groupList.push(group);
		}
		group.modelList.push(model);
	}
	return groupList;
}

// what a service that was not reached offers:
//   retry    asking again may reach it
//   reload   its module did not load. a browser keeps a module that failed to load for as long as
//            the page is open and never asks for it again, so asking again here would change
//            nothing: the page is read anew
//   ''       it is being reached, or is reached
export function agentConnectActionGet(status, message) {
	if (status !== AGENT_SERVICE_STATUS_UNAVAILABLE && status !== AGENT_SERVICE_STATUS_ERROR) return '';
	return /module did not load/i.test(String(message ?? '')) ? AGENT_CONNECT_ACTION_RELOAD : AGENT_CONNECT_ACTION_RETRY;
}

// where a key is kept, as the two states of one switch: what each is called, and what it means.
// the words as they are written (English): drawn through the words of the package (w) where the
// switch is drawn
export const AGENT_KEY_KEEP_SEG_LIST = [
	{ value: AGENT_KEY_KEEP_TAB, label: 'This tab', title: 'Kept for this tab only: it is gone when the tab closes' },
	{ value: AGENT_KEY_KEEP_BROWSER, label: 'This browser', title: 'Kept in this browser until you forget it: every tab of this page finds it' },
];

export function agentKeyKeepLabelGet(keep) {
	const found = AGENT_KEY_KEEP_SEG_LIST.find((one) => one.value === keep);
	return found ? w(found.label) : '';
}

// what a key chosen is called, from where it comes (AgentServiceStore: keyResolved), never the key:
//   own       its label and its two ends        work · sk-ant-…a1b2
//   group     the label of the group            Team (shared)
//   browser   this browser and its two ends     this browser · sk-ant-…a1b2
//   none      none
// the default says it is the default: default · work · sk-ant-…a1b2
export function agentKeyResolvedTextGet(resolved, browserHint = '') {
	if (!resolved) return '';
	let text = w('none');
	if (resolved.source === 'own') text = [resolved.key?.label || w('a key of yours'), resolved.key?.hint].filter(Boolean).join(' · ');
	else if (resolved.source === 'group') text = w('{group} (shared)', { group: resolved.group?.label || w('a key group') });
	else if (resolved.source === AGENT_KEY_CHOICE_BROWSER) text = [w('this browser'), browserHint].filter(Boolean).join(' · ');
	else if (resolved.source !== AGENT_KEY_SOURCE_NONE) text = String(resolved.source);
	return resolved.isDefault ? `${w('default')} · ${text}` : text;
}

// what a provider is called, by the list of providers a key may be for ({ name, label })
export function agentKeyProviderLabelGet(providerList, name) {
	return String((providerList ?? []).find((one) => one?.name === name)?.label || name || '');
}

// the models a key group gives, by what the models are called where the service lists them
export function agentKeyGroupModelTextGet(group, modelList) {
	const labelOf = (id) => (modelList ?? []).find((model) => model?.id === id)?.label || id;
	const list = (group?.modelList ?? []).map(labelOf);
	return list.length ? list.join(w(', ')) : w('no model listed');
}
