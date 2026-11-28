import { CalendarDays } from '../../../../main/frontend/UICommon.js';
import { oaCardCompCreate } from '../oa-card/OaCardComp.jsx';
import { EVENT_GENERAL } from './EventGeneralData.js';

// An event (doc/event.md): what it is, when (a span of the package, doc/time.md), who, where, entries of
// its own, a description, and its status beside its title, the latest change of its history; a card of
// entries (oa-card-data.js) as every card of the package. Its edit mode Fields (OaCardEdit.jsx) draws the
// same card with every value typed where it stands.
const { Comp, Render } = oaCardCompCreate(EVENT_GENERAL, { Mark: CalendarDays, isLogo: false });
export const EventGeneral = Comp;
export const EventGeneralRender = Render;
