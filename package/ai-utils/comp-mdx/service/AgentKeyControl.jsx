import { useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { DocMenu, docMenuEntryBuild, docMenuSeparatorBuild } from '../../../../main/comp-doc/edit/DocMenu.jsx';
import { Check, ChevronsUpDown, ClipboardPaste, KeyRound, Plus, Settings } from '../../../../main/frontend/UICommon.js';
import { AgentKeyDialog } from './AgentKeyDialog.jsx';
import {
	AGENT_KEY_CHOICE_BROWSER, AGENT_KEY_CHOICE_DEFAULT, AGENT_KEY_SOURCE_NONE, agentKeyChoiceGroup, agentKeyChoiceOwn, agentKeyChoiceResolve, agentKeyGroupListOf,
	agentKeyOwnListOf,
} from './AgentServiceStore.js';
import { agentKeyResolvedTextGet } from './agent-service-view.js';
import { aiWord as w } from '../word/ai-word.js';
import './AgentService.css';

// The key a model is asked with, as one control of the bar (../../doc/README.md#the-bar-of-a-service):
// a button saying where the key comes from, and under it the choices that give a key for the
// provider of the model chosen.
//
//   [ ⚿ Key: default · work · sk-ant-…a1b2 ⌃⌄ ]
//   ┌──────────────────────────────────────────┐
//   │ ✓ Default · work · sk-ant-…a1b2          │  what the default gives for this provider
//   │ THIS BROWSER                             │
//   │   this browser · sk-ant-…9f3c            │  a key held here; else Paste a key…
//   │ KEPT AT THE SERVICE                      │
//   │   work · sk-ant-…a1b2 · default          │  the account's keys for the provider; else Add a key…
//   │   home · sk-ant-…77de                    │
//   │ SHARED KEY GROUPS                        │
//   │   Team (shared)                          │  the groups opened to the account that give it
//   │ ──────────────────────────────────────── │
//   │ ⚙ Manage keys…                           │  the dialog of every key (AgentKeyDialog)
//   └──────────────────────────────────────────┘
//
// The choice is the tab's (the store keeps it in the session storage of the browser). A model asked
// with no key (the service asks it itself) shows the button of the dialog alone. A harness that
// keeps no keys has the key of the browser alone. Nothing of a key is shown but its two ends.
//
//   data.store   the store of the service (AgentServiceStore)
//   onEvent      ('keyChange', { isHeld, keep, choice }): a key was chosen, saved, moved or forgotten

// a head of a group of the menu: a container item, the line between two groups drawn by the menu
function MenuHead({ text }) {
	return <span className="doc-edit-mode-head">{text}</span>;
}

function menuHeadBuild(id, text) {
	return { id, isContainer: true, comp: MenuHead, compProps: { text } };
}

const MENU_DEFAULT = 'choice:default';
const MENU_BROWSER = 'choice:browser';
const MENU_PASTE = 'paste';
const MENU_ADD = 'add';
const MENU_MANAGE = 'manage';

export const AgentKeyControl = observer(function AgentKeyControl({ data = {}, onEvent }) {
	const store = data.store;
	const anchorRef = useRef(null);
	const [menuPoint, menuPointSet] = useState(null);
	const [dialog, dialogSet] = useState(null);
	if (!store) return null;
	const model = store.modelSelected;
	const provider = model?.provider ?? '';
	const choice = store.keyChoiceEffective;
	const resolved = store.keyResolved;
	const isOffered = store.isKeyListOffered;
	const tell = () => onEvent?.('keyChange', { isHeld: Boolean(store.apiKey), keep: store.keyKeep, choice: store.keyChoice });
	const dialogElement = (
		<AgentKeyDialog
			data={{ store }}
			config={{ isOpen: dialog !== null, sectionFocus: dialog?.section, isAddOpen: dialog?.isAddOpen }}
			onEvent={(type, payload) => {
				if (type === 'close') dialogSet(null);
				else onEvent?.(type, payload);
			}}
		/>
	);

	// a model the service asks itself needs no key: the keys are still one click away
	if (!store.isKeyNeeded) {
		const isAny = Boolean(store.apiKey) || store.keyList.length > 0 || store.keyGroupList.length > 0;
		return (
			<>
				<button
					type="button"
					className="doc-button ai-agent-key-button"
					data-quiet=""
					aria-label={w('Keys')}
					title={w(isOffered ? '{model} is asked by the service itself, with no key of yours. Click: your keys, and the key groups opened to you' : '{model} is asked by the service itself, with no key of yours. Click: your keys', { model: model?.label || w('This model') })}
					onClick={() => dialogSet({ section: '' })}
				>
					<KeyRound size={12} aria-hidden="true" />
					{isAny ? <span>{w('Keys')}</span> : null}
				</button>
				{dialogElement}
			</>
		);
	}

	const resolvedDefault = isOffered ? agentKeyChoiceResolve({ choice: AGENT_KEY_CHOICE_DEFAULT, provider, keyList: store.keyList, groupList: store.keyGroupList }) : null;
	const ownList = agentKeyOwnListOf(store.keyList, provider);
	const groupList = agentKeyGroupListOf(store.keyGroupList, provider);
	const itemList = [];
	if (isOffered) {
		itemList.push(docMenuEntryBuild(MENU_DEFAULT, choice === AGENT_KEY_CHOICE_DEFAULT ? Check : null,
			`${w('Default')} · ${resolvedDefault.source === AGENT_KEY_SOURCE_NONE ? w('none for this model') : agentKeyResolvedTextGet({ ...resolvedDefault, isDefault: false })}`,
			{ title: w('Your default key at the service for this provider; without one, the first key group that gives it') }));
	}
	itemList.push(menuHeadBuild('head:browser', w('This browser')));
	itemList.push(store.apiKey
		? docMenuEntryBuild(MENU_BROWSER, choice === AGENT_KEY_CHOICE_BROWSER ? Check : null, `${w('this browser')} · ${store.keyHint}`, { title: w('A key of your own held by this browser: sent with each request, kept by no server') })
		: docMenuEntryBuild(MENU_PASTE, ClipboardPaste, w('Paste a key…'), { title: w('A key of your own, held by this browser alone') }));
	if (isOffered) {
		itemList.push(menuHeadBuild('head:service', w('Kept at the service')));
		if (ownList.length === 0) itemList.push(docMenuEntryBuild(MENU_ADD, Plus, w('Add a key…'), { title: w('A key kept at the service for your account alone') }));
		for (const key of ownList) {
			itemList.push(docMenuEntryBuild(`own:${key.keyId}`, choice === agentKeyChoiceOwn(key.keyId) ? Check : null, [key.label || w('a key'), key.hint, key.isDefault ? w('default') : ''].filter(Boolean).join(' · ')));
		}
		if (groupList.length) {
			itemList.push(menuHeadBuild('head:group', w('Shared key groups')));
			for (const group of groupList) {
				itemList.push(docMenuEntryBuild(`group:${group.groupId}`, choice === agentKeyChoiceGroup(group.groupId) ? Check : null, w('{group} (shared)', { group: group.label || w('a group') }), { title: group.note || w('Keys of whoever runs the backend, opened to your account') }));
			}
		}
	}
	itemList.push(docMenuSeparatorBuild('rule'));
	itemList.push(docMenuEntryBuild(MENU_MANAGE, Settings, w('Manage keys…'), { title: w('Every key: of this browser, kept at the service, and the key groups opened to you') }));

	const text = agentKeyResolvedTextGet(resolved, store.keyHint);
	const isMissing = resolved.source === AGENT_KEY_SOURCE_NONE;
	return (
		<>
			<button
				ref={anchorRef}
				type="button"
				className="doc-button ai-agent-key-button"
				data-missing={isMissing ? '' : undefined}
				aria-haspopup="menu"
				aria-expanded={menuPoint !== null}
				title={isMissing ? store.keyMissingReason : w('{model} is asked with: {key}. Click to choose another key', { model: model?.label || w('The model'), key: text })}
				onClick={(event) => {
					const box = event.currentTarget.getBoundingClientRect();
					menuPointSet(menuPoint ? null : { x: box.left, y: box.bottom + 4 });
				}}
			>
				<KeyRound size={12} aria-hidden="true" />
				<span className="ai-agent-key-button-label">{w('Key: {key}', { key: text })}</span>
				<ChevronsUpDown className="ai-agent-model-button-chevron" size={12} aria-hidden="true" />
			</button>
			{menuPoint ? (
				<DocMenu point={menuPoint} anchorElement={anchorRef.current} itemList={itemList} minWidth={250} onClose={() => menuPointSet(null)}
					onChoose={(id) => {
						menuPointSet(null);
						if (id === MENU_MANAGE) dialogSet({ section: '' });
						else if (id === MENU_PASTE) dialogSet({ section: 'browser' });
						else if (id === MENU_ADD) dialogSet({ section: 'service', isAddOpen: true });
						else if (id === MENU_DEFAULT) { store.keyChoiceSet(AGENT_KEY_CHOICE_DEFAULT); tell(); }
						else if (id === MENU_BROWSER) { store.keyChoiceSet(AGENT_KEY_CHOICE_BROWSER); tell(); }
						else if (id.startsWith('own:')) { store.keyChoiceSet(agentKeyChoiceOwn(id.slice(4))); tell(); }
						else if (id.startsWith('group:')) { store.keyChoiceSet(agentKeyChoiceGroup(id.slice(6))); tell(); }
					}} />
			) : null}
			{dialogElement}
		</>
	);
});
