import { sandboxRenderCheck } from '../sandbox/sandbox-check.js';
import { ComponentDrawView, ComponentRegisterView } from './ComponentDrawView.jsx';
import { COMPONENT_REGISTRY_KIND, TOOL_COMPONENT_DRAW, TOOL_COMPONENT_REGISTER, componentToolListCreate, registryContextTextGet } from './tool-component.js';

// The common tools (../../doc/README.md#common-tools): tools any conversation may have, whatever
// the app. A host makes the kit once per session, and gives its tools and its line of context to
// the session; the message list draws their calls by the views they bring.
//
//   const kit = commonToolKitCreate({ entryListGet: () => session?.entryList ?? [] });
//   session option:  toolListGet: () => [...kit.toolList, ...ownTools], contextTextGet: () => kit.contextTextGet()
//   a list that only reads a conversation (no session tools):  config.toolList: COMMON_TOOL_VIEW_LIST
//
//   kit.toolList        registryList, componentRegister, componentDraw: each with its view (where it
//                       has one), run in the page; a drawing checked in a frame out of sight first
//   kit.contextTextGet  () -> what is registered in the conversation, in a few lines ('' none): the
//                       model is reminded of it with every message, so it knows it after a pause
//   kit.kindList        the kinds of things registered (a component); another kind is a kind and its tools
//
//   widthGet            optional: () -> the width a drawing will have (px). absent: the width of the
//                       message list of this package on the page

export const COMMON_KIND_LIST = [COMPONENT_REGISTRY_KIND];

// the tools that draw their calls, for a list that draws a conversation it does not run
export const COMMON_TOOL_VIEW_LIST = [
	{ name: TOOL_COMPONENT_DRAW, view: ComponentDrawView },
	{ name: TOOL_COMPONENT_REGISTER, view: ComponentRegisterView },
];

const VIEW_BY_NAME = new Map(COMMON_TOOL_VIEW_LIST.map((one) => [one.name, one.view]));

// the width of the content of the message list where it is drawn (its padding left out)
function listWidthGet() {
	if (typeof document === 'undefined') return 0;
	const list = [...document.querySelectorAll('.ai-chat-list-content')].filter((element) => element.clientWidth > 0);
	const element = list.at(-1);
	if (!element) return 0;
	const style = getComputedStyle(element);
	return Math.round(element.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0));
}

export function commonToolKitCreate({ entryListGet, widthGet } = {}) {
	const logGet = () => (typeof entryListGet === 'function' ? entryListGet() ?? [] : []);
	const renderCheck = (program, { signal } = {}) => sandboxRenderCheck(program, { signal, width: (typeof widthGet === 'function' ? widthGet() : listWidthGet()) || undefined });
	const toolList = componentToolListCreate({ entryListGet: logGet, renderCheck, kindList: COMMON_KIND_LIST })
		.map((tool) => (VIEW_BY_NAME.has(tool.name) ? { ...tool, view: VIEW_BY_NAME.get(tool.name) } : tool));
	return {
		toolList,
		kindList: COMMON_KIND_LIST,
		contextTextGet: () => registryContextTextGet(logGet(), COMMON_KIND_LIST),
	};
}
