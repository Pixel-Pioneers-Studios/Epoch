/** How a translation is put together (tools/i18n/core.mjs says where the calls come from). Runs in the game and in the tools. */

/** What a language does with its words: `values` are single words that arrive as a value ("cave") and that the game also compares,
 * so they are only translated here, on their way into a sentence; `tidy` mends what two texts do to each other ("de el" -> "del"). */
export const TIDY: Record<string, (t: string) => string> = {
  es: (t) => t.replace(/ y (?=(?:<b>)?(?:I(?![aeou])|Hi(?!e)))/g, ' e ').replace(/\b([Dd]e|[Aa]) el (?=[a-záéíóúñ])/g, '$1l ').replace(/\b1 palos\b/g, '1 palo'),
};

export function format(text: string, vals: unknown[] = [], words?: Record<string, string>): string {
  return text.replace(/\{\{|\{(\d+)(?:\?([^{}]*))?\}/g, (m, i, picks) => {
    if (m === '{{') return '{';
    const v = String(vals[i]);
    if (picks === undefined) return words && Object.hasOwn(words, v) ? words[v] : v;
    const all = (picks as string).split('|').map((p) => { const k = p.indexOf('='); return [p.slice(0, k), p.slice(k + 1)]; });
    return (all.find(([k]) => k === v) ?? all[all.length - 1])[1];
  });
}
