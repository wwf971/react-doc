import { GraduationCap } from '../../../../main/frontend/UICommon.js';
import { oaCardCompCreate } from '../oa-card/OaCardComp.jsx';
import { COURSE_ONLINE_RESERVATION } from './CourseOnlineData.js';

// A reservation of an online course (doc/course-online.md): an event of a special type (doc/event.md),
// a card of entries (oa-card-data.js) as every card of the package: the course, when its class is (a
// span of the package, doc/time.md), who gives it, who else takes it, the link of the class (Join),
// entries of its own, a description, its status beside its title. Its edit mode Fields (OaCardEdit.jsx)
// draws the same card with every value typed where it stands.
const { Comp, Render } = oaCardCompCreate(COURSE_ONLINE_RESERVATION, { Mark: GraduationCap, isLogo: false });
export const CourseOnlineReservation = Comp;
export const CourseOnlineReservationRender = Render;
