import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BANK_CARD_KIND, bankCardBrandOf, bankCardExpiryIsPast, bankCardExpiryRead, bankCardExpiryText, bankCardLuhnIs, bankCardNumberEnd, bankCardNumberFormat, bankCardNumberMasked } from './BankCardData.js';
import { oaTotpBase32Bytes, oaTotpCodeAt, oaTotpCodeText, oaTotpKeyRead } from '../account/oa-totp.js';

test('the type of a card is read from its first digits', () => {
	const typeOf = (number) => bankCardBrandOf(number)?.id ?? null;
	assert.equal(typeOf('4242 4242 4242 4242'), 'visa');
	assert.equal(typeOf('5555555555554444'), 'mastercard');
	assert.equal(typeOf('2221000000000009'), 'mastercard');
	assert.equal(typeOf('378282246310005'), 'amex');
	assert.equal(typeOf('3530111333300000'), 'jcb');
	assert.equal(typeOf('6200000000000005'), 'unionpay');
	assert.equal(typeOf('6011111111111117'), 'discover');
	assert.equal(typeOf('36227206271667'), 'diners');
	assert.equal(typeOf('6759649826438453'), 'maestro');
	assert.equal(typeOf('9'), null);
	assert.equal(typeOf('1234567890123'), null);
});

test('a number checked, written in the groups of its type, masked but its last four digits', () => {
	assert.ok(bankCardLuhnIs('4242424242424242'));
	assert.ok(!bankCardLuhnIs('4242424242424241'));
	assert.equal(bankCardNumberFormat('4242424242424242'), '4242 4242 4242 4242');
	assert.equal(bankCardNumberFormat('378282246310005'), '3782 822463 10005');
	assert.equal(bankCardNumberFormat('36227206271667'), '3622 720627 1667');
	assert.equal(bankCardNumberMasked('4242424242424242'), '•••• 4242');
	assert.equal(bankCardNumberMasked('378282246310005'), '•••• 0005');
	assert.equal(bankCardNumberEnd('4242 4242 4242 4242'), '4242');
	assert.equal(bankCardNumberEnd('4242'), '');
});

test('an expiry read however it is typed, kept as a month, printed as on a card', () => {
	assert.equal(bankCardExpiryRead('09/28'), '2028-09');
	assert.equal(bankCardExpiryRead('9/2028'), '2028-09');
	assert.equal(bankCardExpiryRead('0928'), '2028-09');
	assert.equal(bankCardExpiryRead('2028-9'), '2028-09');
	assert.equal(bankCardExpiryRead('13/28'), '');
	assert.equal(bankCardExpiryText('2028-09'), '09/28');
	assert.ok(bankCardExpiryIsPast('2026-10', new Date(2026, 10, 30)));
	assert.ok(!bankCardExpiryIsPast('2026-11', new Date(2026, 10, 30)));
});

test('what a value of a card says is wrong: a digit mistyped, a code too short, a card expired', () => {
	const fieldOf = (id) => BANK_CARD_KIND.fieldList.find((field) => field.id === id);
	assert.equal(fieldOf('number').problemOf('4242424242424242', {}), '');
	assert.match(fieldOf('number').problemOf('4242424242424241', {}), /Luhn/);
	assert.match(fieldOf('number').problemOf('4242424242424242', { brand: 'mastercard' }), /reads as Visa/);
	assert.match(fieldOf('securityCode').problemOf('123', { brand: 'amex' }), /4 digits/);
	assert.equal(fieldOf('securityCode').problemOf('1234', { brand: 'amex' }), '');
	assert.match(fieldOf('expiry').problemOf('2020-01', {}), /expired/);
	assert.equal(BANK_CARD_KIND.normalizeMore('number', '4242 4242-4242 4242'), '4242424242424242');
	assert.equal(BANK_CARD_KIND.normalizeMore('expiry', '09/28'), '2028-09');
});

// RFC 6238, appendix B: the key "12345678901234567890" (ASCII), 8 digits
const RFC_KEY_BASE32 = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
test('one-time codes as RFC 6238 computes them', async () => {
	assert.deepEqual([...oaTotpBase32Bytes('MZXW6===')], [...Buffer.from('foo')]);
	const uri = (time) => `otpauth://totp/Example:sato?secret=${RFC_KEY_BASE32}&digits=8&period=30`;
	for (const [seconds, code] of [[59, '94287082'], [1111111109, '07081804'], [1234567890, '89005924'], [20000000000, '65353130']]) {
		const result = await oaTotpCodeAt(uri(seconds), seconds * 1000);
		assert.equal(result.data.code, code, `at ${seconds}`);
	}
	const six = await oaTotpCodeAt(RFC_KEY_BASE32, 59 * 1000);
	assert.equal(six.data.code, '287082');
	assert.equal(six.data.secondLeft, 1);
	assert.equal(oaTotpCodeText('287082'), '287 082');
	assert.equal(oaTotpKeyRead('not a key!').code, -1);
	assert.equal(oaTotpKeyRead('otpauth://hotp/x?secret=GEZDGNBVGY3TQOJQ').code, -1);
	assert.equal(oaTotpKeyRead('gezd gnbv gy3t qojq').code, 0);
});
