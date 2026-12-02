// The tutorial of a partition (README.md#the-tutorial): one item of the kind tutorial at /{partition}/tutorial,
// chapters in order, each with its words and the figure it shows (the path of an item of the partition).
// The portal Tutorial shows it chapter by chapter; db-migration-tool shows that portal as its tutorial.
// Pure: the item's data in, chapters and places out.
//
//   title: …              lead: …              (the words over the first chapter)
//   chapterList:
//     - { id: check-run, title: …, text: "paragraphs, a blank line between two", show: /main/diagram/migration-check-run, height: 560 }

// the chapters as the item says them, each with an id; what is broken is left out and said
export function migDocTutorialRead(data) {
	const problemList = [];
	const chapterList = [];
	const idSet = new Set();
	const list = Array.isArray(data?.chapterList) ? data.chapterList : [];
	list.forEach((chapter, index) => {
		const id = String(chapter?.id ?? '').trim();
		if (!id) return problemList.push(`chapter ${index + 1} has no id`);
		if (idSet.has(id)) return problemList.push(`the id ${id} is given twice`);
		idSet.add(id);
		chapterList.push({
			id,
			title: String(chapter.title ?? id),
			text: String(chapter.text ?? ''),
			show: chapter.show ? String(chapter.show) : '',
			height: Number(chapter.height) > 0 ? Number(chapter.height) : 0,
		});
		return undefined;
	});
	return { title: String(data?.title ?? ''), lead: String(data?.lead ?? ''), chapterList, problemList };
}

// the paragraphs of a chapter: split by a blank line, each line break kept as a space
export function migDocTutorialParagraphList(text) {
	return String(text ?? '').split(/\n\s*\n/).map((one) => one.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean);
}

// the place of the portal Tutorial in its address: /{partition}/{chapter id}, either left out; a query
// after "?" says the language of its words (lang=ja | en): what a frame showing it asks for
export function migDocTutorialPlaceRead(at) {
	const [pathText = '', query = ''] = String(at ?? '').split('?');
	const [partition = '', chapter = ''] = pathText.split('/').filter(Boolean);
	const lang = new URLSearchParams(query).get('lang') ?? '';
	return { partition, chapter, lang: lang === 'ja' || lang === 'en' ? lang : '' };
}

// the partition and the chapter a place means, given the partitions the object has: a first part naming
// no partition of it, and nothing after it, is a chapter of the default partition (/{chapter}, as an
// address written without its partition reads); the partitions not known yet, the place as written
export function migDocTutorialPlaceResolve(place, partitionIdList, partitionDefault) {
	const isKnown = Array.isArray(partitionIdList) && partitionIdList.length > 0;
	if (place.partition && !place.chapter && isKnown && !partitionIdList.includes(place.partition)) {
		return { partition: partitionDefault, chapter: place.partition };
	}
	return { partition: place.partition || partitionDefault, chapter: place.chapter };
}

// the address of a place: the partition always written with a chapter, so the chapter is never read as
// a partition
export function migDocTutorialPlaceWrite({ partition, chapter, lang }) {
	const path = [partition, chapter].filter(Boolean).map((one) => `/${one}`).join('');
	return `${path}${lang ? `?lang=${lang}` : ''}`;
}

// what a new tutorial starts with
export function migDocTutorialTextStartGet() {
	return [
		'# the tutorial of this partition (README.md#the-tutorial): chapters in order, each its words and the',
		'# figure it shows (the path of an item of the partition)',
		'title: Tutorial',
		'lead: ""',
		'chapterList:',
		'  - id: overview',
		'    title: Overview',
		'    text: The figures of this partition, together.',
		'    show: /main/overview',
		'',
	].join('\n');
}
