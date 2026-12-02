import { compDefine } from '@wwf971/react-doc';
import { MigDocFigure } from './MigDocFigure.jsx';

// the mode "figure" of the object Diagrams (README.md#a-figure): a mode only, never a block of its own
// (a document places it with ObjectFrontend)
export const MigDocFigureDefine = compDefine(MigDocFigure, {
	placementList: ['objectFrontend'],
	expose: { meta: { label: 'Diagrams: a figure', description: 'One figure of the object Diagrams, drawn and edited by its component', isNotInDoc: true } },
});
