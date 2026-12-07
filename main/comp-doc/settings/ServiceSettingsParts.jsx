import { LoaderCircle } from '../../frontend/UICommon.js';
import { ServiceIcon } from '../service/ServiceParts.jsx';

// The pieces every view of the Services tab draws (ServiceSettings.jsx: the local backend;
// ServiceBackendSettings.jsx: the backends a doc page declares and what it relies on).

// every card of the tab: the same five slots in the same order (icon, name,
// group, badges, status), each one row of the card list's grid (a subgrid,
// DocService.css), so the slots of the cards of one row line up whatever a
// card leaves empty and however many lines its name takes. isPressed:
// undefined for a card that opens a view, a boolean for one that is chosen
export function ServiceCard({ icon, name, group, badgeList, status, statusData, title, isPressed, isNew, onSelect }) {
  return (
    <button
      type="button"
      className={isNew ? 'doc-service-card doc-service-card-new' : 'doc-service-card'}
      title={title}
      aria-pressed={isPressed}
      onClick={onSelect}
    >
      <span className="doc-service-card-icon">{icon}</span>
      <span className="doc-service-card-name">{name}</span>
      <span className="doc-service-card-group">{group}</span>
      <span className="doc-service-card-badge-list">{badgeList}</span>
      <span className="doc-service-card-type" data-status={statusData}>{status}</span>
    </button>
  );
}

// the head of a view of one thing: its icon (a service's own, or Icon), its
// name, what it is
export function ViewHead({ iconUrl, Icon, name, note, children }) {
  return (
    <div className="doc-service-view-head">
      {Icon ? <span className="doc-service-card-icon"><Icon size={24} aria-hidden="true" /></span> : <ServiceIcon iconUrl={iconUrl} size={26} />}
      <span className="doc-service-view-name">{name}</span>
      <span className="doc-service-settings-muted">{note}</span>
      {children}
    </div>
  );
}

// the state of a thing in a few words, in the status classes of the page (.doc-status[data-tone],
// css/text.css): a dot before the words, a turning icon while it is being asked
export function StatusSays({ tone, text, title }) {
  return (
    <span className="doc-status" data-tone={tone} title={title}>
      {tone === 'busy' ? <LoaderCircle size={11} aria-hidden="true" className="doc-spin" /> : <span className="doc-status-dot" aria-hidden="true" />}
      {text}
    </span>
  );
}

export const countText = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
