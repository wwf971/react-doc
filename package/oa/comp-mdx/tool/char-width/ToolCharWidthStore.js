import { makeAutoObservable } from 'mobx';
import { TOOL_CHAR_WIDTH_GROUP_LIST, toolCharWidthConvert, toolCharWidthSettingDefault } from './tool-char-width.js';

// What the converter between 全角 and 半角 holds while it is shown (ToolCharWidth.jsx): the text, the
// direction, and the groups of pairs of each direction (a reader writing to half width and back keeps
// both settings). Kept by the component state of its block (useCompStateStore); never written into the
// document.
export class ToolCharWidthStore {
	text = '';
	direction = 'half';
	settingByDirection = { full: toolCharWidthSettingDefault('full'), half: toolCharWidthSettingDefault('half') };

	constructor() {
		makeAutoObservable(this, {}, { autoBind: true });
	}

	get setting() {
		return this.settingByDirection[this.direction];
	}

	// the text written to the direction: { segmentList, countByGroup, keptList, text }
	get result() {
		return toolCharWidthConvert(this.text, { direction: this.direction, setting: this.setting });
	}

	// the groups a reader switches in this direction (the hiragana to half width only), the squares apart
	get groupToggleList() {
		return TOOL_CHAR_WIDTH_GROUP_LIST.filter((group) => group.kind !== 'square' && (!group.directionList || group.directionList.includes(this.direction)));
	}

	isGroupOn(groupId) {
		return this.setting.groupIdList.includes(groupId);
	}

	textSet(text) { this.text = text; }
	directionSet(direction) { this.direction = direction; }

	groupToggle(groupId) {
		const list = this.setting.groupIdList;
		this.setting.groupIdList = list.includes(groupId) ? list.filter((one) => one !== groupId) : [...list, groupId];
	}

	squareModeSet(groupId, mode) {
		this.setting.modeByGroup = { ...this.setting.modeByGroup, [groupId]: mode };
	}

	// the result taken as the text, the direction turned: the way back
	resultTake() {
		this.text = this.result.text;
		this.direction = this.direction === 'full' ? 'half' : 'full';
	}
}
