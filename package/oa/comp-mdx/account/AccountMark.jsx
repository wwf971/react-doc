// The mark of an account (AccountData.js): the first letter of its title on a color of its own (the
// same title, the same color), so accounts are told apart at a glance; no picture of the site is
// fetched (which sites one has accounts at is nobody's business). One component per letter and color.

const COLOR_LIST = ['#2563eb', '#0f766e', '#b45309', '#7c3aed', '#be123c', '#15803d', '#0369a1', '#a16207'];
const markByKey = new Map();

function letterOf(title) {
	const first = [...String(title ?? '').trim()][0] ?? '';
	return first ? first.toUpperCase() : '';
}

function colorOf(title) {
	let hash = 0;
	for (const char of String(title ?? '').trim().toLowerCase()) hash = (hash * 31 + char.codePointAt(0)) >>> 0;
	return COLOR_LIST[hash % COLOR_LIST.length];
}

function KeyMark() {
	return (
		<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
			<circle cx="7.5" cy="15.5" r="4.5" />
			<path d="M10.7 12.3 20 3M16 7l3 3M14 9l2 2" />
		</svg>
	);
}

// the mark of an account by its title: { Mark, isLogo }
export function accountMarkOf(card) {
	const letter = letterOf(card?.title);
	if (!letter) return { Mark: KeyMark, isLogo: false };
	const color = colorOf(card.title);
	const key = `${letter}:${color}`;
	if (!markByKey.has(key)) {
		const Mark = () => (
			<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false">
				<rect x="2" y="2" width="36" height="36" rx="9" fill={color} />
				<text x="20" y="27" textAnchor="middle" fontFamily="system-ui, -apple-system, Segoe UI, sans-serif" fontWeight="700" fontSize="19" fill="#fff">{letter}</text>
			</svg>
		);
		markByKey.set(key, { Mark, isLogo: true });
	}
	return markByKey.get(key);
}
