/**
 * The language the player reads. The game's own source stays in plain English: as it is built, each text becomes a call to __tr
 * (tools/i18n/vite.mjs), which this answers. boot.ts sets it up before anything else is loaded, because some texts are read
 * as their file loads; so a change of language starts the page again.
 */
import { settings, type Settings } from './settings';
import { format, TIDY } from './tr';

export type Lang = 'en' | 'es';
export const LANGS: [Lang, string][] = [['en', 'English'], ['es', 'Español']];
interface Words { texts: Record<string, string>; values: Record<string, string> }
const LOAD: Record<Exclude<Lang, 'en'>, () => Promise<{ default: Words }>> = { es: () => import('./es') };

const known = (l: string | null): Lang | undefined => LANGS.find(([k]) => k === l?.slice(0, 2).toLowerCase())?.[0];

/** What was chosen, else the first of the browser's languages that there is. `?lang=es` is for a link, and for the playtester. */
export const lang: Lang = known(new URLSearchParams(location.search).get('lang'))
  ?? known((settings.language satisfies Settings['language']) || null)
  ?? navigator.languages.map(known).find(Boolean) ?? 'en';

let words: Words | null = null;
const plain = new Map<string, string>();

/** A text in the player's language. `en` is the English, where that is not the key itself. */
function tr(key: string, vals?: unknown[], en = key): string {
  if (!vals?.length) {
    let t = plain.get(key);
    if (t === undefined) plain.set(key, t = put(key, [], en));
    return t;
  }
  return put(key, vals, en);
}
function put(key: string, vals: unknown[], en: string): string {
  if (!words || !Object.hasOwn(words.texts, key)) return format(en, vals);
  return TIDY[lang](format(words.texts[key], vals, words.values));
}

/** For a word the code also uses as a name, which is not translated by itself: say('jump'). */
export const say = (en: string): string => tr(en);

/** A whole number as it is written in the language: 10,000 in English, 10 000 in Spanish (and 3500 without a gap). */
export const num = (n: number): string => lang === 'es'
  ? (Math.abs(n) < 10000 ? `${n}` : `${n}`.replace(/\B(?=(\d{3})+$)/g, ' '))
  : n.toLocaleString('en-US');

/** For dates and times: the player's own format in English, as it always was. */
export const LOCALE: string[] = lang === 'es' ? ['es-ES'] : [];

/** Load the language, and put what is already on the page (index.html) into it. */
export async function setup(): Promise<void> {
  (globalThis as unknown as { __tr: typeof tr }).__tr = tr;
  if (lang === 'en') return;
  try { words = (await LOAD[lang]()).default; } catch (e) { console.warn(`no ${lang}: English it is`, e); return; }
  plain.clear();
  document.documentElement.lang = lang;
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const t = n.nodeValue!.trim();
    if (t && Object.hasOwn(words.texts, t)) n.nodeValue = n.nodeValue!.replace(t, () => words!.texts[t]);
  }
}
