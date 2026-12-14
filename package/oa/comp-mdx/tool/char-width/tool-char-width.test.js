import assert from 'node:assert/strict';
import test from 'node:test';
import { TOOL_CHAR_WIDTH_PAIR_BY_GROUP } from './tool-char-width-data.js';
import { toolCharWidthConvert, toolCharWidthSettingDefault, toolCharWidthSummary } from './tool-char-width.js';

const full = (text, setting) => toolCharWidthConvert(text, { direction: 'full', ...(setting ? { setting } : {}) });
const half = (text, setting) => toolCharWidthConvert(text, { direction: 'half', ...(setting ? { setting } : {}) });
const withSetting = (direction, change) => {
	const setting = toolCharWidthSettingDefault(direction);
	return { ...setting, ...change, modeByGroup: { ...setting.modeByGroup, ...change.modeByGroup } };
};

test('letters, digits, symbols and the space, both ways', () => {
	assert.equal(full('ABC xyz 123 !"#~').text, 'ＡＢＣ　ｘｙｚ　１２３　！＂＃～');
	assert.equal(half('ＡＢＣ　ｘｙｚ　１２３　！＂＃～').text, 'ABC xyz 123 !"#~');
	assert.equal(half('漢字とひらがな').text, '漢字とひらがな');
});

test('katakana: one full-width character for two half-width ones', () => {
	assert.equal(full('ｶﾞｷﾞｸﾞ ﾊﾟﾋﾟ ｳﾞｧｲｵﾘﾝ ﾜﾞ ｦﾞ').text, 'ガギグ　パピ　ヴァイオリン　ヷ　ヺ');
	assert.equal(half('ガギグ パピ ヴァイオリン ヷ ヺ').text, 'ｶﾞｷﾞｸﾞ ﾊﾟﾋﾟ ｳﾞｧｲｵﾘﾝ ﾜﾞ ｦﾞ');
	assert.equal(full('｡｢ｱｲｳ｣､ｰ･').text, '。「アイウ」、ー・');
	assert.equal(full('ﾞﾟ').text, '゛゜');
	assert.equal(half('ガ').text, 'ｶﾞ');
	const kept = half('ヵヶヮ');
	assert.equal(kept.text, 'ヵヶヮ');
	assert.deepEqual(kept.keptList, ['ヵ', 'ヶ', 'ヮ']);
});

test('every width pair goes there and back', () => {
	for (const group of ['ascii', 'space', 'katakana', 'sign', 'arrow', 'hangul']) {
		const setting = { groupIdList: [group], modeByGroup: { era: 'keep', square: 'keep' } };
		for (const [fullForm, halfForm] of TOOL_CHAR_WIDTH_PAIR_BY_GROUP[group]) {
			assert.equal(half(fullForm, setting).text, halfForm, `${group} ${fullForm}`);
			assert.equal(full(halfForm, setting).text, fullForm, `${group} ${halfForm}`);
		}
	}
});

test('signs, arrows and Hangul', () => {
	assert.equal(half('￥100 ￠ ￡').text, '¥100 ¢ £');
	assert.equal(full('￩￫ ￭').text, '←→　■');
	assert.equal(half('←').text, '←');
	assert.equal(half('←', withSetting('half', { groupIdList: ['arrow'] })).text, '￩');
	assert.equal(full('ﾡﾤ').text, 'ㄱㄴ');
});

test('era names and company marks: joined to half width, unfolded to full width', () => {
	const joined = half('昭和（株）平成令和');
	assert.equal(joined.text, '㍼㈱㍻㋿');
	assert.equal(joined.countByGroup.era, 4);
	assert.equal(full('㍼㈱㍿').text, '昭和（株）株式会社');
	assert.equal(half('㍼').text, '㍼');
	assert.equal(half('㍼', withSetting('half', { modeByGroup: { era: 'unfold' } })).text, '昭和');
	assert.equal(full('㍼', withSetting('full', { modeByGroup: { era: 'keep' } })).text, '㍼');
	assert.equal(full('昭和', withSetting('full', { modeByGroup: { era: 'join' } })).text, '㍼');
});

test('katakana words in a square: unfolded to full width, joined when asked, the longest first', () => {
	assert.equal(full('㌔㍍㌫').text, 'キロメートルパーセント');
	assert.equal(half('キロ').text, 'ｷﾛ');
	const join = withSetting('half', { modeByGroup: { square: 'join' } });
	assert.equal(half('キログラム キロ ｷﾛ', join).text, '㌕ ㌔ ㌔');
	assert.equal(half('トンネル', join).text, '㌧ﾈﾙ');
	assert.equal(half('ギガ ｷﾞｶﾞ', join).text, '㌐ ㌐');
});

test('others are unfolded only, then written at the width asked', () => {
	assert.equal(half('①⑴⒈㎏Ⅳ℡ﬁ㋀㊤').text, '1(1)1.kgIVTELfi1月上');
	assert.equal(half('1 kg').text, '1 kg');
	assert.equal(full('①㎏').text, '①㎏');
	assert.equal(full('①㎏', withSetting('full', { groupIdList: ['ascii', 'compat'] })).text, '１ｋｇ');
});

test('hiragana as katakana, to half width only when asked', () => {
	assert.equal(half('がっこう').text, 'がっこう');
	const setting = withSetting('half', { groupIdList: ['katakana', 'hiragana'] });
	const result = half('がっこう ゔ ゕ', setting);
	assert.equal(result.text, 'ｶﾞｯｺｳ ｳﾞ ゕ');
	assert.deepEqual(result.keptList, ['ゕ']);
});

test('a conversion says what changed', () => {
	const result = half('ＡＢ　ガ㍼');
	assert.deepEqual(result.segmentList.filter((one) => one.from).map((one) => [one.from, one.text, one.groupId]), [
		['Ａ', 'A', 'ascii'], ['Ｂ', 'B', 'ascii'], ['　', ' ', 'space'], ['ガ', 'ｶﾞ', 'katakana'],
	]);
	assert.equal(toolCharWidthSummary(result), '4 changed: 2 letters, digits, symbols · 1 space · 1 katakana');
	assert.equal(toolCharWidthSummary(half('abc')), 'Nothing changed.');
	assert.equal(half('𠮷野家🙂').text, '𠮷野家🙂');
});
