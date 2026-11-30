// How a console of the remote backend says the things every service has: a size, a count, a
// duration, who it serves, and the place the reader is at. Pure, so it is tested without a page
// (remote-format.test.js). What only one service says (a sha, the kinds of a parse) is in the
// format module of its own package.

const SIZE_UNIT_LIST = ['B', 'KB', 'MB', 'GB', 'TB'];

// 1536 -> "1.5 KB"; one digit after the point below 10 of a unit, none above
export function sizeText(size) {
	let value = Number(size) || 0;
	let index = 0;
	while (value >= 1024 && index < SIZE_UNIT_LIST.length - 1) {
		value /= 1024;
		index += 1;
	}
	const text = index === 0 || value >= 10 ? String(Math.round(value)) : value.toFixed(1);
	return `${text} ${SIZE_UNIT_LIST[index]}`;
}

// 3 -> "3 commits", 1 -> "1 commit"
export function countText(count, one, many) {
	return `${count} ${count === 1 ? one : many}`;
}

// 1234 -> "1.2 s", 65000 -> "1 min 5 s"
export function durationText(durationMs) {
	const ms = Math.max(0, Number(durationMs) || 0);
	if (ms < 1000) return `${ms} ms`;
	const second = ms / 1000;
	if (second < 60) return `${second < 10 ? second.toFixed(1) : Math.round(second)} s`;
	return `${Math.floor(second / 60)} min ${Math.round(second % 60)} s`;
}

// why a name (an account, a role) is not added to a list of an audience, in words ('' : it is)
export function nameProblemGet(text, list, limit = 0) {
	const value = String(text ?? '').trim();
	if (!value) return 'Type a user name, an email or a user id.';
	if (/\s/.test(value)) return 'One account at a time: no space in it.';
	if ((list ?? []).includes(value)) return `${value} is listed already.`;
	if (limit && (list ?? []).length >= limit) return `At most ${limit} are listed.`;
	return '';
}

// a place of a console whose things have one id each: /{section}/{id}/{rest…}
export function placeRead(path) {
	const partList = String(path ?? '').split('/').filter(Boolean);
	return { section: partList[0] ?? '', id: partList[1] ?? '', rest: partList.slice(2) };
}

export function placeBuild(section, id = '', rest = []) {
	return `/${[section, id, ...rest].filter(Boolean).join('/')}` || '/';
}

// the access rules of one level of a service (its status: access.use, access.system), in words:
// [{ role: 'doc-page-user' }, { role: 'doc-page-manage', isMfaRequired: true }] ->
// "the role doc-page-user, or the role doc-page-manage with a session that passed MFA". a rule
// whose role is '' is any account. '' for no rules
export function accessRuleListText(ruleList) {
	const partList = (Array.isArray(ruleList) ? ruleList : []).map((rule) => (
		`${rule?.role ? `the role ${rule.role}` : 'any account'}${rule?.isMfaRequired ? ' with a session that passed MFA' : ''}`
	));
	return partList.join(', or ');
}

// whether the roles of a session satisfy a rule of the list by its role (the page cannot tell
// whether the session passed MFA: the service says that). for what a page shows, never a permission
export function accessRoleHeld(ruleList, roleList) {
	const held = Array.isArray(roleList) ? roleList : [];
	return (Array.isArray(ruleList) ? ruleList : []).some((rule) => !rule?.role || held.includes(rule.role));
}

// ---------------------------------------------------------------------------------- times

// a time of the project's format as milliseconds: "20261130_08354684+00" (local time to 10 ms, then
// the zone in whole hours). NaN for a text that is none
export function timeMsOf(text) {
	const match = /^(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})(\d{2})?([+-]\d{2})?$/.exec(String(text ?? ''));
	if (!match) return Number.NaN;
	const [, year, month, day, hour, minute, second, centi = '0', zone = '+00'] = match;
	return Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second), Number(centi) * 10) - Number(zone) * 3600 * 1000;
}

// ----------------------------------------------------------------------------------- keys
//
// a key of a service (../../../key/doc/README.md): a name, its grants (each one permission over named
// resources), when it ends, whether the session that made it had passed MFA. Its token is shown once,
// when it is made, and kept nowhere

// how long a new key lasts, as it is picked: the service takes 1 to 365 days, 90 when none is said
export const KEY_EXPIRE_DAY_LIST = [30, 90, 365];
export const KEY_EXPIRE_DAY_DEFAULT = 90;

// when a key ends, as a list says it: "ended", "within a day", "in 1 day", "in 89 days"
export function keyEndText(key, nowMs = Date.now()) {
	if (key?.isExpired) return 'ended';
	const endMs = timeMsOf(key?.timeExpire);
	if (Number.isNaN(endMs)) return 'never';
	const dayCount = (endMs - nowMs) / (24 * 3600 * 1000);
	if (dayCount <= 0) return 'ended';
	if (dayCount < 1) return 'within a day';
	return `in ${countText(Math.round(dayCount), 'day', 'days')}`;
}

// the name a new key is given: the base, then "base 2", "base 3" while a key has it
export function keyNameNext(base, nameList) {
	const used = new Set(nameList ?? []);
	if (!used.has(base)) return base;
	for (let index = 2; ; index += 1) if (!used.has(`${base} ${index}`)) return `${base} ${index}`;
}

// one grant in words, as the service says its permission: "Push versions of a doc page (vaultId
// v1, docPageId p1)". A console that knows what the ids name says it better (vault-format.js)
export function keyGrantText(grant, permissionList) {
	const permission = (permissionList ?? []).find((one) => one.permission === grant?.permission);
	const scopeText = Object.entries(grant ?? {}).filter(([name]) => name !== 'permission').map(([name, value]) => `${name} ${value}`).join(', ');
	return `${permission?.label ?? grant?.permission ?? ''}${scopeText ? ` (${scopeText})` : ''}`;
}

// why no key is made at a service now, in words ('' : one is), from its status: it gives none
export function keyReasonGet(statusKey) {
	return statusKey?.permissionList?.length ? '' : 'This service gives no key';
}

// what is said of a key made while the key door of the service is closed ('' : it is open)
export function keyDoorNoteGet(statusKey) {
	return statusKey?.permissionList?.length && !statusKey.isKeyDoorOn ? 'The key door of this service is closed: a key is made, and opens nothing until whoever runs the backend opens it.' : '';
}
