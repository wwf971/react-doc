import { useId } from 'react';

// What a card in hand draws (BankCardFace.jsx), simplified as the marks of the card types are
// (BankCardMark.jsx), in the colors the networks are known by: the logo of its network at its bottom right,
// its chip, the sign of paying by touch. A logo printed on the card takes the ink of the card where the
// network prints it so (Visa, Discover, Diners Club: currentColor); the others keep their own colors.

const svgOf = (viewBox, children, label) => (
	<svg viewBox={viewBox} role="img" aria-label={label} focusable="false" preserveAspectRatio="xMaxYMax meet">{children}</svg>
);

const LOGO_BY_BRAND = {
	visa: () => svgOf('0 0 120 40', (
		<text x="118" y="34" textAnchor="end" fontFamily="Arial Black, Arial, Helvetica, sans-serif" fontWeight="900" fontStyle="italic" fontSize="40" letterSpacing="-1" fill="currentColor">VISA</text>
	), 'Visa'),
	mastercard: () => svgOf('0 0 100 62', (
		<>
			<circle cx="38" cy="31" r="28" fill="#eb001b" />
			<circle cx="62" cy="31" r="28" fill="#f79e1b" />
			<path d="M50 5.9a28 28 0 0 1 0 50.2a28 28 0 0 1 0-50.2z" fill="#ff5f00" />
		</>
	), 'Mastercard'),
	amex: () => svgOf('0 0 64 64', (
		<>
			<rect x="1" y="1" width="62" height="62" rx="5" fill="#2e77bc" stroke="#fff" strokeOpacity="0.85" strokeWidth="2" />
			<text x="32" y="29" textAnchor="middle" textLength="52" lengthAdjust="spacingAndGlyphs" fontFamily="Arial Black, Arial, Helvetica, sans-serif" fontWeight="900" fontSize="11" fill="#fff">AMERICAN</text>
			<text x="32" y="44" textAnchor="middle" textLength="50" lengthAdjust="spacingAndGlyphs" fontFamily="Arial Black, Arial, Helvetica, sans-serif" fontWeight="900" fontSize="11" fill="#fff">EXPRESS</text>
		</>
	), 'American Express'),
	jcb: () => svgOf('0 0 96 64', (
		<>
			{[['#0e4c96', 'J', 0], ['#e41e2b', 'C', 32], ['#0b8a40', 'B', 64]].map(([fill, letter, x]) => (
				<g key={letter}>
					<rect x={x} y="0" width="30" height="64" rx="8" fill={fill} />
					<text x={x + 15} y="42" textAnchor="middle" fontFamily="Arial Black, Arial, Helvetica, sans-serif" fontWeight="900" fontSize="26" fill="#fff">{letter}</text>
				</g>
			))}
		</>
	), 'JCB'),
	unionpay: () => svgOf('0 0 100 64', (
		<>
			<path d="M14 0h26l-12 64H2z" fill="#e21836" />
			<path d="M40 0h26l-12 64H28z" fill="#00447c" />
			<path d="M66 0h32l-12 64H54z" fill="#007b84" />
			<text x="52" y="58" textAnchor="middle" fontFamily="Arial, Helvetica, sans-serif" fontWeight="700" fontSize="13" fill="#fff">UnionPay</text>
		</>
	), 'UnionPay'),
	discover: () => svgOf('0 0 150 32', (
		<>
			<text x="0" y="25" fontFamily="Arial, Helvetica, sans-serif" fontWeight="800" fontSize="26" letterSpacing="0.5" fill="currentColor">DISC</text>
			<circle cx="80" cy="16" r="12" fill="#ff6000" />
			<text x="94" y="25" fontFamily="Arial, Helvetica, sans-serif" fontWeight="800" fontSize="26" letterSpacing="0.5" fill="currentColor">VER</text>
		</>
	), 'Discover'),
	diners: () => svgOf('0 0 140 48', (
		<>
			<circle cx="24" cy="24" r="22" fill="#0079be" />
			<circle cx="24" cy="24" r="15" fill="#fff" />
			<path d="M19.5 12.5a12 12 0 0 0 0 23zM28.5 12.5a12 12 0 0 1 0 23z" fill="#0079be" />
			<text x="54" y="22" fontFamily="Georgia, 'Times New Roman', serif" fontStyle="italic" fontSize="17" fill="currentColor">Diners</text>
			<text x="54" y="42" fontFamily="Georgia, 'Times New Roman', serif" fontStyle="italic" fontSize="17" fill="currentColor">Club</text>
		</>
	), 'Diners Club'),
	maestro: () => svgOf('0 0 100 62', (
		<>
			<circle cx="38" cy="31" r="28" fill="#0099df" />
			<circle cx="62" cy="31" r="28" fill="#eb001b" />
			<path d="M50 5.9a28 28 0 0 1 0 50.2a28 28 0 0 1 0-50.2z" fill="#6c6bbd" />
		</>
	), 'Maestro'),
};

// the logo of a network on a card, null for a card of no network known
export function BankCardLogo({ brandId }) {
	const Logo = LOGO_BY_BRAND[brandId];
	return Logo ? <Logo /> : null;
}

// the chip: gold, its contacts
export function BankCardChip() {
	const gradientId = `oa-bank-chip-${useId().replace(/:/g, '')}`;
	return (
		<svg viewBox="0 0 50 38" aria-hidden="true" focusable="false">
			<defs>
				<linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
					<stop offset="0" stopColor="#f6e3a1" />
					<stop offset="0.45" stopColor="#d9b25c" />
					<stop offset="1" stopColor="#a8823a" />
				</linearGradient>
			</defs>
			<rect x="0.75" y="0.75" width="48.5" height="36.5" rx="6.5" fill={`url(#${gradientId})`} stroke="#8c6a2a" strokeWidth="1.2" />
			<g fill="none" stroke="#8c6a2a" strokeWidth="1.1" opacity="0.85">
				<path d="M1 12.5h13M1 25.5h13M36 12.5h13M36 25.5h13" />
				<path d="M14 1v36M36 1v36" />
				<rect x="18" y="9" width="14" height="20" rx="3" />
				<path d="M14 19h4M32 19h4M25 1v8M25 29v8" />
			</g>
		</svg>
	);
}

// paying by touch: waves going out
export function BankCardContactless() {
	return (
		<svg viewBox="0 0 24 32" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
			<path d="M4 11.5a6 6 0 0 1 0 9" />
			<path d="M9 8a11 11 0 0 1 0 16" />
			<path d="M14 4.5a16 16 0 0 1 0 23" />
			<path d="M19 1a21 21 0 0 1 0 30" />
		</svg>
	);
}
