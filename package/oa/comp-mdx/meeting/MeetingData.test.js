import assert from 'node:assert/strict';
import test from 'node:test';
import { MEETING_KIND_BY_TAG, MEETING_JOIN_URL_BY_SERVICE, meetingGoogleMeetCodeFormat, meetingIdFormat, meetingJoinUrl, meetingTeamsIdFormat } from './MeetingData.js';
import { oaCardDataFieldsOf, oaCardEntryAdd, oaCardEntryKeyReason, oaCardEntryListOf, oaCardEntryMove, oaCardEntryRemove, oaCardEntryRename, oaCardEntryValueSet, oaCardFieldNormalize, oaCardRawBuild, oaCardRead, oaCardTimeShownOf, oaTimeItemOf } from '../oa-card/oa-card-data.js';

const instanceZoom = MEETING_KIND_BY_TAG.MeetingInstanceZoom;
const reservationZoom = MEETING_KIND_BY_TAG.MeetingReservationZoom;
const keyListOf = (kind, card) => oaCardEntryListOf(kind, card).map((entry) => entry.key);

test('the meeting cards: Meeting, then Instance or Reservation, then the service', () => {
	assert.deepEqual(Object.keys(MEETING_KIND_BY_TAG), [
		'MeetingInstanceZoom', 'MeetingInstanceTeams', 'MeetingInstanceGoogleMeet', 'MeetingInstanceGeneral',
		'MeetingReservationZoom', 'MeetingReservationTeams', 'MeetingReservationGoogleMeet', 'MeetingReservationGeneral',
	]);
	for (const kind of Object.values(MEETING_KIND_BY_TAG)) {
		assert.deepEqual(kind.typeList, ['event']);
		assert.ok(kind.fieldList.some((field) => field.id === 'url'), `${kind.label}: every meeting has its link`);
		assert.ok(kind.fieldList.some((field) => field.id === 'time'), `${kind.label}: at a time, or may be`);
		assert.deepEqual(kind.familyLabelList, ['Meeting', kind.meeting.shape.label]);
	}
	assert.equal(MEETING_KIND_BY_TAG.MeetingInstanceTeams.label, 'Meeting instance: Microsoft Teams');
	assert.deepEqual(instanceZoom.fieldList.slice(0, 4).map((field) => field.id), ['title', 'meetingId', 'passcode', 'url'], 'an instance: what it is joined by first');
	assert.deepEqual(reservationZoom.fieldList.slice(0, 2).map((field) => field.id), ['title', 'time'], 'a reservation: its time first');
	// a new card holds the entries it is filled by
	assert.deepEqual(keyListOf(instanceZoom, oaCardRead(instanceZoom, { raw: instanceZoom.sourceRaw })), ['meetingId', 'passcode']);
	assert.deepEqual(keyListOf(reservationZoom, oaCardRead(reservationZoom, { raw: reservationZoom.sourceRaw })), ['time', 'url']);
	assert.deepEqual(keyListOf(MEETING_KIND_BY_TAG.MeetingInstanceGoogleMeet, oaCardRead(MEETING_KIND_BY_TAG.MeetingInstanceGoogleMeet, { raw: MEETING_KIND_BY_TAG.MeetingInstanceGoogleMeet.sourceRaw })), ['meetingCode']);
});

test('a card is its entries: in the order written, any key kept, a key the kind knows by any of its names', () => {
	const raw = 'url: https://zoom.us/j/81234567890\ntitle: Sync\nRoom: 3F-A\nMeeting ID: 812 3456 7890\nパスコード: x7\ndescription: Notes\n';
	const card = oaCardRead(instanceZoom, { raw });
	assert.equal(card.title, 'Sync');
	assert.equal(card.meetingId, '812 3456 7890', '"Meeting ID" is the meeting ID');
	assert.equal(card.passcode, 'x7', '"パスコード" is the passcode');
	assert.deepEqual(card.entryList, [
		{ key: 'url', fieldId: 'url' },
		{ key: 'Room', fieldId: null, value: '3F-A' },
		{ key: 'Meeting ID', fieldId: 'meetingId' },
		{ key: 'パスコード', fieldId: 'passcode' },
	]);
	// written back: the title first, the entries in their order under their names, then the head
	assert.equal(oaCardRawBuild(instanceZoom, card), 'title: Sync\nurl: https://zoom.us/j/81234567890\nRoom: 3F-A\nMeeting ID: 812 3456 7890\nパスコード: x7\ndescription: Notes\n');
	// a key of digits keeps its place
	assert.deepEqual(keyListOf(instanceZoom, oaCardRead(instanceZoom, { raw: 'title: A\nRoom: 1\n2: two\n' })), ['Room', '2']);
	// an entry written with no text stands (its value to fill); a value of the head with none is left out
	assert.equal(oaCardRawBuild(instanceZoom, oaCardRead(instanceZoom, { raw: 'title: Room\nmeetingId:\nFloor:\n' })), 'title: Room\nmeetingId: ""\nFloor: ""\n');
	// fields given as props, for a block written without yaml
	assert.equal(oaCardRead(instanceZoom, { passcode: 'p1' }).passcode, 'p1');
	assert.equal(oaCardRead(instanceZoom, { raw: '- not a mapping' }).title, '');
});

test('an older reservation: its length read as the end of its time, never kept as an entry', () => {
	const card = oaCardRead(reservationZoom, { raw: 'title: Sync\ntime: 2026-11-25 10:00 +09\nduration: 45\n' });
	assert.equal(card.time, '2026-11-25 10:00~10:45 +09');
	assert.equal(oaCardRawBuild(reservationZoom, card), 'title: Sync\ntime: 2026-11-25 10:00~10:45 +09\n');
	const shown = oaCardTimeShownOf({ time: '2026-11-25 10:00~10:45 +09' }, { TimeFormat: 'full', TimeClock: '24h' });
	assert.deepEqual(shown, { text: 'Wed 2026-11-25 10:00–10:45 +09', lengthText: '45 min', rangeText: '', message: '' });
});

test('entries are moved, added, renamed, given a value and taken away, each a card changed', () => {
	const card = oaCardRead(instanceZoom, { raw: 'title: Room\nmeetingId: 812 3456 7890\npasscode: x7\nFloor: 3\n' });
	assert.deepEqual(keyListOf(instanceZoom, oaCardEntryMove(instanceZoom, card, 2, 0)), ['Floor', 'meetingId', 'passcode']);
	assert.equal(oaCardEntryMove(instanceZoom, card, 1, 1), null, 'nowhere else: nothing changes');
	// added: a name given it, at the end or at a place
	const added = oaCardEntryAdd(instanceZoom, card);
	assert.deepEqual(keyListOf(instanceZoom, added), ['meetingId', 'passcode', 'Floor', 'Entry']);
	assert.deepEqual(keyListOf(instanceZoom, oaCardEntryAdd(instanceZoom, added, { index: 0 })), ['Entry 2', 'meetingId', 'passcode', 'Floor', 'Entry']);
	// a name refused: empty, of the head, taken (by its name, or by the field it names)
	assert.match(oaCardEntryKeyReason(instanceZoom, card, ''), /has a name/);
	assert.match(oaCardEntryKeyReason(instanceZoom, card, 'Title'), /its own place/);
	assert.match(oaCardEntryKeyReason(instanceZoom, card, 'floor'), /has Floor already/);
	assert.match(oaCardEntryKeyReason(instanceZoom, card, 'Password'), /has passcode already/);
	assert.equal(oaCardEntryKeyReason(instanceZoom, card, 'Floor', 'Floor'), '', 'its own name');
	// renamed: a name the kind knows makes it that entry, its text its value (read as that entry reads it)
	const renamed = oaCardEntryRename(instanceZoom, oaCardEntryValueSet(instanceZoom, added, 'Entry', 'https://zoom.us/j/1'), 'Entry', 'Join link');
	assert.equal(renamed.url, 'https://zoom.us/j/1');
	assert.deepEqual(renamed.entryList.at(-1), { key: 'Join link', fieldId: 'url' });
	// a standard entry renamed to a name of its own is an entry of its own, its text kept
	const own = oaCardEntryRename(instanceZoom, card, 'passcode', 'Door code');
	assert.equal(own.passcode, '');
	assert.deepEqual(own.entryList[1], { key: 'Door code', fieldId: null, value: 'x7' });
	// taken away: its row goes, a standard one emptied
	const removed = oaCardEntryRemove(instanceZoom, card, 'passcode');
	assert.deepEqual(keyListOf(instanceZoom, removed), ['meetingId', 'Floor']);
	assert.equal(oaCardRawBuild(instanceZoom, removed), 'title: Room\nmeetingId: 812 3456 7890\nFloor: "3"\n');
	// a standard entry given a value where it had no place: at the end, in the order of the kind
	assert.deepEqual(keyListOf(instanceZoom, { ...card, time: '2026-11-28 evening +09' }), ['meetingId', 'passcode', 'Floor', 'time']);
});

test('what only a service has: its number or code written as it shows it, the link Join opens', () => {
	assert.equal(meetingIdFormat('81234567890'), '812 3456 7890');
	assert.equal(meetingIdFormat('my room'), 'my room');
	assert.equal(meetingTeamsIdFormat('123456789012'), '123 456 789 012');
	assert.equal(meetingTeamsIdFormat('my id'), 'my id');
	assert.equal(meetingGoogleMeetCodeFormat('ABCDEFGHIJ'), 'abc-defg-hij');
	assert.equal(meetingGoogleMeetCodeFormat('abc-defg-hij'), 'abc-defg-hij');
	assert.equal(meetingGoogleMeetCodeFormat('room'), 'room');
	assert.equal(meetingJoinUrl({ meetingId: '812 3456 7890' }), 'https://zoom.us/j/81234567890');
	assert.equal(meetingJoinUrl({ meetingId: '812 3456 7890', url: 'https://zoom.us/j/81234567890?pwd=abc' }), 'https://zoom.us/j/81234567890?pwd=abc');
	assert.equal(MEETING_JOIN_URL_BY_SERVICE.googleMeet({ meetingCode: 'abc-defg-hij' }), 'https://meet.google.com/abc-defg-hij');
	assert.equal(MEETING_JOIN_URL_BY_SERVICE.teams({ meetingId: '123 456 789 012' }), '', 'Teams: its link alone');
	assert.equal(MEETING_JOIN_URL_BY_SERVICE.general({ url: 'https://example.com/room' }), 'https://example.com/room');
	assert.equal(oaCardFieldNormalize(instanceZoom, 'meetingId', '81234567890'), '812 3456 7890');
	assert.equal(oaCardFieldNormalize(MEETING_KIND_BY_TAG.MeetingInstanceGoogleMeet, 'meetingCode', 'ABCDEFGHIJ'), 'abc-defg-hij');
});

test('offered to an edit card: the values of its head one by one, its entries in their order', () => {
	const fields = oaCardDataFieldsOf(instanceZoom);
	assert.deepEqual(fields.fieldList.map((field) => field.id), ['title', 'description', 'statusHistory', 'timeFormat', 'timeClock']);
	const data = { raw: 'title: Team room\nmeetingId: 812 3456 7890\nFloor: 3\n' };
	assert.deepEqual(fields.entries.listGet(data), [
		{ key: 'meetingId', label: 'Meeting ID', value: '812 3456 7890', isStandard: true, placeholder: 'e.g. 812 3456 7890' },
		{ key: 'Floor', label: 'Floor', value: '3', isStandard: false, placeholder: '' },
	]);
	assert.equal(fields.entries.rawWithMove(data, 1, 0), 'title: Team room\nFloor: "3"\nmeetingId: 812 3456 7890\n');
	assert.equal(fields.entries.rawWithValue(data, 'Floor', '4 '), 'title: Team room\nmeetingId: 812 3456 7890\nFloor: "4 "\n', 'written as typed');
	assert.equal(fields.entries.rawWithRemove(data, 'Floor'), 'title: Team room\nmeetingId: 812 3456 7890\n');
	assert.equal(fields.entries.rawWithAdd(data), 'title: Team room\nmeetingId: 812 3456 7890\nFloor: "3"\nEntry: ""\n');
	assert.equal(fields.entries.rawWithRename(data, 'Floor', 'Level'), 'title: Team room\nmeetingId: 812 3456 7890\nLevel: "3"\n');
	assert.match(fields.entries.keyReason(data, 'Floor', 'meeting id'), /already/);
	assert.equal(fields.entries.rawWithMove(data, 0, 0), null);
	assert.equal(fields.rawWithValue(data, 'title', 'Room'), 'title: Room\nmeetingId: 812 3456 7890\nFloor: "3"\n');
});

test('a reservation tells whoever collects times when it is, and takes another time, its entries kept in order', () => {
	const item = oaTimeItemOf(reservationZoom);
	const data = { raw: 'title: Sync\nFloor: 3\ntime: 2026-11-25 10:00~10:45 +09\ntimeFormat: short\n' };
	const span = item.spanGet(data);
	assert.deepEqual([span.date, span.start, span.end, span.zone], ['2026-11-25', 600, 645, 540]);
	assert.equal(item.titleGet(data), 'Sync');
	assert.equal(item.spanSet(data, { ...span, date: '2026-11-26', weekday: 4, start: 660, end: 705 }), 'title: Sync\nFloor: "3"\ntime: 2026-11-26 11:00~11:45 +09\ntimeFormat: short\n');
	assert.equal(item.spanGet({ raw: 'title: x\n' }), null);
});
