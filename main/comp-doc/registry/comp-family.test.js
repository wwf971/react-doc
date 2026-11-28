import assert from 'node:assert/strict';
import test from 'node:test';
import { compFamilyGroupList, compFamilyPathText, compFamilySwitchLevelList } from './comp-family.js';
import { compDefine } from './comp-registry.js';
import { compMetaGet } from './comp-expose.js';

// families of components: where one stands, read and checked; a menu gathering them; a card switched
const metaOf = (shape, service, more = {}) => ({
	family: [{ id: 'meeting', label: 'Meeting' }, { id: shape, label: shape === 'instance' ? 'Instance' : 'Reservation' }],
	familyLeaf: { id: service, label: { zoom: 'Zoom', teams: 'Microsoft Teams', general: 'General' }[service] },
	isListed: true,
	...more,
});
const compList = [
	{ tagName: 'MeetingInstanceZoom', meta: metaOf('instance', 'zoom') },
	{ tagName: 'MeetingInstanceTeams', meta: metaOf('instance', 'teams') },
	{ tagName: 'MeetingInstanceGeneral', meta: metaOf('instance', 'general') },
	{ tagName: 'MeetingReservationZoom', meta: metaOf('reservation', 'zoom') },
	{ tagName: 'MeetingReservationTeams', meta: metaOf('reservation', 'teams') },
];

test('a family is declared in meta, checked, and kept; a tag of before is not listed', () => {
	const Comp = () => null;
	const meta = compMetaGet(compDefine(Comp, { expose: { meta: { label: 'A', family: [{ id: 'meeting', label: 'Meeting' }], familyLeaf: { id: 'zoom', label: 'Zoom', note: 'n' } } } }));
	assert.deepEqual(meta.family, [{ id: 'meeting', label: 'Meeting' }]);
	assert.deepEqual(meta.familyLeaf, { id: 'zoom', label: 'Zoom', note: 'n' });
	assert.equal(meta.isListed, true);
	assert.equal(compMetaGet(compDefine(Comp, { expose: { meta: { isListed: false, tagNow: 'B' } } })).isListed, false);
	assert.equal(compMetaGet(compDefine(Comp, {})).family, null);
	assert.throws(() => compDefine(Comp, { expose: { meta: { family: 'meeting' } } }), /path of its family/);
	assert.throws(() => compDefine(Comp, { expose: { meta: { family: [{ id: '1x', label: 'X' }] } } }), /family\[0\]/);
	assert.throws(() => compDefine(Comp, { expose: { meta: { familyLeaf: { id: 'zoom', label: 'Zoom' } } } }), /give the family too/);
	assert.equal(compFamilyPathText(meta), 'Meeting');
});

test('a menu gathers a family at the place of its first member', () => {
	const entryList = [{ id: 'note' }, { id: 'zoom', meta: metaOf('instance', 'zoom') }, { id: 'event' }, { id: 'teams', meta: metaOf('instance', 'teams') }, { id: 'rz', meta: metaOf('reservation', 'zoom') }];
	const groupList = compFamilyGroupList(entryList, (entry) => entry.meta ?? null);
	assert.deepEqual(groupList.map((group) => [group.familyText, group.entryList.map((entry) => entry.id)]), [
		['', ['note']], ['Meeting › Instance', ['zoom', 'teams']], ['', ['event']], ['Meeting › Reservation', ['rz']],
	]);
});

test('a card is switched along its family: each level its siblings, the rest of its place kept', () => {
	const levelList = compFamilySwitchLevelList({ tagName: 'MeetingInstanceTeams', meta: metaOf('instance', 'teams') }, compList);
	assert.deepEqual(levelList.map((level) => [level.label, level.valueId, level.optionList.map((option) => [option.id, option.tagName])]), [
		['Meeting ›', 'instance', [['instance', 'MeetingInstanceTeams'], ['reservation', 'MeetingReservationTeams']]],
		['Meeting › Instance ›', 'teams', [['zoom', 'MeetingInstanceZoom'], ['teams', 'MeetingInstanceTeams'], ['general', 'MeetingInstanceGeneral']]],
	]);
	// no reservation of General: the first reservation stands for it
	const general = compFamilySwitchLevelList({ tagName: 'MeetingInstanceGeneral', meta: metaOf('instance', 'general') }, compList);
	assert.equal(general[0].optionList.find((option) => option.id === 'reservation').tagName, 'MeetingReservationZoom');
	// a tag of before (not listed) is switched to the listed one of its place
	const former = compFamilySwitchLevelList({ tagName: 'MeetingZoomInstance', meta: metaOf('instance', 'zoom', { isListed: false }) }, compList);
	assert.equal(former[1].optionList.find((option) => option.id === 'zoom').tagName, 'MeetingInstanceZoom');
	assert.deepEqual(compFamilySwitchLevelList({ tagName: 'X', meta: {} }, compList), []);
});
