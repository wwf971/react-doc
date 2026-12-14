import { useState } from 'react';
import { Check } from 'lucide-react';
import './RemoteStep.css';

// A questionnaire in a dialog of a console: something made through choices that decide what comes
// next is asked one question a step, never as every field of every case on one form. The bar at
// its top says how many steps there are and which one this is; the body keeps one height, so the
// dialog does not move from one step to the next; the last step says what will be made, and its
// button makes it.
//
//   <StepForm stepList stepIndex onStepGo nextWhy finishLabel busyLabel onFinish onCancel>
//     {the question of the step shown}
//   </StepForm>
//     stepList     [{ id, label }], in their order. it may change with what was chosen (a choice of
//                  the first step deciding which steps follow): the step shown is named by its index
//     stepIndex    the step shown
//     onStepGo     (index): Back, Next, and a click on a step already passed
//     nextWhy      why the step cannot be left yet, in words ('' : it can): Next (the last step:
//                  the finish button) is greyed and says it
//     finishLabel  what the button of the last step says ('Create'); busyLabel while it works
//     onFinish     async () -> { code, message }: a refusal is said in the dialog, which stays
//     onCancel     ()
//
// A step is passed by its button alone: Enter in a field of a step does nothing by itself.

export function StepForm({ stepList, stepIndex, onStepGo, nextWhy = '', finishLabel = 'Create', busyLabel = 'Working', onFinish, onCancel, children }) {
	const [state, stateSet] = useState({ isBusy: false, message: '' });
	const isLast = stepIndex >= stepList.length - 1;
	const finish = async () => {
		stateSet({ isBusy: true, message: '' });
		const result = await onFinish();
		if (result.code !== 0) stateSet({ isBusy: false, message: result.message });
	};
	const go = (index) => {
		stateSet({ isBusy: false, message: '' });
		onStepGo(index);
	};
	return (
		<div className="doc-console-step">
			<ol className="doc-console-step-bar" aria-label={`Step ${stepIndex + 1} of ${stepList.length}`}>
				{stepList.map((step, index) => {
					const isDone = index < stepIndex;
					return (
						<li key={step.id} className="doc-console-step-item" data-state={index === stepIndex ? 'current' : isDone ? 'done' : 'next'} aria-current={index === stepIndex ? 'step' : undefined}>
							<button type="button" className="doc-console-step-mark" disabled={!isDone || state.isBusy} title={isDone ? `Back to ${step.label}` : undefined} onClick={() => go(index)}>
								<span className="doc-console-step-number">{isDone ? <Check size={11} aria-hidden="true" /> : index + 1}</span>
								<span className="doc-console-step-label">{step.label}</span>
							</button>
						</li>
					);
				})}
			</ol>
			<div className="doc-console-step-body">{children}</div>
			<div className="doc-auth-message" data-error={state.message ? '' : undefined}>{state.message}</div>
			<div className="doc-auth-button-row">
				<button type="button" className="doc-button" onClick={onCancel}>Cancel</button>
				<span className="doc-console-grow" />
				<button type="button" className="doc-button" disabled={stepIndex === 0 || state.isBusy} onClick={() => go(stepIndex - 1)}>Back</button>
				{isLast
					? <button type="button" className="doc-button" data-primary disabled={Boolean(nextWhy) || state.isBusy} title={nextWhy || undefined} onClick={() => void finish()}>{state.isBusy ? busyLabel : finishLabel}</button>
					: <button type="button" className="doc-button" data-primary disabled={Boolean(nextWhy)} title={nextWhy || undefined} onClick={() => go(stepIndex + 1)}>Next</button>}
			</div>
		</div>
	);
}

// The choices of a question as cards, one of them chosen: each a title, what it is in a sentence,
// and a line of facts at its foot (a size, about what it costs). For a question whose choices need
// a sentence each; a few words each are a segmented control.
//
//   <ChoiceCardList label choiceList valueChosen onChoose />
//     choiceList   [{ value, title, says, foot?, Icon? }]
export function ChoiceCardList({ label, choiceList, valueChosen, onChoose }) {
	return (
		<div className="doc-console-choice-list" role="radiogroup" aria-label={label}>
			{choiceList.map((choice) => (
				<button key={choice.value} type="button" role="radio" aria-checked={choice.value === valueChosen} className="doc-console-choice" data-chosen={choice.value === valueChosen ? '' : undefined} onClick={() => onChoose(choice.value)}>
					<span className="doc-console-choice-title">{choice.Icon ? <choice.Icon size={14} aria-hidden="true" /> : null}{choice.title}</span>
					<span className="doc-console-choice-says">{choice.says}</span>
					{choice.foot ? <span className="doc-console-choice-foot">{choice.foot}</span> : null}
				</button>
			))}
		</div>
	);
}
