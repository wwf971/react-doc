import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	OA_SEAL_BITS_MIN, oaSealCreate, oaSealKeyIdOf, oaSealOpen, oaSealPassphraseBits, oaSealPassphraseChange, oaSealPassphraseGenerate, oaSealPassphraseProblem,
	oaSealProblemOf, oaSealRead, oaSealTextOf, oaSealWrite,
} from './oa-seal.js';
import { oaSealedKindClearOf, oaSealedPlainRawBuild, oaSealedSplit, oaSealedStoredBuild, oaSealedStoredRead } from './oa-sealed-card.js';
import { BANK_CARD_KIND } from '../bank-card/BankCardData.js';
import { ACCOUNT_KIND } from '../account/AccountData.js';
import { oaCardRead } from '../oa-card/oa-card-data.js';

// few rounds: the tests derive many keys (a card derives with OA_SEAL_ITERATION)
const iteration = 1000;
const passphrase = 'kq7m-3xpt-9wvd-hb4e';

test('a text sealed opens with its passphrase, and with no other', async () => {
	const { seal, keyId } = await oaSealCreate(passphrase, 'number: 4242424242424242\n', { iteration });
	assert.equal(oaSealProblemOf(seal), '');
	assert.equal(keyId, oaSealKeyIdOf(seal));
	const opened = await oaSealOpen(seal, passphrase);
	assert.equal(opened.code, 0);
	assert.equal(opened.data.text, 'number: 4242424242424242\n');
	assert.equal((await oaSealOpen(seal, `${passphrase}x`)).code, -1);
	// the same passphrase typed composed another way (é as e + ´) is the same passphrase
	const accented = await oaSealCreate('café au lait 2026 seven', 'x', { iteration });
	assert.equal((await oaSealOpen(accented.seal, 'café au lait 2026 seven')).code, 0);
});

test('a seal changed in the document does not open: not its data, nor its rounds or salt', async () => {
	const { seal } = await oaSealCreate(passphrase, 'secret', { iteration });
	const flip = (base64) => {
		const bytes = Buffer.from(base64, 'base64');
		bytes[0] ^= 1;
		return bytes.toString('base64');
	};
	assert.equal((await oaSealOpen({ ...seal, data: flip(seal.data) }, passphrase)).code, -1);
	assert.equal((await oaSealOpen({ ...seal, iv: flip(seal.iv) }, passphrase)).code, -1);
	// fewer rounds: another key, and the rounds are in the additional data anyway
	assert.equal((await oaSealOpen({ ...seal, iteration: 1001 }, passphrase)).code, -1);
	assert.match(oaSealProblemOf({ ...seal, iteration: 10 }), /at least 1000/);
	assert.match(oaSealProblemOf({ ...seal, cipher: 'rot13' }), /cipher/);
	assert.equal(oaSealRead({ ...seal, data: 'not base64!' }), null);
});

test('every write keeps the key: a new iv, the same salt, opened by the key once derived', async () => {
	const { seal, key } = await oaSealCreate(passphrase, 'one', { iteration });
	const next = await oaSealWrite(key, seal, 'two');
	assert.equal(next.salt, seal.salt);
	assert.notEqual(next.iv, seal.iv);
	assert.equal(oaSealKeyIdOf(next), oaSealKeyIdOf(seal));
	assert.equal((await oaSealTextOf(key, next)).data, 'two');
});

test('the passphrase changed: the current one is asked, the new one opens it, the old one no longer', async () => {
	const { seal } = await oaSealCreate(passphrase, 'kept', { iteration });
	const wrong = await oaSealPassphraseChange(seal, 'not it at all', 'another-pass-phrase-2026', { iteration });
	assert.equal(wrong.code, -1);
	const weak = await oaSealPassphraseChange(seal, passphrase, 'abc', { iteration });
	assert.equal(weak.code, -1);
	assert.match(weak.message, /easy to guess/);
	const changed = await oaSealPassphraseChange(seal, passphrase, 'another-pass-phrase-2026', { iteration });
	assert.equal(changed.code, 0);
	assert.notEqual(changed.data.seal.salt, seal.salt);
	assert.equal((await oaSealOpen(changed.data.seal, 'another-pass-phrase-2026')).data.text, 'kept');
	assert.equal((await oaSealOpen(changed.data.seal, passphrase)).code, -1);
});

test('a passphrase too easy to guess is refused; one drawn is strong', () => {
	assert.ok(oaSealPassphraseProblem(''));
	assert.ok(oaSealPassphraseProblem('password'));
	assert.ok(oaSealPassphraseProblem('aaaaaaaaaaaaaaaa'));
	assert.ok(oaSealPassphraseProblem('abcdefghijklmnop'));
	assert.equal(oaSealPassphraseProblem('correct horse battery staple'), '');
	// words are guessed as words: three common ones are too few
	assert.equal(oaSealPassphraseBits('a new passphrase for the cards'), 66);
	assert.ok(oaSealPassphraseProblem('apple banana cherry'));
	const drawn = oaSealPassphraseGenerate();
	assert.match(drawn, /^[a-z2-9]{4}(-[a-z2-9]{4}){5}$/);
	assert.ok(oaSealPassphraseBits(drawn) > 100);
	assert.ok(oaSealPassphraseBits('Tr0ub4dor&3') >= OA_SEAL_BITS_MIN);
});

test('a bank card split: its title and type in the clear, the rest sealed, joined back as it was', () => {
	const plain = 'title: Main card\nnumber: "4242424242424242"\nexpiry: 2028-09\nsecurityCode: "123"\nPIN hint: the year\nnumberEndShown: shown\n';
	const { clearRaw, sealedText, derivedList } = oaSealedSplit(BANK_CARD_KIND, plain);
	// the type read from the number is kept in the clear
	assert.deepEqual(oaCardRead(BANK_CARD_KIND, { raw: clearRaw }).brand, 'visa');
	assert.doesNotMatch(clearRaw, /4242|2028|123|PIN/);
	assert.match(sealedText, /4242424242424242/);
	assert.match(sealedText, /PIN hint/);
	assert.doesNotMatch(sealedText, /Main card/);
	assert.deepEqual(derivedList, [['numberEnd', '4242']]);
	const fakeSeal = { cipher: 'passphrase-aes-gcm', kdf: 'pbkdf2-sha256', iteration: 600000, salt: 'c2FsdA==', iv: 'aXY=', data: 'ZGF0YQ==' };
	const stored = oaSealedStoredBuild(clearRaw, derivedList, fakeSeal);
	const read = oaSealedStoredRead(BANK_CARD_KIND, stored);
	assert.equal(read.derived.numberEnd, '4242');
	assert.deepEqual(read.seal, fakeSeal);
	assert.doesNotMatch(read.clearRaw, /^(seal|numberEnd):/m);
	const card = oaCardRead(BANK_CARD_KIND, { raw: oaSealedPlainRawBuild(BANK_CARD_KIND, read.clearRaw, sealedText) });
	assert.equal(card.title, 'Main card');
	assert.equal(card.number, '4242424242424242');
	assert.equal(card.securityCode, '123');
	assert.equal(card.expiry, '2028-09');
	assert.deepEqual(card.entryList.map((entry) => entry.key), ['number', 'expiry', 'securityCode', 'PIN hint']);
	// the last digits sealed with the rest: nothing derived in the clear
	const hidden = oaSealedSplit(BANK_CARD_KIND, plain.replace('numberEndShown: shown\n', ''));
	assert.deepEqual(hidden.derivedList, [['numberEnd', '']]);
	assert.doesNotMatch(oaSealedStoredBuild(hidden.clearRaw, hidden.derivedList, fakeSeal), /^numberEnd:/m);
});

test('an account: its site in the clear for Open, its user name and password sealed; a card locked edits its clear fields only', () => {
	const plain = 'title: GitHub\nurl: https://github.com/login\nusername: sato@example.com\npassword: hunter2-long-enough\n';
	const { clearRaw, sealedText } = oaSealedSplit(ACCOUNT_KIND, plain);
	assert.match(clearRaw, /github\.com/);
	assert.doesNotMatch(clearRaw, /sato|hunter2/);
	assert.match(sealedText, /sato@example\.com/);
	const clearKind = oaSealedKindClearOf(ACCOUNT_KIND);
	assert.deepEqual(clearKind.fieldList.map((field) => field.id), ['title', 'url']);
	// locked, a key typed by hand into the clear part stands with the sealed ones once opened: sealed next
	const plainOpen = oaSealedPlainRawBuild(ACCOUNT_KIND, `${clearRaw}Recovery: abc\n`, sealedText);
	assert.match(oaSealedSplit(ACCOUNT_KIND, plainOpen).sealedText, /Recovery: abc/);
});
