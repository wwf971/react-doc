import { useEffect, useMemo, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { SegmentedControl } from '@wwf971/react-comp-misc';
import { BlockPopupSurface } from '../../../../main/comp-doc/popup/BlockPopupSurface.jsx';
import { AgentServiceStore } from '../service/AgentServiceStore.js';
import { AssistantPanel } from '../service/AssistantPanel.jsx';
import { DEMO_SOURCE_LIST, demoReferenceResolve } from './demo-model.js';
import { DEMO_SERVICE_MODE_DOWN, DEMO_SERVICE_MODE_MODULE, DEMO_SERVICE_MODE_REACHED, DEMO_SERVICE_TEMPLATE_NAME, demoServiceStoreCreate } from './demo-service.js';
import './ChatPanelDemo.css';

// The demonstration of the assistant panel: a block of a document holding the panel on the store
// of a scripted service (demo-service.js), a service layer made in the page with nothing behind
// it. Over the panel, the state of that service is chosen, so every state of the bar is seen:
// reached, down the first time it is asked, its module not loaded. A key typed here is kept by
// the browser as the bar says (this tab, or this browser), and goes nowhere.
//
//   <!--renderComp=AssistantPanelDemo,height=36rem-->
//   ```text
//   (what a plain Markdown viewer shows)
//   ```
//
//   data.height    how high the block is (36rem); in the block popup it fills the popup
//   data.service   the state of the scripted service it starts in: reached (default) | down | module

const HEIGHT_DEFAULT = '36rem';
const MODE_SEG_LIST = [
	{ value: DEMO_SERVICE_MODE_REACHED, label: 'Answers' },
	{ value: DEMO_SERVICE_MODE_DOWN, label: 'Down at first' },
	{ value: DEMO_SERVICE_MODE_MODULE, label: 'No module' },
];

export const AssistantPanelDemo = observer(function AssistantPanelDemo({ data = {}, config = {} }) {
	const [mode, modeSet] = useState(() => (MODE_SEG_LIST.some((one) => one.value === data.service) ? data.service : DEMO_SERVICE_MODE_REACHED));
	// another state of the service is another service: a store of its own, reached anew
	const store = useMemo(() => new AgentServiceStore({
		serviceStore: demoServiceStoreCreate({ mode }),
		templateName: DEMO_SERVICE_TEMPLATE_NAME,
		docPage: 'demonstration',
		storageKey: 'ai-utils.demonstration',
	}), [mode]);
	// the session is made once the store is ready (its harness is there), and kept with it
	const harness = store.harness;
	const session = useMemo(() => store.sessionCreate({
		systemText: 'You are the scripted model of a demonstration.',
		contextTextGet: () => '[Demo: the reader is on the demo page]',
		referenceResolve: demoReferenceResolve,
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}), [store, harness]);
	// the commands of the slash act on the session there is now
	// the switch of the service's state measures its segments as it is drawn: drawn once the block
	// stands in the page
	const [isPlaced, isPlacedSet] = useState(false);
	useEffect(() => { isPlacedSet(true); }, []);
	const sessionRef = useRef(null);
	sessionRef.current = session;
	const [commandList] = useState(() => [
		{ name: 'clear', label: 'Clear', description: 'empty the conversation', run: () => sessionRef.current?.clear() },
	]);
	return (
		<BlockPopupSurface config={config} title="Assistant panel: demonstration" className="ai-chat-stage not-prose">
			{({ isInPopup }) => (
				<div className="ai-chat-stage-frame" style={{ height: isInPopup ? '100%' : (data.height || HEIGHT_DEFAULT) }}>
					<div className="ai-chat-stage-bar">
						<span className="ai-chat-stage-bar-label">The scripted service</span>
						<span className="ai-chat-stage-bar-switch">
							{isPlaced ? (
								<SegmentedControl
									data={{ valueSelected: mode, segList: MODE_SEG_LIST }}
									config={{ widthModeSegment: 'auto' }}
									onEvent={(eventType, eventData) => { if (eventType === 'valueSelectedChange') modeSet(eventData.valueSelected); }}
								/>
							) : null}
						</span>
						<span className="doc-note ai-chat-stage-note">made in this page: nothing is sent anywhere, a key typed here included</span>
					</div>
					<AssistantPanel
						data={{ store, session }}
						config={{
							title: 'Assistant',
							placeholder: 'Write to the model chosen: try the words time, think, long, fail',
							emptyText: 'Nothing was said yet. Choose a model in the bar: one of the group Own key asks for a key first.',
							referenceSourceList: DEMO_SOURCE_LIST,
							commandList,
							tokenIdList: ['nav/link'],
							sourcePath: config.sourcePath,
						}}
					/>
				</div>
			)}
		</BlockPopupSurface>
	);
});
