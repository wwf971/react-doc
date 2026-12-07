import { ChevronRight } from 'lucide-react';
import './RemoteChain.css';

// The kinds of things a service holds as a chain, at the top of its console: each kind a tile with
// how many the account holds, and between two tiles the words of how one comes of the other. It says
// how things hold together before any list is read; a click on a tile opens the place of that kind.
//
//   <RemoteChain label linkList onOpen />
//     label      what the chain is, for a reader who does not see it ("The resources of the service")
//     linkList   [{ id, Icon, label, count, says, next }]: next is how the kind after it comes of
//                this one ("a commit is taken out of it"); '' for the last
//     onOpen     (id) the place of a kind
//
// It follows the width of its console, not of the window (a block of a document is narrower than a
// portal): first the tiles say less, then they stand under one another (RemoteChain.css). A chain
// of a few kinds stays in a row in a narrower console than a longer one.
const CHAIN_SHORT_COUNT = 3;

export function RemoteChain({ label, linkList, onOpen }) {
	return (
		<div className="doc-console-chain-host">
			<div className="doc-console-chain" role="list" aria-label={label} data-short={linkList.length <= CHAIN_SHORT_COUNT ? '' : undefined} style={{ '--doc-console-chain-count': linkList.length }}>
				{linkList.map((link) => (
					<div key={link.id} className="doc-console-chain-step" role="listitem">
						<button type="button" className="doc-console-chain-node" onClick={() => onOpen(link.id)}>
							<span className="doc-console-chain-icon"><link.Icon size={18} aria-hidden="true" /></span>
							<span className="doc-console-chain-name">{link.label}</span>
							<span className="doc-console-chain-count">{link.count}</span>
							<span className="doc-console-chain-says">{link.says}</span>
						</button>
						{link.next ? (
							<span className="doc-console-chain-link">
								<span className="doc-console-chain-line" aria-hidden="true" />
								<span className="doc-console-chain-word">{link.next}</span>
								<ChevronRight size={14} aria-hidden="true" />
							</span>
						) : null}
					</div>
				))}
			</div>
		</div>
	);
}
