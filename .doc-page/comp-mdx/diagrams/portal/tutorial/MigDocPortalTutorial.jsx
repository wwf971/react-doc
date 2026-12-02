import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { ArrowLeft, ArrowRight, GraduationCap, TriangleAlert } from 'lucide-react';
import { ObjectFrontendMode, PortalSwitcher } from '@wwf971/react-doc';
import { DeskBar, DeskBarDivider, DeskBarSpace, DeskBarTitle, DeskShell, DeskSide, DeskSideNote, DeskSideTree } from '@wwf971/react-comp-misc/mui/desk';
import { Alert, Button, Typography } from '@wwf971/react-comp-misc/mui/material.js';
import { migDocTutorialParagraphList, migDocTutorialPlaceRead, migDocTutorialPlaceResolve, migDocTutorialPlaceWrite, migDocTutorialRead } from '../../migdoc-tutorial.js';
import { migDocTutorialPathGet } from '../../migdoc-console-model.js';
import './MigDocPortalTutorial.css';

// The portal Tutorial of the object Diagrams (../../README.md#the-tutorial): the tutorial of
// db-migration-tool for whoever uses it, chapter by chapter, as the tool shows it in its own window
// (@react-doc-apps/db-migration/doc/dmt_impl_tutorial.md). Read only: its chapters are the item
// tutorial of a partition (main by default), each its words and a figure drawn by the mode "figure".
//
//   ┌ 🎓 Tutorial · DB Migration Tool                         chapter 2 of 5 ┐
//   ├────────────────┬──────────────────────────────────────────────────────┤
//   │ 1 Overview     │ Chapter title                                         │
//   │ 2 A check run  │ its words                                             │
//   │ 3 …            │ ┌ the figure ─────────────────────────────────────────┐ │
//   │                │ └─────────────────────────────────────────────────────┘ │
//   │                │                              [← Previous] [Next →]    │
//   └────────────────┴──────────────────────────────────────────────────────┘
//
// The place is the address of the portal: /{partition}/{chapter}, and ?lang=ja|en for the words around
// the chapters (a frame showing it asks for its own language). Shown in a frame of another app (the
// tool), it has no switcher: that app shows the tutorial alone.

const WORD_BY_LANG = {
	en: { tutorial: 'Tutorial', chapterOf: (index, count) => `chapter ${index} of ${count}`, previous: 'Previous', next: 'Next', chapters: 'Chapters', none: 'This partition has no tutorial yet: the portal Console makes one.', noneShort: 'No tutorial in this partition.', empty: 'The tutorial has no chapter yet.', missing: (place) => `No chapter ${place}: the first is shown.`, reading: 'Reading the tutorial…' },
	ja: { tutorial: 'チュートリアル', chapterOf: (index, count) => `${count} 章中 ${index} 章`, previous: '前へ', next: '次へ', chapters: '章', none: 'このパーティションにはまだチュートリアルがありません。ポータル Console で作成できます。', noneShort: 'このパーティションにはチュートリアルがありません。', empty: 'チュートリアルにはまだ章がありません。', missing: (place) => `章 ${place} はありません。最初の章を表示します。`, reading: 'チュートリアルを読み込んでいます…' },
};

const languageOfBrowser = () => (typeof navigator !== 'undefined' && String(navigator.language ?? '').toLowerCase().startsWith('ja') ? 'ja' : 'en');
const isInFrame = () => {
	try {
		return typeof window !== 'undefined' && window.self !== window.top;
	} catch {
		return true;
	}
};

export const MigDocPortalTutorial = observer(function MigDocPortalTutorial({ config = {} }) {
	const portal = config.portal;
	const service = config.objectFrontend;
	const mainRef = useRef(null);
	const place = migDocTutorialPlaceRead(portal?.at);
	const lang = place.lang || languageOfBrowser();
	const word = WORD_BY_LANG[lang] ?? WORD_BY_LANG.en;
	const { partition, chapter: chapterAsked } = migDocTutorialPlaceResolve(place, (service?.partitionList ?? []).map((one) => one.id), service?.partitionDefault?.id || 'main');
	const resolved = service ? service.assetResolve(migDocTutorialPathGet(partition)) : undefined;
	const read = resolved?.status === 'found' ? service.assetDataGet(resolved.asset.key) : undefined;
	const tutorial = read?.status === 'done' ? migDocTutorialRead(read.data) : undefined;
	const chapterIndexAsked = tutorial ? tutorial.chapterList.findIndex((chapter) => chapter.id === chapterAsked) : -1;
	const chapterIndex = chapterIndexAsked >= 0 ? chapterIndexAsked : 0;
	const chapter = tutorial?.chapterList[chapterIndex];
	// a chapter opened: read from its top
	useEffect(() => {
		mainRef.current?.closest('.desk-kit-main')?.scrollTo({ top: 0 });
	}, [chapter?.id]);
	if (!portal || !service) return <p className="doc-error">MigDocPortalTutorial is the component of a portal of the object Diagrams.</p>;
	// the partition shown is written with the chapter: a chapter alone would be read as a partition
	const go = (chapterId) => portal.atSet(migDocTutorialPlaceWrite({ partition, chapter: chapterId, lang: place.lang }));
	const title = tutorial?.title || service.object.name || word.tutorial;
	const isLoading = !resolved || resolved.status === 'loading' || (resolved.status === 'found' && (!read || read.status === 'loading' || read.status === 'idle'));
	return (
		<DeskShell className="migdoc-tutorial" device={portal.device} lang={lang}
			bar={(
				<DeskBar>
					{isInFrame() ? null : <><PortalSwitcher /><DeskBarDivider /></>}
					<GraduationCap size={16} aria-hidden="true" className="migdoc-tutorial-mark" />
					<DeskBarTitle title={title} count={tutorial?.chapterList.length ? word.chapterOf(chapterIndex + 1, tutorial.chapterList.length) : ''} />
					<DeskBarSpace />
				</DeskBar>
			)}
			side={(
				<DeskSide label={word.chapters}>
					{tutorial ? (
						<DeskSideTree pathSelected={chapter?.id} onGo={go}
							nodeList={tutorial.chapterList.map((one, index) => ({ path: one.id, label: one.title, icon: <span className="migdoc-tutorial-number">{index + 1}</span> }))} />
					) : <DeskSideNote>{isLoading ? word.reading : resolved?.status === 'found' ? '' : word.noneShort}</DeskSideNote>}
				</DeskSide>
			)}>
			<div ref={mainRef} className="migdoc-tutorial-chapter">
				{isLoading ? <Typography variant="body2" color="text.secondary">{word.reading}</Typography>
					: resolved.status !== 'found' ? <Alert severity="info">{word.none}</Alert>
						: read.status !== 'done' ? <Alert severity="warning">{read.message}</Alert>
							: !chapter ? <Alert severity="info">{word.empty}</Alert>
								: <TutorialChapter service={service} portal={portal} tutorial={tutorial} chapter={chapter} chapterIndex={chapterIndex} word={word} onGo={go}
									notice={chapterAsked && chapterIndexAsked < 0 ? word.missing(chapterAsked) : ''} />}
			</div>
		</DeskShell>
	);
});

const TutorialChapter = observer(function TutorialChapter({ service, portal, tutorial, chapter, chapterIndex, word, onGo, notice }) {
	const [box, boxSet] = useState(null);
	const width = useBoxWidth(box);
	const previous = tutorial.chapterList[chapterIndex - 1];
	const next = tutorial.chapterList[chapterIndex + 1];
	// read only, whatever the page's state: the tutorial changes nothing
	const docState = { ...(portal.docState ?? {}), isEditing: false };
	return (
		<>
			{notice ? <Alert severity="info" sx={{ mb: 2 }}>{notice}</Alert> : null}
			{chapterIndex === 0 && tutorial.lead ? <Typography variant="body1" className="migdoc-tutorial-lead">{tutorial.lead}</Typography> : null}
			<Typography variant="h5" component="h1" className="migdoc-tutorial-title">{chapter.title}</Typography>
			{migDocTutorialParagraphList(chapter.text).map((paragraph) => <Typography key={paragraph} variant="body1" className="migdoc-tutorial-text">{paragraph}</Typography>)}
			{chapter.show ? (
				<div ref={boxSet} className="migdoc-tutorial-figure">
					{width > 0 ? (
						<ObjectFrontendMode object={service.ref} mode="figure" param={{ item: chapter.show, height: chapter.height || Math.round(Math.min(620, Math.max(380, width * 0.58))) }}
							docState={docState} instanceKey={`tutorial:${chapter.id}`} />
					) : null}
				</div>
			) : null}
			{tutorial.problemList.length ? <Typography variant="body2" color="text.secondary" className="migdoc-tutorial-problem"><TriangleAlert size={13} aria-hidden="true" />{tutorial.problemList.join('; ')}</Typography> : null}
			<nav className="migdoc-tutorial-step" aria-label={word.chapters}>
				{previous ? <Button startIcon={<ArrowLeft size={14} />} onClick={() => onGo(previous.id)}>{word.previous}: {previous.title}</Button> : <span />}
				{next ? <Button variant="contained" endIcon={<ArrowRight size={14} />} onClick={() => onGo(next.id)}>{word.next}: {next.title}</Button> : null}
			</nav>
		</>
	);
});

// the width the layout gives a box (its element, once drawn), followed while the window changes
function useBoxWidth(element) {
	const [width, widthSet] = useState(0);
	useLayoutEffect(() => {
		if (!element) return undefined;
		const measure = () => widthSet(Math.round(element.getBoundingClientRect().width));
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(element);
		return () => observer.disconnect();
	}, [element]);
	return width;
}
