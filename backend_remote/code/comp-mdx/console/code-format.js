// How the console says the things of a code service: a size, a sha, a count, the words of the
// kinds. Pure, so it is tested without a page (code-format.test.js).

export const KIND_LIST = [
	{ id: 'package', one: 'package', many: 'packages', label: 'Packages' },
	{ id: 'doc-page', one: 'doc page', many: 'doc pages', label: 'Doc pages' },
	{ id: 'comp-mdx', one: 'component', many: 'components', label: 'Components' },
	{ id: 'type', one: 'type', many: 'types', label: 'Types' },
	{ id: 'auth-kind', one: 'auth kind', many: 'auth kinds', label: 'Auth kinds' },
	{ id: 'asset-storage-type', one: 'storage type', many: 'storage types', label: 'Storage types' },
	{ id: 'service-template', one: 'service template', many: 'service templates', label: 'Service templates' },
];
export const KIND_BY_ID = Object.fromEntries(KIND_LIST.map((kind) => [kind.id, kind]));

export const ACTION_LABEL_BY_KIND = {
	repoAdd: 'Add a repository',
	repoFetch: 'Fetch a repository',
	commitExtract: 'Take out a commit',
	commitParse: 'Parse a commit',
};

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

export function shaShort(sha) {
	return String(sha ?? '').slice(0, 10);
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

// what a parse found, shortly: "6 packages · 94 components · 45 types"; the kinds with nothing are left out
export function countByKindText(countByKind, kindIdList = ['package', 'comp-mdx', 'type']) {
	const partList = kindIdList
		.map((id) => [KIND_BY_ID[id], Number(countByKind?.[id]) || 0])
		.filter(([kind, count]) => kind && count > 0)
		.map(([kind, count]) => countText(count, kind.one, kind.many));
	return partList.length ? partList.join(' · ') : 'nothing of react-doc';
}

// the places of the console (CodeConsole.jsx): /{section}/{id}/{rest…}
export function placeRead(path) {
	const partList = String(path ?? '').split('/').filter(Boolean);
	return { section: partList[0] ?? '', id: partList[1] ?? '', rest: partList.slice(2) };
}

export function placeBuild(section, id = '', rest = []) {
	return `/${[section, id, ...rest].filter(Boolean).join('/')}` || '/';
}
