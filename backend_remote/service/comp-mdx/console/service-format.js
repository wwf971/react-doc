import { countText } from '../../../console/comp-mdx/kit/remote-format.js';

// How the console says the things of a backend service subsystem: who may use a template, how many of it an
// account holds, what an api takes, how an instance stands. Pure, so it is tested without a page
// (service-format.test.js). What every console says the same way (a size, a count, a duration, a
// place) is the kit's (remote-console: remote-format.js), handed on here.
export { accessRoleHeld, countText, placeBuild, placeRead } from '../../../console/comp-mdx/kit/remote-format.js';

export const ACTION_LABEL_BY_KIND = {
	apiCall: 'Call an api',
};

export const AUDIENCE_LIST = [
	{ id: 'none', label: 'Nobody', says: 'Registered, and offered to nobody: no account makes an instance of it. What a template is when it is registered.' },
	{ id: 'account', label: 'Every account', says: 'Every account the subsystem serves makes instances of it.' },
	{ id: 'member', label: 'Listed', says: 'An account that is listed, or holds a listed role, makes instances of it.' },
];
export const AUDIENCE_BY_ID = Object.fromEntries(AUDIENCE_LIST.map((one) => [one.id, one]));

export const KIND_LABEL_BY_ID = { app: 'app', infra: 'infra' };

// ------------------------------------------------------------------------- templates

// "several per account" | "one per account": whether an account may hold several instances
export function modeText(template) {
	return template?.expose?.instance?.mode === 'single' ? 'one per account' : 'several per account';
}

// who may make an instance, in words, from the use of a template. isListKnown false: the account
// is not told who is listed (the subsystem answers the lists to whoever may change them)
export function useText(use, isListKnown = true) {
	const audience = use?.audience ?? 'none';
	if (audience === 'account') return 'every account';
	if (audience !== 'member') return 'nobody';
	const nameCount = (use?.nameList ?? []).length;
	const roleCount = (use?.roleList ?? []).length;
	if (!isListKnown && nameCount + roleCount === 0) return 'the accounts and roles listed';
	const partList = [];
	if (nameCount) partList.push(countText(nameCount, 'listed account', 'listed accounts'));
	if (roleCount) partList.push(roleCount === 1 ? `the role ${use.roleList[0]}` : `${roleCount} roles`);
	return partList.length ? partList.join(', ') : 'nobody is listed yet';
}

// the instances of a template the account holds, of how many it may: "2 of 3"; "—" when it may none
export function usageText(template) {
	const usage = template?.usage;
	if (!usage) return '';
	if (!usage.isAllowed) return usage.instanceCount ? `${usage.instanceCount} · no more` : '—';
	return `${usage.instanceCount ?? 0} of ${usage.instanceCountMax ?? 0}`;
}

// the state of a template, set by whoever runs the backend (an account served at the level
// system): active, or paused. paused, every call of its instances is refused, for every account,
// and no instance is made of it; nothing is removed
export const TEMPLATE_STATE_ACTIVE = 'active';
export const TEMPLATE_STATE_PAUSED = 'paused';
export const TEMPLATE_STATE_LIST = [
	{ id: TEMPLATE_STATE_ACTIVE, label: 'Active', says: 'The calls of its instances are answered, and instances are made of it.' },
	{ id: TEMPLATE_STATE_PAUSED, label: 'Paused', says: 'Every call of an instance of it is refused, for every account, and no instance is made of it. Nothing is removed: an account still disables and removes what it holds.' },
];
export const TEMPLATE_STATE_BY_ID = Object.fromEntries(TEMPLATE_STATE_LIST.map((one) => [one.id, one]));
// what a pause means, in the one line under the name of a paused template
export const TEMPLATE_PAUSE_MEANS = 'Every call of its instances is refused meanwhile, and no instance is made of it.';

export function templateIsPaused(template) {
	return template?.state === TEMPLATE_STATE_PAUSED;
}

// the state a template is in, as its control marks it: a template that says none is active
export function templateStateGet(template) {
	return templateIsPaused(template) ? TEMPLATE_STATE_PAUSED : TEMPLATE_STATE_ACTIVE;
}

// what is said of a template that is paused, with why when whoever paused it said so ('' : it is active)
export function templatePauseSays(template) {
	if (!templateIsPaused(template)) return '';
	const note = String(template.stateNote ?? '').trim();
	return `Paused by whoever runs the backend${note ? `: ${note}` : ''}`;
}

// what a template is called in a list: its label, and that it is paused when it is
export function templateNameSays(label, template) {
	return templateIsPaused(template) ? `${label} · paused` : label;
}

// why no instance of a template is made now, in words ('' : one is)
export function templateNewReasonGet(template) {
	if (!template) return 'The template is not there';
	if (template.status && template.status !== 'ready') return template.message || 'The template is not ready';
	if (templateIsPaused(template)) return 'The template is paused by whoever runs the backend: no instance is made of it until it is active again';
	const usage = template.usage ?? {};
	if (usage.isAllowed === false) return 'This account may not make an instance of this template: an account admin or whoever runs the backend lets it';
	const count = Number(usage.instanceCount) || 0;
	const countMax = Number(usage.instanceCountMax) || 0;
	if (template.expose?.instance?.mode === 'single' && count >= 1) return 'This template is one instance per account, and the account holds it';
	if (count >= countMax) return `The account holds as many instances of it as it may (${countMax})`;
	return '';
}

// ------------------------------------------------------------------------------ apis

export function callerText(callerKindList) {
	return (callerKindList ?? []).join(', ');
}

// whether a page may call an api (the others are for services, for the subsystem, or answered to anybody)
export function apiIsPageCallable(api) {
	return (api?.callerKindList ?? []).includes('page');
}

function valueText(value) {
	return typeof value === 'string' ? JSON.stringify(value) : JSON.stringify(value) ?? '';
}

// one parameter as its declaration reads: "durationMinute: integer = 0", "linkId: string" (required)
export function paramText(param) {
	const type = param?.schema?.type ?? 'any';
	const hasDefault = param?.schema && Object.prototype.hasOwnProperty.call(param.schema, 'default');
	return `${param?.name ?? ''}: ${type}${hasDefault ? ` = ${valueText(param.schema.default)}` : param?.isRequired === false ? '?' : ''}`;
}

export function paramListText(api) {
	const list = api?.paramList ?? [];
	return list.length ? list.map(paramText).join(', ') : 'none';
}

// the parameters of an api as a mapping to start typing from: each with its default, a required
// one without a default with a value of its type
export function paramStartBuild(api) {
	const start = {};
	for (const param of api?.paramList ?? []) {
		const schema = param.schema ?? {};
		if (Object.prototype.hasOwnProperty.call(schema, 'default')) {
			if (schema.default !== null && schema.default !== undefined) start[param.name] = schema.default;
		} else if (param.isRequired !== false) {
			start[param.name] = { string: '', integer: 0, number: 0, boolean: false, object: {}, array: [] }[schema.type] ?? null;
		}
	}
	return start;
}

// what was typed as the parameters of a call: a json mapping -> { code, data } | { code: -1, message }
export function paramTextRead(text) {
	const source = String(text ?? '').trim();
	if (source === '') return { code: 0, data: {} };
	let value;
	try {
		value = JSON.parse(source);
	} catch (error) {
		return { code: -1, message: `The parameters are not json: ${String(error?.message ?? error)}` };
	}
	if (value === null || typeof value !== 'object' || Array.isArray(value)) return { code: -1, message: 'The parameters are a json mapping: { "name": value }' };
	return { code: 0, data: value };
}

// --------------------------------------------------------------------------- instances

// how an instance stands, for its badge: { status, label, tone, title }
export function instanceStateGet(instance) {
	if (!instance) return { status: 'error', label: 'gone', tone: 'error', title: '' };
	if (instance.status === 'disabled' || instance.isEnabled === false) return { status: 'disabled', label: 'disabled', tone: 'plain', title: 'Its calls are refused until it is enabled' };
	if (instance.status === 'error') return { status: 'error', label: 'error', tone: 'error', title: instance.message ?? '' };
	if (instance.templateState === 'gone') return { status: 'error', label: 'no template', tone: 'error', title: 'Its template is no longer registered: its calls are refused' };
	// enabled and well, and not answered all the same: the state of its template, not its own
	if (instance.isTemplatePaused) return { status: 'paused', label: 'template paused', tone: 'plain', title: INSTANCE_PAUSE_SAYS };
	return { status: 'ready', label: 'ready', tone: 'ok', title: instance.message ?? '' };
}

const INSTANCE_PAUSE_SAYS = 'Its template is paused by whoever runs the backend: its calls are refused until the template is active again';

// what is said of an instance whose template is paused, with why when the template says so
// ('' : it is not). template: the template as it is listed, when it is
export function instancePauseSays(instance, template) {
	if (!instance?.isTemplatePaused) return '';
	const note = String(template?.stateNote ?? '').trim();
	return `${INSTANCE_PAUSE_SAYS}${note ? ` (${note})` : ''}.`;
}

// how the template an instance was made of stands now, in words
export function templateStateText(instance) {
	const version = instance?.templateState === 'gone'
		? 'no longer registered'
		: instance?.templateState === 'newer' ? 'has a newer version now' : 'the version it was made of';
	return instance?.isTemplatePaused ? `paused · ${version}` : version;
}

// why an api of an instance is not called from the console now, in words ('' : it is). api: its
// declaration; isCallable false: the caller found before that a page is not answered
export function apiCallReasonGet(instance, api, isCallable = true) {
	if (isCallable === false) return `This api is answered to ${callerText(api?.callerKindList)}, not to a page: the subsystem would refuse the call`;
	if (instance?.isEnabled === false) return 'The instance is disabled: its calls are refused';
	if (instance?.isTemplatePaused) return 'Its template is paused by whoever runs the backend: its calls are refused';
	return '';
}

export const HEALTH_TONE_BY_ID = { healthy: 'ok', degraded: 'busy', unhealthy: 'error' };

// ---------------------------------------------------------------------------- settings

// the config of an instance as a draft: every key the template declares, with what the instance
// holds or its default; the keys the instance holds beside them are kept as they are
export function configDraftBuild(defineList, config) {
	const draft = { ...(config ?? {}) };
	for (const define of defineList ?? []) {
		if (draft[define.key] === undefined) draft[define.key] = define.default;
	}
	return draft;
}

export function configIsEqual(a, b) {
	const keyList = [...new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])];
	return keyList.every((key) => JSON.stringify((a ?? {})[key]) === JSON.stringify((b ?? {})[key]));
}

// the keys of a draft that differ from what the instance holds
export function configChangedKeyList(defineList, config, draft) {
	const held = configDraftBuild(defineList, config);
	return Object.keys(draft ?? {}).filter((key) => JSON.stringify(held[key]) !== JSON.stringify(draft[key]));
}

// a value typed for a key of a type -> the value the config keeps
export function configValueRead(define, value) {
	if (define?.type === 'integer') return Math.round(Number(value) || 0);
	if (define?.type === 'number') return Number(value) || 0;
	if (define?.type === 'boolean') return value === true;
	return String(value ?? '');
}
