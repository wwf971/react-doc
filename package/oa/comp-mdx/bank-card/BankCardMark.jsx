// The marks of the bank card types (BankCardData.js: BANK_CARD_BRAND_LIST), simplified, in the colors
// the networks are known by, for a tile of the card (OaCard.jsx: a logo on a white tile), as the
// meetings draw the marks of their services (meeting/MeetingMark.jsx). A card of no type known draws a
// card. Each fills a square of 40.

const svgProps = { viewBox: '0 0 40 40', 'aria-hidden': true, focusable: false };

function VisaMark() {
	return (
		<svg {...svgProps}>
			<text x="20" y="25.5" textAnchor="middle" fontFamily="Arial, Helvetica, sans-serif" fontWeight="800" fontStyle="italic" fontSize="15" letterSpacing="-0.5" fill="#1a1f71">VISA</text>
			<rect x="7" y="29" width="26" height="2.4" rx="1.2" fill="#f7b600" />
		</svg>
	);
}

function MastercardMark() {
	return (
		<svg {...svgProps}>
			<circle cx="14.5" cy="20" r="10" fill="#eb001b" />
			<circle cx="25.5" cy="20" r="10" fill="#f79e1b" />
			<path d="M20 11.7a10 10 0 0 1 0 16.6a10 10 0 0 1 0-16.6z" fill="#ff5f00" />
		</svg>
	);
}

function AmexMark() {
	return (
		<svg {...svgProps}>
			<rect x="3" y="9" width="34" height="22" rx="3.5" fill="#2e77bc" />
			<text x="20" y="24.3" textAnchor="middle" fontFamily="Arial, Helvetica, sans-serif" fontWeight="800" fontSize="10" letterSpacing="0.3" fill="#fff">AMEX</text>
		</svg>
	);
}

function JcbMark() {
	const bar = (x, fill, letter) => (
		<g key={letter}>
			<rect x={x} y="9" width="10" height="22" rx="3" fill={fill} />
			<text x={x + 5} y="24" textAnchor="middle" fontFamily="Arial, Helvetica, sans-serif" fontWeight="800" fontSize="9" fill="#fff">{letter}</text>
		</g>
	);
	return <svg {...svgProps}>{[bar(4, '#0e4c96', 'J'), bar(15, '#e41e2b', 'C'), bar(26, '#0b8a40', 'B')]}</svg>;
}

function UnionPayMark() {
	return (
		<svg {...svgProps}>
			<path d="M8 9h9l-4 22H4z" fill="#e21836" />
			<path d="M17 9h9l-4 22h-9z" fill="#00447c" />
			<path d="M26 9h10l-4 22h-10z" fill="#007b84" />
		</svg>
	);
}

function DiscoverMark() {
	return (
		<svg {...svgProps}>
			<circle cx="20" cy="20" r="11" fill="#ff6000" />
			<text x="20" y="24.2" textAnchor="middle" fontFamily="Arial, Helvetica, sans-serif" fontWeight="800" fontSize="12" fill="#fff">D</text>
		</svg>
	);
}

function DinersMark() {
	return (
		<svg {...svgProps}>
			<circle cx="20" cy="20" r="12" fill="#0079be" />
			<circle cx="20" cy="20" r="8" fill="#fff" />
			<path d="M17.5 13.5a7 7 0 0 0 0 13zM22.5 13.5a7 7 0 0 1 0 13z" fill="#0079be" />
		</svg>
	);
}

function MaestroMark() {
	return (
		<svg {...svgProps}>
			<circle cx="14.5" cy="20" r="10" fill="#0099df" />
			<circle cx="25.5" cy="20" r="10" fill="#eb001b" />
			<path d="M20 11.7a10 10 0 0 1 0 16.6a10 10 0 0 1 0-16.6z" fill="#6c6bbd" />
		</svg>
	);
}

// a card: what a card of no type known (or Other) draws
function CardMark() {
	return (
		<svg {...svgProps}>
			<rect x="5" y="10" width="30" height="20" rx="3.5" fill="none" stroke="currentColor" strokeWidth="2.2" />
			<rect x="5" y="14.5" width="30" height="3.6" fill="currentColor" />
			<rect x="9" y="23" width="8" height="2.4" rx="1.2" fill="currentColor" />
		</svg>
	);
}

export const BANK_CARD_MARK_BY_BRAND = Object.freeze({
	visa: { Mark: VisaMark, isLogo: true },
	mastercard: { Mark: MastercardMark, isLogo: true },
	amex: { Mark: AmexMark, isLogo: true },
	jcb: { Mark: JcbMark, isLogo: true },
	unionpay: { Mark: UnionPayMark, isLogo: true },
	discover: { Mark: DiscoverMark, isLogo: true },
	diners: { Mark: DinersMark, isLogo: true },
	maestro: { Mark: MaestroMark, isLogo: true },
});
export const BANK_CARD_MARK_NONE = Object.freeze({ Mark: CardMark, isLogo: false });
