// Families of components (doc_page_impl_mdx_comp.md#a-family-of-components): components that are kinds of
// one thing say where they stand in its hierarchy (expose.meta.family, the path from its root, and
// familyLeaf, their own place), so the page shows the hierarchy as one, never only in their names:
//
//   Meeting                         family [meeting, instance], leaf zoom:
//   ├── Instance                      the menus gather a family under its path (Meeting › Instance),
//   │   ├── Zoom                      each one named by its leaf (Zoom); the edit card of a card holding
//   │   └── Microsoft Teams …         one switches it to a sibling at any level (Instance → Reservation,
//   └── Reservation …                 Zoom → Teams), its data kept
//
// Pure: what a menu or a card is given is decided here, drawn there.

// the path of a family as words (Meeting › Instance), '' without one
export const compFamilyPathText = (meta) => (meta?.family ?? []).map((one) => one.label).join(' › ');

// a key of a family path (meeting/instance), '' without one
export const compFamilyKeyOf = (meta) => (meta?.family ?? []).map((one) => one.id).join('/');

// the entries of a menu, those of one family gathered at the place of the first of them, in the order of
// their places (familyLeaf.order), else in their order: [{ familyKey, familyText, entryList }], an entry
// of no family a group of its own (familyKey ''). metaOf(entry): the meta of its component (null: none)
export function compFamilyGroupList(entryList, metaOf) {
	const groupList = [];
	const groupByKey = new Map();
	for (const entry of entryList) {
		const meta = metaOf(entry);
		const familyKey = meta?.familyLeaf ? compFamilyKeyOf(meta) : '';
		if (!familyKey) {
			groupList.push({ familyKey: '', familyText: '', entryList: [entry] });
			continue;
		}
		let group = groupByKey.get(familyKey);
		if (!group) {
			group = { familyKey, familyText: compFamilyPathText(meta), entryList: [] };
			groupByKey.set(familyKey, group);
			groupList.push(group);
		}
		group.entryList.push(entry);
	}
	const orderOf = (entry) => metaOf(entry)?.familyLeaf?.order ?? Infinity;
	for (const group of groupList) if (group.familyKey) group.entryList = group.entryList.map((entry, index) => ({ entry, index })).sort((a, b) => (orderOf(a.entry) - orderOf(b.entry)) || (a.index - b.index)).map((one) => one.entry);
	return groupList;
}

// the path of ids of a component in its family, its leaf last ([meeting, instance, zoom]), null without one
const pathOf = (meta) => (meta?.family?.length && meta.familyLeaf ? [...meta.family.map((one) => one.id), meta.familyLeaf.id] : null);
const labelAt = (meta, index) => (index < meta.family.length ? meta.family[index].label : meta.familyLeaf.label);
const noteAt = (meta, index) => (index < meta.family.length ? meta.family[index].note : meta.familyLeaf.note) ?? '';

// The levels a component may be switched along in its family, from the level under its root to its leaf:
// at each, its siblings there (those sharing every place above it), the one it is marked. Choosing one
// gives the component standing there with every other place of this one (else the first standing there).
//   current     { tagName, meta } of the component
//   compList    [{ tagName, meta }] the components of the page that are offered (meta.isListed)
//   -> [{ index, label (the path above it: Meeting ›), valueId, optionList: [{ id, label, note, tagName }] }]
export function compFamilySwitchLevelList(current, compList) {
	const path = pathOf(current?.meta);
	if (!path) return [];
	const memberList = compList.map((one) => ({ ...one, path: pathOf(one.meta) })).filter((one) => one.path && one.path.length === path.length && one.path[0] === path[0]);
	const levelList = [];
	for (let index = 1; index < path.length; index += 1) {
		const above = memberList.filter((one) => one.path.slice(0, index).every((id, at) => id === path[at]));
		const optionList = [];
		for (const one of above) {
			const id = one.path[index];
			if (optionList.some((option) => option.id === id)) continue;
			const sameRest = above.find((other) => other.path[index] === id && other.path.every((part, at) => at === index || at < index || part === path[at]));
			const target = sameRest ?? one;
			optionList.push({ id, label: labelAt(target.meta, index), note: noteAt(target.meta, index), tagName: target.tagName });
		}
		if (optionList.length < 2 && optionList.some((option) => option.id === path[index])) continue;
		levelList.push({ index, label: `${current.meta.family.slice(0, index).map((one) => one.label).join(' › ')} ›`, valueId: path[index], optionList });
	}
	return levelList;
}
