import { oaTimeParse, oaTimeTextOf } from '../time/oa-time.js';
import { OA_CARD_URL_FIELD, oaEventKindCreate } from '../oa-card/oa-card-data.js';

// The meeting cards (doc/meeting.md): a hierarchy, the same in the names, the menus and the cards
//
//   Meeting
//   ├── Instance       a meeting joined at any time: a room, a standing link, a number and a passcode
//   │   ├── Zoom              MeetingInstanceZoom
//   │   ├── Microsoft Teams   MeetingInstanceTeams
//   │   ├── Google Meet       MeetingInstanceGoogleMeet
//   │   └── General           MeetingInstanceGeneral       (any other service, or a room)
//   └── Reservation    a meeting at a time (a weekly timetable takes it)
//       ├── Zoom              MeetingReservationZoom
//       ├── Microsoft Teams   MeetingReservationTeams
//       ├── Google Meet       MeetingReservationGoogleMeet
//       └── General           MeetingReservationGeneral
//
// Every one is an event of a special type (doc/event.md) and a card of entries (oa-card-data.js): its
// title, its status and its description stand in their places; everything else is an entry, in the
// order the author gives. The standard entries of a meeting, each with what other cards do with it:
//   time         when (a timetable reads it: a reservation is at one, an instance may be)
//   people       who joins it
//   place        where, a room for a meeting held there too
//   url          the link joining it (Join opens it; every meeting has it)
// and those of its service:
//   Zoom         meetingId (grouped as the app shows it, Join's link when no url), passcode
//   Teams        meetingId (grouped by three), passcode
//   Google Meet  meetingCode (abc-defg-hij, Join's link when no url)
//   General      none
// Any other key is an entry of its own: its name and its text, kept in its place.
//
// The two Zoom cards of before (MeetingZoomReservation, MeetingZoomInstance) are read as the Zoom
// reservation and the Zoom instance (meeting-comp.js: their tags kept, not offered any more).

// the levels of the hierarchy: what a meeting is held as, and on which service
export const MEETING_SHAPE_LIST = Object.freeze([
	{ id: 'instance', label: 'Instance', note: 'joined at any time' },
	{ id: 'reservation', label: 'Reservation', note: 'at a time' },
]);
export const MEETING_SERVICE_LIST = Object.freeze([
	{ id: 'zoom', label: 'Zoom', tagPart: 'Zoom', titleDefault: 'Zoom meeting' },
	{ id: 'teams', label: 'Microsoft Teams', tagPart: 'Teams', titleDefault: 'Teams meeting' },
	{ id: 'googleMeet', label: 'Google Meet', tagPart: 'GoogleMeet', titleDefault: 'Google Meet' },
	{ id: 'general', label: 'General', tagPart: 'General', titleDefault: 'Meeting', note: 'any other service, or a room' },
]);

// the tag of a meeting card: Meeting, then its shape, then its service (MeetingInstanceZoom)
export const meetingTagOf = (shapeId, serviceId) => `Meeting${shapeId === 'instance' ? 'Instance' : 'Reservation'}${MEETING_SERVICE_LIST.find((one) => one.id === serviceId).tagPart}`;

// ---------- what only a service has ----------

// a Zoom number grouped as the app shows it (3-4-4 for eleven digits, 3-3-4 for ten, 3-3-3 for nine);
// anything else as written
export function meetingIdFormat(id) {
	const digit = String(id ?? '').replace(/\D/g, '');
	if (digit.length === 11) return `${digit.slice(0, 3)} ${digit.slice(3, 7)} ${digit.slice(7)}`;
	if (digit.length === 10 || digit.length === 9) return `${digit.slice(0, 3)} ${digit.slice(3, 6)} ${digit.slice(6)}`;
	return String(id ?? '').trim();
}

// a Teams number grouped by three, as Teams shows it (123 456 789 012); anything else as written
export function meetingTeamsIdFormat(id) {
	const written = String(id ?? '').trim();
	const digit = written.replace(/\D/g, '');
	if (digit.length < 9 || digit.length !== written.replace(/\s/g, '').length) return written;
	return digit.replace(/(\d{3})(?=\d)/g, '$1 ');
}

// a Google Meet code as Meet writes it: ten letters, abc-defg-hij; anything else as written
export function meetingGoogleMeetCodeFormat(code) {
	const written = String(code ?? '').trim();
	const letter = written.toLowerCase().replace(/[^a-z]/g, '');
	if (letter.length !== 10 || !/^[a-z\s-]+$/i.test(written)) return written;
	return `${letter.slice(0, 3)}-${letter.slice(3, 7)}-${letter.slice(7)}`;
}

const urlOf = (meeting) => {
	const url = String(meeting.url ?? '').trim();
	return /^https?:\/\//.test(url) ? url : '';
};

// the link Join opens: the one written, else what the service makes of its number or code
export const MEETING_JOIN_URL_BY_SERVICE = Object.freeze({
	zoom: (meeting) => {
		const url = urlOf(meeting);
		if (url) return url;
		const digit = String(meeting.meetingId ?? '').replace(/\D/g, '');
		return digit.length >= 9 && digit.length <= 11 ? `https://zoom.us/j/${digit}` : '';
	},
	teams: urlOf,
	googleMeet: (meeting) => {
		const url = urlOf(meeting);
		if (url) return url;
		const code = meetingGoogleMeetCodeFormat(meeting.meetingCode);
		return /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(code) ? `https://meet.google.com/${code}` : '';
	},
	general: urlOf,
});

// the link of a Zoom meeting (kept for whoever called it so)
export const meetingJoinUrl = MEETING_JOIN_URL_BY_SERVICE.zoom;

// the standard entries of a service, beside those of every meeting
const SERVICE_FIELD_LIST_BY_ID = {
	zoom: [
		{ id: 'meetingId', label: 'Meeting ID', placeholder: 'e.g. 812 3456 7890', row: 'pair', isCopied: true, nameList: ['ID', 'Zoom ID', 'Meeting number'] },
		{ id: 'passcode', label: 'Passcode', placeholder: 'the code typed after the number', row: 'pair', isCopied: true, nameList: ['Password', 'Pass code', 'パスコード'] },
	],
	teams: [
		{ id: 'meetingId', label: 'Meeting ID', placeholder: 'e.g. 123 456 789 012', row: 'pair', isCopied: true, nameList: ['ID', 'Teams ID'] },
		{ id: 'passcode', label: 'Passcode', placeholder: 'the code typed after the ID', row: 'pair', isCopied: true, nameList: ['Password', 'Pass code', 'パスコード'] },
	],
	googleMeet: [
		{ id: 'meetingCode', label: 'Meeting code', placeholder: 'e.g. abc-defg-hij', row: 'pair', isCopied: true, nameList: ['Code', 'Meet code', 'ID'] },
	],
	general: [],
};

const NORMALIZE_BY_SERVICE = {
	zoom: (id, value) => (id === 'meetingId' ? meetingIdFormat(value) : value),
	teams: (id, value) => (id === 'meetingId' ? meetingTeamsIdFormat(value) : value),
	googleMeet: (id, value) => (id === 'meetingCode' ? meetingGoogleMeetCodeFormat(value) : value),
	general: (id, value) => value,
};

// an older reservation wrote its length apart (duration: 45, in minutes): read as the end of its time
function durationReadMore(parsed, card) {
	const minute = Number(parsed.duration);
	if (!card.time || !Number.isInteger(minute) || minute <= 0) return;
	const { span } = oaTimeParse(card.time);
	if (span && Number.isFinite(span.start) && !Number.isFinite(span.end)) card.time = oaTimeTextOf({ ...span, end: span.start + minute });
}

// a meeting kind: an event of a special type, its entries those of a meeting and of its service; a new
// card holds the entries it is filled by (a reservation: its time and its link; an instance: what it
// is joined by)
function meetingKindCreate(shape, service) {
	const serviceFieldList = SERVICE_FIELD_LIST_BY_ID[service.id];
	const isReservation = shape.id === 'reservation';
	// the order of a new card's entries, and of the + of a card
	const entryAfterById = isReservation
		? { place: [OA_CARD_URL_FIELD, ...serviceFieldList] }
		: { title: [...serviceFieldList, OA_CARD_URL_FIELD] };
	const sourceKeyList = isReservation ? ['time', 'url'] : serviceFieldList.length ? serviceFieldList.map((field) => field.id) : ['url', 'place'];
	const kind = oaEventKindCreate({
		name: `${shape.id}-${service.id}`,
		label: `Meeting ${shape.label.toLowerCase()}: ${service.label}`,
		fieldById: {
			title: { label: 'Title', placeholder: isReservation ? 'what the meeting is' : 'whose or what it is' },
			time: { placeholder: isReservation ? 'e.g. 1125 1000 1045' : 'optional: e.g. 1128 evening' },
			place: { placeholder: service.id === 'general' ? 'where: a room, an address' : 'where, when a room is used too' },
		},
		fieldAfterById: isReservation ? entryAfterById : {},
		sourceRaw: `title: ${service.titleDefault}\n${sourceKeyList.map((id) => `${id}: `).join('\n')}`,
		...(isReservation ? { readMore: durationReadMore, formerKeyList: ['duration'] } : {}),
		normalizeMore: NORMALIZE_BY_SERVICE[service.id],
		// what draws it (OaCard.jsx): its tone, its mark, its title when none is written, Join's link
		meeting: { shape, service },
		tone: service.id === 'general' ? 'meeting' : service.id,
		titleDefault: service.titleDefault,
		joinUrlOf: MEETING_JOIN_URL_BY_SERVICE[service.id],
		familyLabelList: ['Meeting', shape.label],
	});
	if (isReservation) return kind;
	// an instance: what it is joined by first, then the rest of an event (its time optional)
	const head = kind.fieldList.filter((field) => field.id === 'title');
	const own = [...serviceFieldList, OA_CARD_URL_FIELD];
	const rest = kind.fieldList.filter((field) => field.id !== 'title');
	return Object.freeze({ ...kind, fieldList: [...head, ...own, ...rest] });
}

// every meeting kind, by its tag: MEETING_KIND_BY_TAG.MeetingInstanceZoom
export const MEETING_KIND_BY_TAG = Object.freeze(Object.fromEntries(MEETING_SHAPE_LIST.flatMap((shape) => MEETING_SERVICE_LIST.map((service) => [meetingTagOf(shape.id, service.id), meetingKindCreate(shape, service)]))));

// the two Zoom kinds under the names they had
export const MEETING_ZOOM_RESERVATION = MEETING_KIND_BY_TAG.MeetingReservationZoom;
export const MEETING_ZOOM_INSTANCE = MEETING_KIND_BY_TAG.MeetingInstanceZoom;
