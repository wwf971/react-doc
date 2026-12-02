// One-time codes of an authenticator (doc/sealed.md#an-account): the code a site asks for beside a
// password, computed from the key the site gave when two-step sign-in was set up (TOTP, RFC 6238: an
// HMAC of the count of periods since 1970). Pure: WebCrypto (globalThis.crypto.subtle).
//
// The key is kept as it was given: its base32 text (JBSW Y3DP EHPK 3PXP), or the otpauth:// link of its
// QR code, which may say other digits, another period or another hash.

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

// the bytes of a base32 text (RFC 4648): spaces, dashes and padding ignored, any case; null when it is none
export function oaTotpBase32Bytes(text) {
	const value = String(text ?? '').toUpperCase().replace(/[\s-]/g, '').replace(/=+$/, '');
	if (!value || /[^A-Z2-7]/.test(value)) return null;
	const byteList = [];
	let buffer = 0;
	let bitCount = 0;
	for (const char of value) {
		buffer = (buffer << 5) | BASE32_ALPHABET.indexOf(char);
		bitCount += 5;
		if (bitCount >= 8) {
			byteList.push((buffer >> (bitCount - 8)) & 0xff);
			bitCount -= 8;
		}
	}
	return new Uint8Array(byteList);
}

// the key as given, read: { secret (bytes), digits, period, algorithm, label } or null with why
//   answers { code, message, data }
export function oaTotpKeyRead(text) {
	const value = String(text ?? '').trim();
	if (!value) return { code: -1, message: 'No key.' };
	let secretText = value;
	let digits = 6;
	let period = 30;
	let algorithm = 'SHA-1';
	let label = '';
	if (/^otpauth:/i.test(value)) {
		let url;
		try {
			url = new URL(value);
		} catch {
			return { code: -1, message: 'Not read as an otpauth:// link.' };
		}
		if (url.host.toLowerCase() !== 'totp') return { code: -1, message: `An otpauth link of ${url.host}: only time-based codes (totp) are computed.` };
		secretText = url.searchParams.get('secret') ?? '';
		digits = Number(url.searchParams.get('digits') ?? 6);
		period = Number(url.searchParams.get('period') ?? 30);
		const hash = String(url.searchParams.get('algorithm') ?? 'SHA1').toUpperCase().replace('-', '');
		algorithm = { SHA1: 'SHA-1', SHA256: 'SHA-256', SHA512: 'SHA-512' }[hash] ?? '';
		label = decodeURIComponent(url.pathname.replace(/^\/+/, ''));
		if (!algorithm) return { code: -1, message: `A hash this page does not compute (${hash}).` };
	}
	const secret = oaTotpBase32Bytes(secretText);
	if (!secret || secret.length < 10) return { code: -1, message: 'Not read as a key: letters A–Z and digits 2–7, at least 16 of them.' };
	if (![6, 7, 8].includes(digits) || !(period >= 10 && period <= 120)) return { code: -1, message: 'The link says digits or a period this page does not compute.' };
	return { code: 0, message: '', data: { secret, digits, period, algorithm, label } };
}

// the code at a moment (ms), and how many seconds it stays: { code, message, data: { code, secondLeft, period } }
export async function oaTotpCodeAt(text, timeMs = Date.now()) {
	const read = oaTotpKeyRead(text);
	if (read.code !== 0) return read;
	const { secret, digits, period, algorithm } = read.data;
	const counter = Math.floor(timeMs / 1000 / period);
	const counterBytes = new Uint8Array(8);
	new DataView(counterBytes.buffer).setBigUint64(0, BigInt(counter));
	const subtle = globalThis.crypto.subtle;
	const key = await subtle.importKey('raw', secret, { name: 'HMAC', hash: algorithm }, false, ['sign']);
	const mac = new Uint8Array(await subtle.sign('HMAC', key, counterBytes));
	const offset = mac[mac.length - 1] & 0x0f;
	const binary = ((mac[offset] & 0x7f) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3];
	const code = String(binary % 10 ** digits).padStart(digits, '0');
	const secondLeft = period - (Math.floor(timeMs / 1000) % period);
	return { code: 0, message: '', data: { code, secondLeft, period } };
}

// a code as shown: in two halves, 123 456
export const oaTotpCodeText = (code) => (code.length >= 6 ? `${code.slice(0, Math.ceil(code.length / 2))} ${code.slice(Math.ceil(code.length / 2))}` : code);
