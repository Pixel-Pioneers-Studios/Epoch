/** Spanish, loaded only by those who read it: the sentences, the short texts, and what index.html says. */
import sentences from '../tools/i18n/es.json';
import short from '../tools/i18n/es.words.json';
import page from '../tools/i18n/es.page.json';

export default { texts: { ...page, ...short.source, ...sentences } as Record<string, string>, values: short.values as Record<string, string> };
