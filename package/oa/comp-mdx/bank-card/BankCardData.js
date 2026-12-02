import { OA_CARD_DESCRIPTION_FIELD } from '../oa-card/oa-card-data.js';

// The bank card (doc/sealed.md#a-bank-card): a card of the package whose number, expiry, security code,
// holder, notes and entries of its own are sealed (oa-sealed-card.js); its title and its type are kept
// in the clear, and the last four digits of its number too where the card says so. Pure.
//
// Its type is the network of the card, chosen from those commonly seen (BANK_CARD_BRAND_LIST), or read
// from the number while none is chosen (bankCardBrandOf: the first digits). The type says how its
// number is written (the groups of its digits), how many digits its security code has and what it is
// called on the card (CVV, CVC, CID).

// the networks: pattern (the first digits), lengthList (of a number), groupList (the digits of each
// group as written: the last group takes what is left), codeLength (of the security code), codeName
export const BANK_CARD_BRAND_LIST = Object.freeze([
	{ id: 'visa', label: 'Visa', pattern: /^4/, lengthList: [13, 16, 19], groupList: [4, 4, 4, 4], codeLength: 3, codeName: 'CVV' },
	{ id: 'mastercard', label: 'Mastercard', pattern: /^(5[1-5]|222[1-9]|22[3-9]\d|2[3-6]\d\d|27[01]\d|2720)/, lengthList: [16], groupList: [4, 4, 4, 4], codeLength: 3, codeName: 'CVC' },
	{ id: 'amex', label: 'American Express', pattern: /^3[47]/, lengthList: [15], groupList: [4, 6, 5], codeLength: 4, codeName: 'CID' },
	{ id: 'jcb', label: 'JCB', pattern: /^(352[89]|35[3-8]\d)/, lengthList: [16, 17, 18, 19], groupList: [4, 4, 4, 4], codeLength: 3, codeName: 'CAV2' },
	{ id: 'unionpay', label: 'UnionPay', pattern: /^62/, lengthList: [16, 17, 18, 19], groupList: [4, 4, 4, 4], codeLength: 3, codeName: 'CVN2' },
	{ id: 'discover', label: 'Discover', pattern: /^(6011|65|64[4-9])/, lengthList: [16, 19], groupList: [4, 4, 4, 4], codeLength: 3, codeName: 'CID' },
	{ id: 'diners', label: 'Diners Club', pattern: /^(30[0-5]|309|36|3[89])/, lengthList: [14, 16, 19], groupList: [4, 6, 4], codeLength: 3, codeName: 'CVV' },
	{ id: 'maestro', label: 'Maestro', pattern: /^(5018|5020|5038|5893|6304|6759|676[1-3])/, lengthList: [12, 13, 14, 15, 16, 17, 18, 19], groupList: [4, 4, 4, 4], codeLength: 3, codeName: 'CVC' },
	{ id: 'other', label: 'Other', pattern: null, lengthList: [], groupList: [4, 4, 4, 4], codeLength: 0, codeName: '' },
]);
export const BANK_CARD_BRAND_BY_ID = Object.freeze(Object.fromEntries(BANK_CARD_BRAND_LIST.map((brand) => [brand.id, brand])));

export const bankCardDigitsOf = (text) => String(text ?? '').replace(/\D/g, '');

// the type a number is of, by its first digits; null when none of them (or too few digits to tell)
export function bankCardBrandOf(number) {
	const digits = bankCardDigitsOf(number);
	if (digits.length < 2) return null;
	return BANK_CARD_BRAND_LIST.find((brand) => brand.pattern?.test(digits)) ?? null;
}

// whether a number passes the check of its last digit (Luhn): a digit mistyped is found
export function bankCardLuhnIs(number) {
	const digits = bankCardDigitsOf(number);
	if (digits.length < 12) return false;
	let sum = 0;
	for (let index = 0; index < digits.length; index++) {
		let digit = Number(digits[digits.length - 1 - index]);
		if (index % 2 === 1) {
			digit *= 2;
			if (digit > 9) digit -= 9;
		}
		sum += digit;
	}
	return sum % 10 === 0;
}

// the type a card is of: the one chosen, else the one its number reads as
export const bankCardBrandOfCard = (card) => BANK_CARD_BRAND_BY_ID[card?.brand] ?? bankCardBrandOf(card?.number) ?? null;

// a number in the groups of its type: 4242 4242 4242 4242, 3782 822463 10005
export function bankCardNumberFormat(number, brand = bankCardBrandOf(number)) {
	const digits = bankCardDigitsOf(number);
	if (!digits) return String(number ?? '').trim();
	const groupList = brand?.groupList ?? [4, 4, 4, 4];
	const partList = [];
	let offset = 0;
	for (const [index, size] of groupList.entries()) {
		if (offset >= digits.length) break;
		const isLast = index === groupList.length - 1;
		partList.push(digits.slice(offset, isLast ? undefined : offset + size));
		offset += size;
	}
	return partList.join(' ');
}

// a number as shown while it is not revealed: its last four digits after dots, whatever its groups
// (•••• 0005), as wallets and statements write it
export function bankCardNumberMasked(number) {
	const digits = bankCardDigitsOf(number);
	if (digits.length < 5) return digits ? '•'.repeat(digits.length) : '';
	return `•••• ${digits.slice(-4)}`;
}

// the last four digits of a number ('' when it has too few to keep any back)
export const bankCardNumberEnd = (number) => {
	const digits = bankCardDigitsOf(number);
	return digits.length >= 12 ? digits.slice(-4) : '';
};

// ---------- the expiry: a month, YYYY-MM ----------

// a month as typed or kept, read: 2028-09, 09/28, 9/2028, 0928, 092028 -> '2028-09'; '' when it is none
export function bankCardExpiryRead(text) {
	const value = String(text ?? '').trim();
	if (!value) return '';
	let match = /^(\d{4})-(\d{1,2})$/.exec(value);
	if (match) return monthText(Number(match[1]), Number(match[2]));
	match = /^(\d{1,2})\s*[/\-.]\s*(\d{2}|\d{4})$/.exec(value) ?? /^(\d{2})(\d{2}|\d{4})$/.exec(value);
	if (match) return monthText(Number(match[2].length === 2 ? `20${match[2]}` : match[2]), Number(match[1]));
	return '';
}

const monthText = (year, month) => (month >= 1 && month <= 12 && year >= 1900 ? `${year}-${String(month).padStart(2, '0')}` : '');

// a month as a card prints it: 09/28
export function bankCardExpiryText(value) {
	const kept = bankCardExpiryRead(value);
	return kept ? `${kept.slice(5, 7)}/${kept.slice(2, 4)}` : String(value ?? '');
}

// whether a card has expired by a day (the last day of its month is still good)
export function bankCardExpiryIsPast(value, today = new Date()) {
	const kept = bankCardExpiryRead(value);
	if (!kept) return false;
	const nowMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
	return kept < nowMonth;
}

// ---------- how it is drawn: its views, the color of the card in hand ----------

// the views of a block of it (expose.blockViewList, view= on its marker): its entries, as every card of
// oa, or the card in hand (BankCardFace.jsx), its values where a card has them
export const BANK_CARD_VIEW_LIST = Object.freeze([
	{ id: 'entries', label: 'Entries', description: 'a label and its value per row, as every card of oa' },
	{ id: 'card', label: 'Physical card', description: 'the card in hand: its chip, its number, its expiry and name where a card has them, its security code on its back' },
]);

// the colors of a card in hand; isLight: drawn with dark ink. A card says none: its network's
export const BANK_CARD_FINISH_LIST = Object.freeze([
	{ id: 'black', label: 'Black' },
	{ id: 'navy', label: 'Navy' },
	{ id: 'blue', label: 'Blue' },
	{ id: 'green', label: 'Green' },
	{ id: 'burgundy', label: 'Burgundy' },
	{ id: 'purple', label: 'Purple' },
	{ id: 'orange', label: 'Orange', isLight: true },
	{ id: 'silver', label: 'Silver', isLight: true },
	{ id: 'gold', label: 'Gold', isLight: true },
	{ id: 'white', label: 'White', isLight: true },
]);
export const BANK_CARD_FINISH_BY_ID = Object.freeze(Object.fromEntries(BANK_CARD_FINISH_LIST.map((finish) => [finish.id, finish])));
const BANK_CARD_FINISH_OF_BRAND = Object.freeze({ visa: 'navy', mastercard: 'black', amex: 'blue', jcb: 'green', unionpay: 'burgundy', discover: 'orange', diners: 'silver', maestro: 'blue', other: 'black' });

// the color a card is drawn in: its own, else its network's
export const bankCardFinishOf = (card) => BANK_CARD_FINISH_BY_ID[card?.finish] ?? BANK_CARD_FINISH_BY_ID[BANK_CARD_FINISH_OF_BRAND[bankCardBrandOfCard(card)?.id ?? 'other']];

// ---------- the kind ----------

// why a value of a card is not as its type says ('' when it is, or nothing can be told)
function problemOf(id, value, card) {
	const text = String(value ?? '').trim();
	if (!text) return '';
	const brand = bankCardBrandOfCard(card);
	if (id === 'number') {
		const digits = bankCardDigitsOf(text);
		if (digits.length !== text.replace(/[\s-]/g, '').length) return 'A number of digits only.';
		if (brand?.lengthList.length && !brand.lengthList.includes(digits.length)) return `A ${brand.label} number has ${brand.lengthList.join(', ')} digits; this one ${digits.length}.`;
		if (!bankCardLuhnIs(digits)) return 'Its last digit does not check out (Luhn): a digit may be mistyped.';
		const read = bankCardBrandOf(digits);
		if (card?.brand && card.brand !== 'other' && read && read.id !== card.brand) return `The number reads as ${read.label}, the card says ${BANK_CARD_BRAND_BY_ID[card.brand]?.label ?? card.brand}.`;
		return '';
	}
	if (id === 'securityCode') {
		if (!/^\d+$/.test(text)) return 'A security code of digits only.';
		if (brand?.codeLength && text.length !== brand.codeLength) return `The ${brand.codeName} of a ${brand.label} card has ${brand.codeLength} digits.`;
		return '';
	}
	if (id === 'expiry') {
		if (!bankCardExpiryRead(text)) return 'Not read as a month.';
		if (bankCardExpiryIsPast(text)) return 'It has expired.';
	}
	return '';
}

const SECRET_DOT_LIST = '•••';

export const BANK_CARD_KIND = Object.freeze({
	name: 'bankCard',
	label: 'Bank card',
	tone: 'seal',
	familyLabelList: ['Sealed', 'Bank card'],
	titleDefault: 'Bank card',
	// the type, drawn as the mark of the card: chosen at the mark while the card is edited
	markChoiceId: 'brand',
	fieldList: Object.freeze([
		{ id: 'title', label: 'Card', placeholder: 'what it is: e.g. MUFG Visa', isClear: true, nameList: ['Name', 'Title'] },
		{
			id: 'brand', label: 'Card type', kind: 'choice', isClear: true,
			valueList: BANK_CARD_BRAND_LIST.map((brand) => brand.id), valueLabelById: Object.fromEntries(BANK_CARD_BRAND_LIST.map((brand) => [brand.id, brand.label])),
			defaultLabel: 'Read from the number', nameList: ['Type', 'Network', 'Brand'],
		},
		{
			id: 'numberEndShown', label: 'Last four digits', kind: 'choice', isClear: true,
			valueList: ['shown'], valueLabelById: { shown: 'Kept in the clear: shown while it is locked' }, defaultLabel: 'Sealed with the rest',
		},
		{
			// the color of the card in hand: offered in that view alone (viewIdList)
			id: 'finish', label: 'Color', kind: 'choice', isClear: true, viewIdList: ['card'],
			valueList: BANK_CARD_FINISH_LIST.map((finish) => finish.id), valueLabelById: Object.fromEntries(BANK_CARD_FINISH_LIST.map((finish) => [finish.id, finish.label])),
			defaultLabel: 'The network\'s', nameList: ['Colour', 'Finish'],
		},
		{
			id: 'number', label: 'Number', placeholder: 'the digits on the card', isSecret: true, isCopied: true,
			nameList: ['Card number', 'PAN', 'カード番号'],
			shownOf: (value, card) => bankCardNumberFormat(value, bankCardBrandOfCard(card)),
			maskOf: (value) => bankCardNumberMasked(value),
			copyTextOf: (value) => bankCardDigitsOf(value) || String(value),
			problemOf: (value, card) => problemOf('number', value, card),
		},
		{
			id: 'expiry', label: 'Expires', kind: 'month', placeholder: 'Choose the month', isCopied: true,
			nameList: ['Expiry', 'Expiration', 'Valid thru', 'Good thru', '有効期限'],
			shownOf: (value) => bankCardExpiryText(value),
			copyTextOf: (value) => bankCardExpiryText(value),
			problemOf: (value, card) => problemOf('expiry', value, card),
		},
		{
			id: 'securityCode', label: 'Security code', placeholder: 'the digits on its back', isSecret: true, isCopied: true,
			nameList: ['CVV', 'CVC', 'CVV2', 'CVC2', 'CID', 'CAV2', 'CVN2', 'Security number', 'セキュリティコード'],
			labelOf: (card) => {
				const brand = bankCardBrandOfCard(card);
				return brand?.codeName ? `Security code (${brand.codeName})` : 'Security code';
			},
			maskOf: () => SECRET_DOT_LIST,
			problemOf: (value, card) => problemOf('securityCode', value, card),
		},
		{ id: 'holder', label: 'Name on card', placeholder: 'as printed', isCopied: true, nameList: ['Cardholder', 'Holder', 'Name on the card', '名義'] },
		{ ...OA_CARD_DESCRIPTION_FIELD, label: 'Notes', nameList: ['Notes', 'Description', 'About', 'Memo'] },
	]),
	// what is typed, as the card keeps it: a number its digits, a code its digits, a month YYYY-MM
	normalizeMore: (id, value) => {
		if (id === 'number' && /^[\d\s-]+$/.test(value)) return bankCardDigitsOf(value);
		if (id === 'securityCode') return value.replace(/\s/g, '');
		if (id === 'expiry') return bankCardExpiryRead(value) || value;
		return undefined;
	},
	// the type read from the number while none is chosen, kept in the clear with the title
	sealPrepare: (card) => {
		if (card.brand || !card.number) return card;
		const brand = bankCardBrandOf(card.number);
		return brand ? { ...card, brand: brand.id } : card;
	},
	sealDerive: (card) => [['numberEnd', card.numberEndShown === 'shown' ? bankCardNumberEnd(card.number) : '']],
	sealDerivedKeyList: ['numberEnd'],
	// locked: the last digits stay while the card keeps them in the clear (set while it is locked, they are
	// written once it is opened again in its edit mode)
	sealDeriveLocked: (card, derived) => [['numberEnd', card.numberEndShown === 'shown' ? derived.numberEnd ?? '' : '']],
	// what a locked card shows: the last four digits kept in the clear
	lockedLineOf: (derived, card) => (derived.numberEnd ? `•••• ${derived.numberEnd}` : ''),
	sourceRaw: 'title: Bank card\n',
});
