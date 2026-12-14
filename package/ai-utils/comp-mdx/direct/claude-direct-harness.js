import { AgentSession } from '../agent/AgentSession.js';
import { CLAUDE_DIRECT_MODEL_LIST, CLAUDE_PROVIDER, claudeCompleteBuild, claudeFileApiBuild } from './claude-direct.js';
import { aiWord as w } from '../word/ai-word.js';

// The harness of a page that asks Claude itself (../../doc/README.md#a-model-asked-from-the-page):
// what the store of a service (../service/AgentServiceStore.js) is handed in place of a service,
// so the bar, the keys and the assistant panel are what they are for a service, with a key of the
// person's own held by the browser as the only key there is.
//
//   new AgentServiceStore({ harnessCreate: claudeDirectHarness.create, storageKey: 'my-app.assistant' })
//
//   claudeDirectHarness.create({ secretGet, optionGet? }) -> harness
//     secretGet   () -> { apiKey } | undefined: the key of the person's own, read whenever Claude is asked
//     optionGet   (model) -> what a request of that model is sent with beside the defaults
//                 ({ effort, maxTokens }): the host's, for what its assistant does
//   harness.modelList()            -> { code, message, data: { data: [{ id, label, note, provider, keyMode, isDefault, contextWindow }] } }
//   harness.sessionCreate(option)  -> an AgentSession asking Claude with that key: option as a session's
//                                    (toolList, systemText, contextTextGet, referenceResolve, logStore,
//                                    stepMax, confirmAsk, onEvent, resumeHintGet, isReadOnly), and modelGet
//   harness.providerApiCall(provider, api, params)
//                                  the apis of Claude of its own (fileGet, fileRemove: the files its sandbox
//                                  made), asked from the page over the Files API with the key of the browser
//   harness.keyNote                what the dialog of the keys says of where a key goes
//   (no harness.keys: nothing keeps a key but the browser)
//
// The log of a session is kept by whoever gives a store for it (option.logStore), else in memory,
// gone with the page. This harness keeps no conversations itself (no harness.conversations): a page
// without a backend keeps them in the browser (../conversation/conversation-keeper-browser.js).

export const CLAUDE_DIRECT_HARNESS_VERSION = 2;
const KEY_MODE_CALLER = 'caller';
// the provider as a service lists it: what it is, and the apis it declares of its own
const PROVIDER_LIST = [{
	name: CLAUDE_PROVIDER, label: 'Claude', type: 'anthropic', keyMode: KEY_MODE_CALLER,
	apiList: [
		{ name: 'fileGet', description: 'a file Claude\'s sandbox made, read back whole', params: [{ name: 'fileId', type: 'string', description: 'its id', isRequired: true }] },
		{ name: 'fileRemove', description: 'a file Claude\'s sandbox made, removed where Anthropic keeps it', params: [{ name: 'fileId', type: 'string', description: 'its id', isRequired: true }] },
	],
}];

function harnessCreate({ secretGet, optionGet } = {}) {
	const keyGet = () => (typeof secretGet === 'function' ? secretGet()?.apiKey : '') ?? '';
	const harness = {
		version: CLAUDE_DIRECT_HARNESS_VERSION,
		isDirect: true,
		// words of the package: read when they are drawn, in the language shown then
		get keyNote() {
			return w('Claude is asked straight from this browser: your key goes to the Claude API with each request, and to nobody else. What you ask is billed to the account of the key.');
		},

		modelList: async () => ({
			code: 0, message: '',
			// the note of a model is words of the package (written in English in the list): read when it is drawn
			data: {
				data: CLAUDE_DIRECT_MODEL_LIST.map((model) => ({ id: model.id, label: model.label, get note() { return model.note ? w(model.note) : ''; }, provider: CLAUDE_PROVIDER, keyMode: KEY_MODE_CALLER, isDefault: model.isDefault === true, contextWindow: model.contextWindow })),
				providerList: PROVIDER_LIST,
			},
		}),

		// what Claude does of its own: the files its sandbox made, read back and removed from the page
		providerApiCall: claudeFileApiBuild({ keyGet }),

		// the one function an agent loop asks with
		completeBuild: ({ modelGet } = {}) => claudeCompleteBuild({ keyGet, modelGet, optionGet }),

		sessionCreate: (option = {}) => new AgentSession({
			complete: harness.completeBuild({ modelGet: option.modelGet ?? (() => option.model ?? '') }),
			logStore: option.logStore,
			toolList: option.toolList, toolListGet: option.toolListGet,
			systemText: option.systemText, systemTextGet: option.systemTextGet,
			contextTextGet: option.contextTextGet,
			requestGet: option.requestGet,
			referenceResolve: option.referenceResolve,
			stepMax: option.stepMax,
			confirmAsk: option.confirmAsk,
			onEvent: option.onEvent,
			// a conversation taken up again, and one that is only read (AgentSession.js)
			resumeHint: option.resumeHint, resumeHintGet: option.resumeHintGet, resumeGapMs: option.resumeGapMs, resumeTextGet: option.resumeTextGet,
			isReadOnly: option.isReadOnly,
			// the files an answer brought (what Claude's sandbox made), kept by the host (AgentSession.js)
			answerFileListGet: option.answerFileListGet,
		}),
	};
	return harness;
}

export const claudeDirectHarness = { version: CLAUDE_DIRECT_HARNESS_VERSION, create: harnessCreate };
