// Sealed values (doc/sealed.md): what a card keeps secret is encrypted in the page, with a key derived
// from a passphrase the reader gives; the passphrase is never kept, by the page nor by the document.
// The document holds the seal alone, and what the card keeps in the clear (its title, the type of a
// bank card, the site of an account). Pure: no React, no page; WebCrypto (globalThis.crypto.subtle),
// in a browser and in node.
//
// a seal, as the yaml of a card keeps it (its key `seal`, after everything else):
//   cipher     passphrase-aes-gcm      the only cipher so far (OA_SEAL_CIPHER_LIST)
//   kdf        pbkdf2-sha256           how the key is derived from the passphrase
//   iteration  600000                  its rounds (OA_SEAL_ITERATION)
//   salt       base64, 16 bytes        drawn when a passphrase is set, kept while it stays
//   iv         base64, 12 bytes        drawn at every write
//   data       base64                  AES-GCM-256 of the sealed text (utf-8), its tag at the end
// the additional data of AES-GCM is the line `oa-seal 1|cipher|kdf|iteration|salt`: a seal whose
// parameters were changed in the document does not open, it is not read weaker.
//
// The key of a seal is known by its parameters (oaSealKeyIdOf): every write with one passphrase keeps
// the salt, so a page that derived the key once opens the next version of the card without asking.

export const OA_SEAL_CIPHER = 'passphrase-aes-gcm';
export const OA_SEAL_KDF = 'pbkdf2-sha256';
// OWASP (2023) for PBKDF2-HMAC-SHA256: a guess costs this many rounds of whoever attacks a document
export const OA_SEAL_ITERATION = 600000;
export const OA_SEAL_ITERATION_MIN = 1000;
export const OA_SEAL_CIPHER_LIST = Object.freeze([
	{ id: OA_SEAL_CIPHER, label: 'A passphrase, AES-GCM', note: 'a key of 256 bits derived from the passphrase (PBKDF2-SHA-256), the text encrypted and checked with AES-GCM' },
]);
// a passphrase weaker than this is refused, weaker than the second one warned of (bits, oaSealPassphraseBits)
export const OA_SEAL_BITS_MIN = 40;
export const OA_SEAL_BITS_GOOD = 64;

const SALT_LENGTH = 16;
const IV_LENGTH = 12;
const AAD_HEAD = 'oa-seal 1';

const subtleGet = () => {
	const subtle = globalThis.crypto?.subtle;
	if (!subtle) throw new Error('this page has no WebCrypto: a sealed value needs a secure page (https or localhost)');
	return subtle;
};

// ---------- base64 ----------

export function oaSealBase64Of(bytes) {
	let binary = '';
	for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
	return btoa(binary);
}

export function oaSealBytesOf(base64) {
	const binary = atob(String(base64 ?? ''));
	const bytes = new Uint8Array(binary.length);
	for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
	return bytes;
}

const randomBytes = (length) => globalThis.crypto.getRandomValues(new Uint8Array(length));

// ---------- the seal as written ----------

// a seal as the yaml of a card has it, checked: null when it is none (absent, or not a seal of this
// format: the card shows why, oaSealProblemOf)
export function oaSealRead(value) {
	return oaSealProblemOf(value) ? null : {
		cipher: String(value.cipher), kdf: String(value.kdf), iteration: Number(value.iteration),
		salt: String(value.salt), iv: String(value.iv), data: String(value.data),
	};
}

// why a value is no seal this page opens ('' when it is one)
export function oaSealProblemOf(value) {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return 'the seal is not a mapping';
	if (value.cipher !== OA_SEAL_CIPHER) return `the seal names a cipher this page does not have (${value.cipher ?? 'none'})`;
	if (value.kdf !== OA_SEAL_KDF) return `the seal names a derivation this page does not have (${value.kdf ?? 'none'})`;
	const iteration = Number(value.iteration);
	if (!Number.isInteger(iteration) || iteration < OA_SEAL_ITERATION_MIN) return `the seal names ${value.iteration} rounds: at least ${OA_SEAL_ITERATION_MIN}`;
	for (const key of ['salt', 'iv', 'data']) {
		if (typeof value[key] !== 'string' || !/^[A-Za-z0-9+/]+=*$/.test(value[key])) return `the ${key} of the seal is not base64`;
	}
	return '';
}

// the key a seal opens with, by its parameters: one per passphrase and salt
export const oaSealKeyIdOf = (seal) => `${seal.kdf}:${seal.iteration}:${seal.salt}`;

const aadOf = (seal) => new TextEncoder().encode(`${AAD_HEAD}|${seal.cipher}|${seal.kdf}|${seal.iteration}|${seal.salt}`);

// ---------- the key ----------

// a passphrase as it is derived from: its unicode composed one way (a word typed on another keyboard
// is the same), never trimmed (a space typed is part of it)
export const oaSealPassphraseNorm = (text) => String(text ?? '').normalize('NFC');

// the key of a passphrase and a salt: AES-GCM 256, not extractable (the page encrypts and decrypts with
// it, and cannot read it out)
export async function oaSealKeyDerive(passphrase, { salt, iteration = OA_SEAL_ITERATION }) {
	const subtle = subtleGet();
	const base = await subtle.importKey('raw', new TextEncoder().encode(oaSealPassphraseNorm(passphrase)), 'PBKDF2', false, ['deriveKey']);
	return subtle.deriveKey(
		{ name: 'PBKDF2', hash: 'SHA-256', salt: typeof salt === 'string' ? oaSealBytesOf(salt) : salt, iterations: iteration },
		base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
	);
}

// ---------- sealing and opening ----------

// a text sealed with a key: the parameters of the key kept (keyParam: { salt, iteration }), a new iv
export async function oaSealWrite(key, keyParam, text) {
	const seal = { cipher: OA_SEAL_CIPHER, kdf: OA_SEAL_KDF, iteration: keyParam.iteration, salt: keyParam.salt, iv: oaSealBase64Of(randomBytes(IV_LENGTH)), data: '' };
	const encrypted = await subtleGet().encrypt({ name: 'AES-GCM', iv: oaSealBytesOf(seal.iv), additionalData: aadOf(seal) }, key, new TextEncoder().encode(String(text ?? '')));
	return { ...seal, data: oaSealBase64Of(new Uint8Array(encrypted)) };
}

// the text of a seal with its key: { code, message, data: text }; -1 when the key is not its key (or the
// seal was changed): AES-GCM tells, nothing else is compared
export async function oaSealTextOf(key, seal) {
	try {
		const plain = await subtleGet().decrypt({ name: 'AES-GCM', iv: oaSealBytesOf(seal.iv), additionalData: aadOf(seal) }, key, oaSealBytesOf(seal.data));
		return { code: 0, message: '', data: new TextDecoder().decode(plain) };
	} catch {
		return { code: -1, message: 'not the passphrase of this card' };
	}
}

// a passphrase set: a salt drawn, the key derived, the text sealed -> { seal, key, keyId }
export async function oaSealCreate(passphrase, text, { iteration = OA_SEAL_ITERATION } = {}) {
	const keyParam = { salt: oaSealBase64Of(randomBytes(SALT_LENGTH)), iteration };
	const key = await oaSealKeyDerive(passphrase, keyParam);
	const seal = await oaSealWrite(key, keyParam, text);
	return { seal, key, keyId: oaSealKeyIdOf(seal) };
}

// a seal opened with a passphrase: { code, message, data: { text, key, keyId } }
export async function oaSealOpen(seal, passphrase) {
	const key = await oaSealKeyDerive(passphrase, seal);
	const opened = await oaSealTextOf(key, seal);
	if (opened.code !== 0) return opened;
	return { code: 0, message: '', data: { text: opened.data, key, keyId: oaSealKeyIdOf(seal) } };
}

// the passphrase changed: opened with the current one, sealed again with the new one (a new salt: the
// key of before opens nothing written after) -> { code, message, data: { seal, key, keyId, text } }
export async function oaSealPassphraseChange(seal, passphraseNow, passphraseNew, { iteration = OA_SEAL_ITERATION } = {}) {
	const opened = await oaSealOpen(seal, passphraseNow);
	if (opened.code !== 0) return { code: -1, message: 'the current passphrase is not the passphrase of this card' };
	const problem = oaSealPassphraseProblem(passphraseNew);
	if (problem) return { code: -1, message: problem };
	const made = await oaSealCreate(passphraseNew, opened.data.text, { iteration });
	return { code: 0, message: '', data: { ...made, text: opened.data.text } };
}

// ---------- passphrases ----------

// how hard a passphrase is to guess, in bits: its length times what each character may be, by the
// sorts it has (lower case, upper case, digits, marks, anything else); a character repeated or a run
// (abc, 123) counts little. A passphrase of words alone (correct horse battery staple) is guessed word
// by word: about 11 bits a word (a list of a few thousand common words). An estimate for a warning,
// not a proof
const WORD_BITS = 11;
export function oaSealPassphraseBits(text) {
	const charBits = oaSealPassphraseCharBits(text);
	const wordList = oaSealPassphraseNorm(text).trim().split(/[\s\-_.]+/);
	const isWords = wordList.length > 1 && wordList.every((word) => /^\p{L}+$/u.test(word));
	return isWords ? Math.min(charBits, wordList.length * WORD_BITS) : charBits;
}

function oaSealPassphraseCharBits(text) {
	const value = oaSealPassphraseNorm(text);
	if (!value) return 0;
	let pool = 0;
	if (/[a-z]/.test(value)) pool += 26;
	if (/[A-Z]/.test(value)) pool += 26;
	if (/[0-9]/.test(value)) pool += 10;
	if (/[ -/:-@[-`{-~]/.test(value)) pool += 33;
	if (/[^\x20-\x7e]/.test(value)) pool += 100;
	const perChar = Math.log2(Math.max(pool, 2));
	const charList = [...value];
	let bits = 0;
	for (let index = 0; index < charList.length; index++) {
		const code = charList[index].codePointAt(0);
		const before = index ? charList[index - 1].codePointAt(0) : null;
		const isRepeat = before === code;
		const isRun = before !== null && Math.abs(code - before) === 1;
		bits += isRepeat || isRun ? 1 : perChar;
	}
	return Math.round(bits);
}

// why a passphrase cannot seal a card ('' when it can): too weak to stand a guess of the document
export function oaSealPassphraseProblem(text) {
	const value = oaSealPassphraseNorm(text);
	if (!value) return 'A passphrase is needed.';
	const bits = oaSealPassphraseBits(value);
	if (bits < OA_SEAL_BITS_MIN) return `Too easy to guess (about ${bits} bits; at least ${OA_SEAL_BITS_MIN}): make it longer, or mix in other sorts of characters.`;
	return '';
}

// how strong a passphrase is, as shown: { bits, level: weak | fair | good, text }
export function oaSealPassphraseStrength(text) {
	const bits = oaSealPassphraseBits(text);
	const level = bits < OA_SEAL_BITS_MIN ? 'weak' : bits < OA_SEAL_BITS_GOOD ? 'fair' : 'good';
	const label = level === 'weak' ? 'Too easy to guess' : level === 'fair' ? 'Fair: longer is safer' : 'Strong';
	return { bits, level, text: label };
}

// a random passphrase: groups of letters and digits that are not mistaken for one another (no l, o,
// 0, 1), about 5 bits each: 6 groups of 4 are about 118 bits
const PASSPHRASE_ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';
export function oaSealPassphraseGenerate({ groupCount = 6, groupLength = 4 } = {}) {
	return Array.from({ length: groupCount }, () => oaSealRandomText(PASSPHRASE_ALPHABET, groupLength)).join('-');
}

// a text of characters drawn evenly from an alphabet (rejection sampling: no character more likely)
export function oaSealRandomText(alphabet, length) {
	const limit = 256 - (256 % alphabet.length);
	let text = '';
	while (text.length < length) {
		for (const byte of randomBytes(length * 2)) {
			if (byte < limit && text.length < length) text += alphabet[byte % alphabet.length];
		}
	}
	return text;
}
