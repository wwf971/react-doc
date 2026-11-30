import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { nameProblemGet } from './remote-format.js';

// A list of names edited where it stands: the accounts or the roles an audience lists (who sees a
// deployment, who may use a template). Each name is taken out in its row, one more is added at the
// end of the list; the whole list is handed to onSet with every change, and what cannot be added is
// said under it, on a line that is always there.
//
//   title, says     what the list is of, and what a name of it is
//   list            the names
//   limit           how many names the audience lists in all; countOther: those of its other list
//   word            "account" | "role": what one name is called
//   onSet(list)     the list as it is to be
export function RemoteNameList({ title, says, list, limit, countOther = 0, placeholder, word, onSet, isDisabled = false, disabledReason = '' }) {
	const [draft, draftSet] = useState('');
	const [problem, problemSet] = useState('');
	const one = word === 'role' ? 'a role' : 'an account';
	const add = (event) => {
		event.preventDefault();
		const value = draft.trim();
		const why = nameProblemGet(value, list) || (list.length + countOther >= limit ? `At most ${limit} people and roles are listed.` : '');
		if (why) return problemSet(why);
		onSet([...list, value]);
		draftSet('');
		return problemSet('');
	};
	return (
		<div className="doc-console-name-list">
			<div className="doc-console-inline"><span className="doc-console-cell-main">{title} {list.length}</span><span className="doc-console-cell-sub">{says}</span></div>
			<div className="doc-console-list is-tight">
				{list.map((name) => (
					<div key={name} className="doc-console-list-row">
						<span className="doc-console-cell-text doc-console-grow">{name}</span>
						<span className="doc-console-list-act">
							<button type="button" className="doc-console-row-menu" disabled={isDisabled} title={isDisabled ? disabledReason : `Take ${name} out of the list`} aria-label={`Take ${name} out`} onClick={() => onSet(list.filter((other) => other !== name))}><X size={14} aria-hidden="true" /></button>
						</span>
					</div>
				))}
				<form className="doc-console-list-row" onSubmit={add}>
					<input className="doc-auth-input doc-console-grow" value={draft} disabled={isDisabled} placeholder={placeholder} spellCheck={false} autoComplete="off" aria-label={`Add ${one}`} onChange={(event) => { draftSet(event.target.value); problemSet(''); }} />
					<button type="submit" className="doc-button" disabled={isDisabled || !draft.trim()} title={isDisabled ? disabledReason : draft.trim() ? `Add this ${word} to the list` : `Type ${one} first`}>
						<Plus size={12} aria-hidden="true" /><span>Add</span>
					</button>
				</form>
			</div>
			<div className="doc-auth-message" data-error={problem ? '' : undefined}>{problem}</div>
		</div>
	);
}
