// The marks of the meeting cards (doc/meeting.md#marks): the service a meeting is held on, drawn as
// vectors (no picture), at any size the card is drawn at. A brand's mark keeps its own colors (the tile
// around it is white, OaCard.css: is-logo); the general meeting's is drawn in the tone of the card.
// Simplified from the apps' own icons, to say which service a card is of: never a page of the service.
//
//   ZoomMark          the blue tile and the white camera of Zoom
//   TeamsMark         the purple plate with its T and a person behind it, of Microsoft Teams
//   GoogleMeetMark    the camera of Google Meet, its body in four colors and its green lens
//   MeetingMark       a meeting of any service, or in a room: two people at a table, in the card's tone
//
// Each takes the props of an svg (aria-hidden, className) and size, as an icon of the page does (a menu
// draws it at 12 or 13 pixels), never shrunk by a row it stands in; without size, the box it is drawn in.

export function ZoomMark({ size, ...props }) {
	return (
		<svg width={size} height={size} style={{ flexShrink: 0, ...props.style }} viewBox="0 0 48 48" {...props}>
			<rect x="2" y="2" width="44" height="44" rx="11" fill="#0B5CFF" />
			<rect x="9.5" y="16" width="20" height="16" rx="4.5" fill="#fff" />
			<path d="M31 21.6 37.4 17.4c.9-.6 2.1 0 2.1 1.1v11c0 1.1-1.2 1.7-2.1 1.1L31 26.4z" fill="#fff" />
		</svg>
	);
}

export function TeamsMark({ size, ...props }) {
	return (
		<svg width={size} height={size} style={{ flexShrink: 0, ...props.style }} viewBox="0 0 48 48" {...props}>
			{/* the person behind the plate */}
			<circle cx="35.5" cy="12" r="5" fill="#7B83EB" />
			<path d="M27 19h14.5a3.5 3.5 0 0 1 3.5 3.5v10A8.5 8.5 0 0 1 36.5 41h0A9.5 9.5 0 0 1 27 31.5z" fill="#7B83EB" />
			<circle cx="23" cy="10.5" r="6.5" fill="#5059C9" />
			<path d="M15 18h18a3 3 0 0 1 3 3v11.5A11 11 0 0 1 25 43.5h0A11 11 0 0 1 14 32.5V19z" fill="#5059C9" />
			{/* the plate and its T */}
			<rect x="3" y="14" width="24" height="24" rx="3.5" fill="#4B53BC" />
			<path d="M9 19.5h12v3.4h-4.3V33h-3.4V22.9H9z" fill="#fff" />
		</svg>
	);
}

export function GoogleMeetMark({ size, ...props }) {
	return (
		<svg width={size} height={size} style={{ flexShrink: 0, ...props.style }} viewBox="0 0 48 48" {...props}>
			{/* the lens */}
			<path d="M31 19.5 40.6 12.2c1-.8 2.4-.1 2.4 1.2v21.2c0 1.3-1.4 2-2.4 1.2L31 28.5z" fill="#00832D" />
			{/* the body: a frame of four colors around a white middle */}
			<path d="M13 11h15a3 3 0 0 1 3 3v6H13z" fill="#FFBA00" />
			<path d="M13 11 4 20h9z" fill="#EA4335" />
			<path d="M4 20h9v8H4z" fill="#2684FC" />
			<path d="M4 28h9v9H7a3 3 0 0 1-3-3z" fill="#0066DA" />
			<path d="M13 28h18v6a3 3 0 0 1-3 3H13z" fill="#00AC47" />
			<path d="M24 20h7v8h-7z" fill="#00AC47" />
			<path d="M13 20h11v8H13z" fill="#fff" />
		</svg>
	);
}

export function MeetingMark({ size, ...props }) {
	return (
		<svg width={size} height={size} style={{ flexShrink: 0, ...props.style }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" {...props}>
			<circle cx="8" cy="7.5" r="2.6" />
			<circle cx="16" cy="7.5" r="2.6" />
			<path d="M3.5 15.5c.6-2.3 2.4-3.6 4.5-3.6s3.9 1.3 4.5 3.6" />
			<path d="M11.5 15.5c.6-2.3 2.4-3.6 4.5-3.6s3.9 1.3 4.5 3.6" />
			<path d="M2.5 18.5h19" />
		</svg>
	);
}

// the mark of a service, and whether it is a brand's (drawn in its own colors on a white tile)
export const MEETING_MARK_BY_SERVICE = Object.freeze({
	zoom: { Mark: ZoomMark, isLogo: true },
	teams: { Mark: TeamsMark, isLogo: true },
	googleMeet: { Mark: GoogleMeetMark, isLogo: true },
	general: { Mark: MeetingMark, isLogo: false },
});
