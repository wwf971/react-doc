import { compDefine, compIconDefine } from '@wwf971/react-doc';
import { createElement, Fragment } from 'react';
import { MigDocPortalConsole } from './console/MigDocPortalConsole.jsx';
import { MigDocPortalTutorial } from './tutorial/MigDocPortalTutorial.jsx';

// The components of the portals of the object Diagrams (../README.md#the-portals), each exposing
// "portal" (react-doc main/doc_page_impl_portal.md#the-component-of-a-portal). Both are provided by the
// type db-migration-doc.diagrams (portalList in .doc-page/type.yaml).
const portalDefine = (label, description, portal, icon) => ({
	placementList: ['portal'],
	expose: { meta: { label, description, isNotInDoc: true }, icon, portal },
});

// a console: a window, its bar, a side column and tiles
const MigDocConsoleIcon = compIconDefine(createElement(Fragment, null,
	createElement('rect', { x: 3, y: 4, width: 18, height: 16, rx: 2 }),
	createElement('path', { d: 'M3 8h18M8 8v12' }),
	createElement('path', { d: 'M11 11h3v3h-3zM16 11h3v3h-3zM11 16h3' }),
));

// a tutorial: a cap over an open book
const MigDocTutorialIcon = compIconDefine(createElement(Fragment, null,
	createElement('path', { d: 'm12 4 9 4-9 4-9-4z' }),
	createElement('path', { d: 'M7 10v4c0 1.5 2.2 3 5 3s5-1.5 5-3v-4' }),
	createElement('path', { d: 'M21 8v5' }),
));

// the console draws the standard switcher in its own bar
export const MigDocPortalConsoleDefine = compDefine(MigDocPortalConsole, portalDefine(
	'Diagrams: the portal Console',
	'The figures explaining db-migration-tool as an app: partitions and folders at the left, a list or icons, a figure drawn and edited',
	{ deviceList: ['browser', 'desktop'], switcherPlace: 'own' },
	MigDocConsoleIcon,
));

// the tutorial draws the switcher in its own bar too, except in a frame of another app (the tool)
export const MigDocPortalTutorialDefine = compDefine(MigDocPortalTutorial, portalDefine(
	'Diagrams: the portal Tutorial',
	'The tutorial of db-migration-tool, chapter by chapter, its words and its figures',
	{ deviceList: ['browser', 'desktop'], switcherPlace: 'own' },
	MigDocTutorialIcon,
));
