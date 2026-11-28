import { oaCardDefine } from '../oa-card/oa-card-define.js';
import { oaCardCompCreate } from '../oa-card/OaCardComp.jsx';
import { MEETING_MARK_BY_SERVICE } from './MeetingMark.jsx';
import { MEETING_KIND_BY_TAG, MEETING_SERVICE_LIST, MEETING_SHAPE_LIST, meetingTagOf } from './MeetingData.js';

// The meeting cards in the component registry (doc/meeting.md), as every card of the package
// (oa-card-define.js), each where it stands in their hierarchy (expose.meta.family: Meeting, then
// Instance or Reservation, the service its leaf), which the menus of the page and the edit card of a
// card holding one draw (main/doc_page_impl_mdx_comp.md#a-family-of-components):
//   meetingDefineByTag.MeetingInstanceZoom ...    one per shape and service, its mark the service's
// A reservation is at a time (a weekly timetable takes it); an instance may be.
//
// The tags of before, MeetingZoomReservation and MeetingZoomInstance, stay: a block or a card written
// with them is drawn as the Zoom reservation and the Zoom instance are, and they are offered nowhere
// (meta.isListed false), the new names in their place (meta.tagNow).

const SLASH_SERVICE_BY_ID = { zoom: 'zoom', teams: 'teams', googleMeet: 'google-meet', general: 'general' };

function meetingDefine(shape, service, { isListed = true, tagNow = '' } = {}) {
	const kind = MEETING_KIND_BY_TAG[meetingTagOf(shape.id, service.id)];
	const mark = MEETING_MARK_BY_SERVICE[service.id];
	const { Comp } = oaCardCompCreate(kind, mark);
	const slashName = `meeting-${shape.id}-${SLASH_SERVICE_BY_ID[service.id]}`;
	return oaCardDefine(Comp, kind, {
		Icon: mark.Mark,
		meta: {
			description: shape.id === 'reservation'
				? `A meeting at a time on ${service.id === 'general' ? 'any service, or in a room' : service.label}: when, the link, who, and entries of its own.`
				: `A meeting joined at any time on ${service.id === 'general' ? 'any service, or in a room' : service.label}: ${service.id === 'googleMeet' ? 'its code' : service.id === 'general' ? 'its link or its room' : 'its ID and passcode'}, each copied by a button, and entries of its own.`,
			family: [{ id: 'meeting', label: 'Meeting' }, { id: shape.id, label: shape.label, note: shape.note }],
			familyLeaf: { id: service.id, label: service.label, order: MEETING_SERVICE_LIST.indexOf(service), ...(service.note ? { note: service.note } : {}) },
			...(isListed ? {
				slashName,
				slashAliasList: [`${SLASH_SERVICE_BY_ID[service.id]}-${shape.id}`, ...(service.id === 'zoom' ? [`meeting-zoom-${shape.id}`] : [])],
			} : { isListed: false, tagNow }),
		},
	});
}

export const meetingDefineByTag = Object.freeze(Object.fromEntries(MEETING_SHAPE_LIST.flatMap((shape) => MEETING_SERVICE_LIST.map((service) => [meetingTagOf(shape.id, service.id), meetingDefine(shape, service)]))));

// the tags of before (MeetingZoomReservation, MeetingZoomInstance): drawn as the Zoom cards, offered nowhere
const shapeOf = (id) => MEETING_SHAPE_LIST.find((one) => one.id === id);
const zoom = MEETING_SERVICE_LIST.find((one) => one.id === 'zoom');
export const meetingZoomReservationDefine = meetingDefine(shapeOf('reservation'), zoom, { isListed: false, tagNow: 'MeetingReservationZoom' });
export const meetingZoomInstanceDefine = meetingDefine(shapeOf('instance'), zoom, { isListed: false, tagNow: 'MeetingInstanceZoom' });

// one export each, as a comp.yaml names them
export const meetingInstanceZoomDefine = meetingDefineByTag.MeetingInstanceZoom;
export const meetingInstanceTeamsDefine = meetingDefineByTag.MeetingInstanceTeams;
export const meetingInstanceGoogleMeetDefine = meetingDefineByTag.MeetingInstanceGoogleMeet;
export const meetingInstanceGeneralDefine = meetingDefineByTag.MeetingInstanceGeneral;
export const meetingReservationZoomDefine = meetingDefineByTag.MeetingReservationZoom;
export const meetingReservationTeamsDefine = meetingDefineByTag.MeetingReservationTeams;
export const meetingReservationGoogleMeetDefine = meetingDefineByTag.MeetingReservationGoogleMeet;
export const meetingReservationGeneralDefine = meetingDefineByTag.MeetingReservationGeneral;
