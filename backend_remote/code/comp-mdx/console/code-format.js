import { countText } from '../../../console/comp-mdx/kit/remote-format.js';

// How the console says the things of a code service: a sha, the words of the kinds, what a parse
// found. Pure, so it is tested without a page (code-format.test.js). What every console says the
// same way (a size, a count, a duration, a place) is the kit's (remote-console: remote-format.js),
// handed on here.
export { countText, durationText, placeBuild, placeRead, sizeText } from '../../../console/comp-mdx/kit/remote-format.js';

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

export function shaShort(sha) {
	return String(sha ?? '').slice(0, 10);
}

// what a parse found, shortly: "6 packages · 94 components · 45 types"; the kinds with nothing are left out
export function countByKindText(countByKind, kindIdList = ['package', 'comp-mdx', 'type']) {
	const partList = kindIdList
		.map((id) => [KIND_BY_ID[id], Number(countByKind?.[id]) || 0])
		.filter(([kind, count]) => kind && count > 0)
		.map(([kind, count]) => countText(count, kind.one, kind.many));
	return partList.length ? partList.join(' · ') : 'nothing of react-doc';
}
