import { AgentSession } from '../agent/AgentSession.js';
import { demoModelCreate, demoToolListCreate } from './demo-model.js';

// A service layer that holds one scripted service, for the demonstration of the assistant panel
// (AssistantPanelDemo.jsx): what a page's service layer is to the store of a service
// (../service/AgentServiceStore.js), with nothing behind it. Its service brings a harness whose
// models are answered by the scripted model of this folder (demo-model.js).
//
//   demoServiceStoreCreate({ mode, delay }) -> { instanceOfTemplateEnsure(templateName), handleGet(target) }
//     mode   'reached'   the service answers
//            'down'      it is not reached the first time it is asked, and is from then on
//            'module'    its module does not load
//   DEMO_SERVICE_MODEL_LIST   the models its harness lists: two providers, one asked for by
//                             whoever runs the service, one with a key of the person's own
//
// A model asked with a key of the person's own is not answered when no key came with the request,
// which is how a key is seen to go with each one. The keys the scripted service keeps (harness.keys,
// in memory: gone with the page) and one key group opened to the reader stand for those of a real
// service, so the choice of a key is seen: a key of the browser, one kept at the service, a group.
// An answer says where its key came from (x_key), never the key.

export const DEMO_SERVICE_MODE_REACHED = 'reached';
export const DEMO_SERVICE_MODE_DOWN = 'down';
export const DEMO_SERVICE_MODE_MODULE = 'module';
export const DEMO_SERVICE_TEMPLATE_NAME = 'scripted';
const DELAY_DEFAULT = 700;

const PROVIDER_HOUSE = 'House';
const PROVIDER_OWN = 'Own key';

export const DEMO_SERVICE_MODEL_LIST = [
	{ id: 'house/swift', label: 'Swift', note: 'short answers, at once', provider: PROVIDER_HOUSE, keyMode: 'operator', isDefault: true },
	{ id: 'house/steady', label: 'Steady', note: 'the everyday one', provider: PROVIDER_HOUSE, keyMode: 'operator', isDefault: false },
	{ id: 'house/deep', label: 'Deep', note: 'slower: it reasons longer', provider: PROVIDER_HOUSE, keyMode: 'operator', isDefault: false },
	{ id: 'house/draft', label: 'Draft', note: 'for a first version', provider: PROVIDER_HOUSE, keyMode: 'operator', isDefault: false },
	{ id: 'house/tiny', label: 'Tiny', note: 'the least costly', provider: PROVIDER_HOUSE, keyMode: 'operator', isDefault: false },
	{ id: 'own/swift', label: 'Swift, own key', note: 'short answers, at once', provider: PROVIDER_OWN, keyMode: 'caller', isDefault: false },
	{ id: 'own/steady', label: 'Steady, own key', note: 'the everyday one', provider: PROVIDER_OWN, keyMode: 'caller', isDefault: false },
	{ id: 'own/deep', label: 'Deep, own key', note: 'slower: it reasons longer', provider: PROVIDER_OWN, keyMode: 'caller', isDefault: false },
	{ id: 'own/sight', label: 'Sight, own key', note: 'looks at pictures', provider: PROVIDER_OWN, keyMode: 'caller', isDefault: false },
];

// the one key group the scripted service opens to the reader: the models of its provider
export const DEMO_SERVICE_GROUP = {
	groupId: 'g-demo-team', label: 'Team', note: 'the keys of whoever runs the scripted service', providerList: [PROVIDER_OWN],
	modelList: DEMO_SERVICE_MODEL_LIST.filter((model) => model.provider === PROVIDER_OWN).map((model) => model.id), keyCount: 1,
};

// the keys the scripted service keeps for the reader, in memory
function demoKeyStoreCreate() {
	let keyList = [];
	let count = 0;
	const hintOf = (text) => (text.length <= 12 ? '•'.repeat(text.length) : `${text.slice(0, 7)}…${text.slice(-4)}`);
	return {
		keyListGet: () => keyList,
		keys: {
			list: async () => ({ code: 0, message: '', data: { keyList, groupList: [DEMO_SERVICE_GROUP], providerList: [{ name: PROVIDER_OWN, label: PROVIDER_OWN, modelList: DEMO_SERVICE_GROUP.modelList }] } }),
			add: async ({ label, provider, apiKey, isDefault } = {}) => {
				if (!String(label ?? '').trim() || !String(apiKey ?? '').trim()) return { code: -1, message: 'a key kept here has a name and a key', data: null };
				count += 1;
				const isFirst = !keyList.some((one) => one.provider === provider);
				const key = { keyId: `k-demo-${count}`, label: String(label).trim(), provider, hint: hintOf(String(apiKey).trim()), isDefault: isDefault === true || isFirst, timeCreatedMs: Date.now() };
				keyList = [...keyList.map((one) => (key.isDefault && one.provider === provider ? { ...one, isDefault: false } : one)), key];
				return { code: 0, message: '', data: key };
			},
			update: async (keyId, patch = {}) => {
				const key = keyList.find((one) => one.keyId === keyId);
				if (!key) return { code: -3, message: `no key ${keyId}`, data: null };
				keyList = keyList.map((one) => (one.keyId === keyId ? { ...one, ...(patch.label !== undefined ? { label: String(patch.label) } : {}), ...(patch.isDefault ? { isDefault: true } : {}) } : patch.isDefault && one.provider === key.provider ? { ...one, isDefault: false } : one));
				return { code: 0, message: '', data: keyList.find((one) => one.keyId === keyId) };
			},
			remove: async (keyId) => {
				keyList = keyList.filter((one) => one.keyId !== keyId);
				return { code: 0, message: '', data: { keyId } };
			},
		},
	};
}

// where the key of a call of a model comes from, as a service would decide it -> { source, label } | null
function demoKeyOf(model, keyChoice, secret, keyList) {
	const choice = keyChoice ?? { source: 'call' };
	const ownList = keyList.filter((one) => one.provider === model.provider);
	const isGroup = DEMO_SERVICE_GROUP.providerList.includes(model.provider);
	if (choice.source === 'call') return secret?.apiKey ? { source: 'call', label: 'this browser' } : null;
	if (choice.source === 'own') { const key = ownList.find((one) => one.keyId === choice.keyId); return key ? { source: 'own', label: key.label } : null; }
	if (choice.source === 'group') return choice.groupId === DEMO_SERVICE_GROUP.groupId && isGroup ? { source: 'group', label: DEMO_SERVICE_GROUP.label } : null;
	if (secret?.apiKey) return { source: 'call', label: 'this browser' };
	const key = ownList.find((one) => one.isDefault);
	if (key) return { source: 'own', label: key.label };
	return isGroup ? { source: 'group', label: DEMO_SERVICE_GROUP.label } : null;
}

function sleep(duration) {
	return duration > 0 ? new Promise((resolve) => { setTimeout(resolve, duration); }) : Promise.resolve();
}

// one chat completion of the scripted service: the model the request names answers by the script.
// one asked with a key of the person's own answers only when a key came with the request
function demoServiceCompleteCreate({ secretGet, keyChoiceGet, keyListGet, delay }) {
	const complete = demoModelCreate(delay === undefined ? {} : { delay });
	return async (request, option) => {
		const model = DEMO_SERVICE_MODEL_LIST.find((one) => one.id === request?.model);
		if (!model) return { code: -1, message: `the scripted service lists no model ${request?.model || '(none)'}`, data: null };
		const key = model.keyMode === 'caller' ? demoKeyOf(model, keyChoiceGet?.(), secretGet?.(), keyListGet()) : null;
		if (model.keyMode === 'caller' && !key) return { code: -1, message: `${model.label} is asked with a key, and none came with the request`, data: null };
		const result = await complete(request, option);
		// the answer says which model gave it, and where its key came from
		return result.code === 0 ? { ...result, data: { ...result.data, model: model.id, ...(key ? { x_key: key } : {}) } } : result;
	};
}

export function demoServiceStoreCreate({ mode = DEMO_SERVICE_MODE_REACHED, delay = DELAY_DEFAULT, modelDelay } = {}) {
	let ensureCount = 0;
	const keyStore = demoKeyStoreCreate();
	const harnessLibrary = {
		create: ({ secretGet } = {}) => ({
			modelList: async () => ({ code: 0, message: '', data: { data: DEMO_SERVICE_MODEL_LIST } }),
			keys: keyStore.keys,
			sessionCreate: ({ modelGet, keyChoiceGet, ...option } = {}) => new AgentSession({
				complete: demoServiceCompleteCreate({ secretGet, keyChoiceGet, keyListGet: keyStore.keyListGet, delay: modelDelay }),
				toolList: demoToolListCreate(modelDelay === undefined ? {} : { delay: modelDelay }),
				requestGet: () => ({ model: modelGet?.() ?? '' }),
				...option,
			}),
		}),
	};
	return {
		instanceOfTemplateEnsure: async (templateName) => {
			ensureCount += 1;
			await sleep(delay);
			if (mode === DEMO_SERVICE_MODE_DOWN && ensureCount === 1) return { code: -3, message: 'The scripted service is down the first time it is asked: no backend answers for it', data: null };
			return { code: 0, message: '', data: { serviceId: 'scripted-1', templateName } };
		},
		handleGet: () => ({
			call: async () => ({ code: 0, message: '', data: null }),
			stream: async () => ({ code: 0, message: '', data: null }),
			libraryLoad: async (libraryId) => {
				await sleep(delay / 2);
				if (mode === DEMO_SERVICE_MODE_MODULE) return { code: -1, message: 'the module did not load: the scripted service serves none in this state', data: null };
				if (libraryId !== 'harness') return { code: -3, message: `the scripted service has no library ${libraryId}`, data: null };
				return { code: 0, message: '', data: harnessLibrary };
			},
		}),
	};
}
