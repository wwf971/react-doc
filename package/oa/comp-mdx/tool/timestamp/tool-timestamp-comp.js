import { CalendarClock, Globe } from '../../../../../main/frontend/UICommon.js';
import { oaToolDefine } from '../oa-tool-define.js';
import { ToolTimestamp } from './ToolTimestamp.jsx';
import { toolTimestampSettingRawBuild, toolTimestampSettingRead, toolZoneKeyOf, toolZoneOfKey } from './tool-timestamp.js';

// The converter between a time and a unix timestamp in the component registry, as every tool of the
// package (oa-tool-define.js): Tool › Time ⇄ Unix timestamp, /timestamp. It keeps one setting in its
// block, the zone it is set to (zone: +09), changed in its mode Zone where the tool shows it, or in the
// edit card of a card of a diagram holding it
export const toolTimestampDefine = oaToolDefine(ToolTimestamp, {
	leaf: { id: 'timestamp', label: 'Time ⇄ Unix timestamp', order: 0 },
	Icon: CalendarClock,
	meta: {
		label: 'Time ⇄ Unix timestamp',
		description: 'A converter: a unix timestamp (its unit guessed: s, ms, µs, ns) to a time in every common form, and a time typed in any common form, by a pattern, or picked, to its timestamps; set to a zone kept in its block.',
		slashName: 'tool-timestamp',
		slashAliasList: ['timestamp', 'unix-time', 'epoch'],
	},
	setting: {
		editMode: { id: 'zone', label: 'Zone', description: 'the zone the tool is set to, kept in the block: this browser\'s, an offset in hours (and :30, :45), or a zone by its name', icon: Globe },
		dataFields: {
			fieldList: [{ id: 'zone', label: 'Zone', placeholder: 'local, +09, +05:30, Asia/Tokyo' }],
			valueListGet: (data) => ({ zone: toolTimestampSettingRead(data).zoneKey }),
			rawWithValue: (data, id, text) => {
				if (id !== 'zone') return data.raw ?? '';
				const zone = toolZoneOfKey(String(text ?? '').trim());
				return zone ? toolTimestampSettingRawBuild({ zoneKey: toolZoneKeyOf(zone) }) : data.raw ?? '';
			},
		},
		sourceDefaultCreate: () => ({ lang: 'yaml', raw: toolTimestampSettingRawBuild({ zoneKey: 'local' }) }),
	},
});
