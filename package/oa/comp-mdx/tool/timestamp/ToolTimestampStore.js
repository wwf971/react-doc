import { makeAutoObservable } from 'mobx';
import { toolMomentFields, toolMomentOfFields, toolMomentOfMs, toolZoneOfKey } from './tool-timestamp.js';
import { toolTimestampDayFirstGuess, toolTimestampRead } from './tool-timestamp-pattern.js';

// What the converter between a time and a unix timestamp holds while it is shown (ToolTimestamp.jsx):
// what is typed or picked, and how it is read. Kept by the component state of its block (useCompStateStore),
// so it outlives the document entering edit mode and the block opened in a popup; never written into the
// document.
//
//   inputMode   type: a text (a timestamp or a time), read · pick: a day on a calendar and a clock
//   readMode    recognize: the common patterns tried · pattern: the pattern written (pattern)
//   unitId      auto (by the digits) | s | ms | us | ns: what a number typed is read in
//   zoneKey     local | +09 | +05:30 | Asia/Tokyo: what a time writing no zone is read in, and the zone
//               a moment is shown in; the block's (ToolTimestamp.jsx), or another for this view
//   readingId   the reading taken among those of the text (12/10/2026: December or October), '' the first
//   nowMs       now, a second at a time: what nothing typed shows, and what is relative
export class ToolTimestampStore {
	inputMode = 'type';
	text = '';
	readMode = 'recognize';
	pattern = 'YYYY-MM-DD HH:mm:ss';
	unitId = 'auto';
	zoneKey = 'local';
	readingId = '';
	pickDate = '';
	pickHour = 0;
	pickMinute = 0;
	pickSecond = 0;
	pickMilli = 0;
	visibleYear = 2026;
	visibleMonth = 1;
	nowMs = Math.floor(Date.now() / 1000) * 1000;
	dayFirst = toolTimestampDayFirstGuess();

	// zoneKey: the zone the block is set to, which the tool starts at
	constructor({ zoneKey = 'local' } = {}) {
		this.zoneKey = zoneKey;
		makeAutoObservable(this, {}, { autoBind: true });
	}

	get zone() {
		return toolZoneOfKey(this.zoneKey) ?? { kind: 'local' };
	}

	get isTextEmpty() {
		return this.text.trim() === '';
	}

	// every reading of the text, and why there is none: { readingList, message }
	get result() {
		return toolTimestampRead(this.text, { readMode: this.readMode, pattern: this.pattern, zone: this.zone, nowMs: this.nowMs, unitId: this.unitId, dayFirst: this.dayFirst });
	}

	get reading() {
		const { readingList } = this.result;
		return readingList.find((one) => one.id === this.readingId) ?? readingList[0] ?? null;
	}

	get pickMoment() {
		if (!this.pickDate) return null;
		const [year, month, day] = this.pickDate.split('-').map(Number);
		return toolMomentOfFields({ year, month, day, hour: this.pickHour, minute: this.pickMinute, second: this.pickSecond, fractionNs: this.pickMilli * 1_000_000 }, this.zone);
	}

	// the moment shown: picked, read from the text, or now when nothing is typed; null when the text
	// cannot be read
	get moment() {
		if (this.inputMode === 'pick') return this.pickMoment;
		if (this.isTextEmpty) return toolMomentOfMs(this.nowMs);
		return this.reading?.ns ?? null;
	}

	// a calendar and a clock start at the moment shown
	inputModeSet(mode) {
		if (mode === this.inputMode) return;
		if (mode === 'pick') this.pickPut(this.moment ?? toolMomentOfMs(this.nowMs));
		this.inputMode = mode;
	}

	pickPut(ns) {
		const fields = toolMomentFields(ns, this.zone);
		const pad = (value) => String(value).padStart(2, '0');
		this.pickDate = `${String(fields.year).padStart(4, '0')}-${pad(fields.month)}-${pad(fields.day)}`;
		this.pickHour = fields.hour;
		this.pickMinute = fields.minute;
		this.pickSecond = fields.second;
		this.pickMilli = Math.floor(fields.fractionNs / 1_000_000);
		this.visibleYear = fields.year;
		this.visibleMonth = fields.month;
	}

	pickNow() {
		this.nowTick();
		this.pickPut(toolMomentOfMs(this.nowMs));
	}

	pickDateSet(date) { this.pickDate = date; }
	pickClockSet(part, value) {
		if (part === 'hour') this.pickHour = value;
		if (part === 'minute') this.pickMinute = value;
		if (part === 'second') this.pickSecond = value;
		if (part === 'milli') this.pickMilli = value;
	}

	monthMove(delta) {
		const index = this.visibleYear * 12 + this.visibleMonth - 1 + delta;
		this.visibleYear = Math.floor(index / 12);
		this.visibleMonth = (index % 12) + 1;
	}

	textSet(text) {
		this.text = text;
		this.readingId = '';
	}

	readModeSet(mode) {
		this.readMode = mode;
		this.readingId = '';
	}

	patternSet(pattern) { this.pattern = pattern; }

	// the pattern a text was recognized by, written to be changed
	patternTake(pattern) {
		this.pattern = pattern;
		this.readModeSet('pattern');
	}

	unitIdSet(unitId) { this.unitId = unitId; }
	readingChoose(id) { this.readingId = id; }
	// now to the second: what nothing typed shows is a whole timestamp
	nowTick() { this.nowMs = Math.floor(Date.now() / 1000) * 1000; }

	// a zone chosen: a moment picked keeps its clock (it is now that clock in the other zone)
	zoneKeySet(key) { this.zoneKey = key; }
}
