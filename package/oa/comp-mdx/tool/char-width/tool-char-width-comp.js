import { ALargeSmall } from '../../../../../main/frontend/UICommon.js';
import { oaToolDefine } from '../oa-tool-define.js';
import { ToolCharWidth } from './ToolCharWidth.jsx';

// The converter between 全角 and 半角 in the component registry, as every tool of the package
// (oa-tool-define.js): Tool › 全角 ⇄ 半角, /zenkaku, /hankaku
export const toolCharWidthDefine = oaToolDefine(ToolCharWidth, {
	leaf: { id: 'char-width', label: '全角 ⇄ 半角', order: 1 },
	Icon: ALargeSmall,
	meta: {
		label: '全角 ⇄ 半角',
		description: 'A converter between full-width and half-width characters, both ways: letters and digits, katakana (ガ ⇄ ｶﾞ), signs, arrows, Hangul, and characters standing for several (㍼ ⇄ 昭和, ㈱ ⇄ (株), ㌔ ⇄ キロ, ① → 1, ㎏ → kg).',
		slashName: 'tool-char-width',
		slashAliasList: ['zenkaku', 'hankaku', 'full-width', 'half-width'],
	},
	nodeSizeDefault: { width: 440 },
});
