import { OA_CARD_DESCRIPTION_FIELD, OA_CARD_URL_FIELD } from '../oa-card/oa-card-data.js';
import { oaSealRandomText } from '../seal/oa-seal.js';
import { oaTotpKeyRead } from './oa-totp.js';

// An account (doc/sealed.md#an-account): how one signs in somewhere, a site most often: its user name,
// its password, the key of its one-time codes, notes and entries of its own, all sealed
// (oa-sealed-card.js); its title and its site are kept in the clear, so a locked card says what it is
// for, and Open goes to the site. Pure.

// a password drawn: letters of both cases, digits and a few marks, each sort at least once
const PASSWORD_LOWER = 'abcdefghijkmnopqrstuvwxyz';
const PASSWORD_UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const PASSWORD_DIGIT = '23456789';
const PASSWORD_MARK = '-_.!@#%+=';
export function accountPasswordGenerate(length = 20) {
	const all = PASSWORD_LOWER + PASSWORD_UPPER + PASSWORD_DIGIT + PASSWORD_MARK;
	for (;;) {
		const text = oaSealRandomText(all, length);
		if ([PASSWORD_LOWER, PASSWORD_UPPER, PASSWORD_DIGIT, PASSWORD_MARK].every((set) => [...text].some((char) => set.includes(char)))) return text;
	}
}

// the key of one-time codes as kept: an otpauth:// link as given, a base32 text in groups of four
function otpKeyNormalize(value) {
	if (/^otpauth:/i.test(value)) return value;
	const compact = value.toUpperCase().replace(/[\s-]/g, '').replace(/=+$/, '');
	return /^[A-Z2-7]+$/.test(compact) ? compact.replace(/(.{4})(?=.)/g, '$1 ') : value;
}

export const ACCOUNT_KIND = Object.freeze({
	name: 'account',
	label: 'Account',
	tone: 'seal',
	familyLabelList: ['Sealed', 'Account'],
	titleDefault: 'Account',
	// Open: the site, a click away
	joinUrlOf: (card) => String(card.url ?? '').trim(),
	joinLabel: 'Open',
	fieldList: Object.freeze([
		{ id: 'title', label: 'Account', placeholder: 'what it is for: e.g. GitHub', isClear: true, nameList: ['Name', 'Title', 'Service'] },
		{ ...OA_CARD_URL_FIELD, label: 'Site', placeholder: 'e.g. https://github.com/login', isClear: true, nameList: ['Site', 'URL', 'Link', 'Website', 'Web site', 'Address', 'Login URL', 'サイト'] },
		{ id: 'username', label: 'User name', placeholder: 'how one signs in: a name, an email', isCopied: true, nameList: ['Username', 'User', 'Login', 'Login ID', 'ID', 'User ID', 'Account name', 'ユーザー名', 'ログインID'] },
		{
			id: 'password', label: 'Password', placeholder: 'its password', isSecret: true, isCopied: true, nameList: ['Pass', 'Passcode', 'パスワード'],
			maskOf: () => '••••••••••',
			// a new password drawn, beside the value open (20 characters: letters, digits, marks)
			toolList: [{ id: 'generate', iconName: 'generate', title: 'Draw a new password: 20 letters, digits and marks', valueOf: () => accountPasswordGenerate(20) }],
		},
		{
			id: 'otpKey', label: 'One-time code', placeholder: 'the key the site gave (base32, or an otpauth:// link)', isSecret: true, display: 'totp',
			nameList: ['TOTP', '2FA', '2FA key', 'OTP', 'OTP key', 'Authenticator', 'Authenticator key', 'Two-step key', 'ワンタイムパスワード'],
			problemOf: (value) => {
				const read = oaTotpKeyRead(value);
				return String(value ?? '').trim() && read.code !== 0 ? read.message : '';
			},
		},
		{ ...OA_CARD_DESCRIPTION_FIELD, label: 'Notes', nameList: ['Notes', 'Description', 'About', 'Memo', 'Recovery codes'] },
	]),
	normalizeMore: (id, value) => (id === 'otpKey' && value ? otpKeyNormalize(value) : undefined),
	sourceRaw: 'title: Account\nurl: \n',
});
