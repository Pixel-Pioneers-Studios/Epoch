#!/usr/bin/env node
/**
 * Drafts lines for the tribe with a free model, for a person to review. The game never calls this: lines that are
 * approved get copied into src/ as plain text.
 *
 *   npm run dialogue                  everyone in tribe.mjs
 *   npm run dialogue -- Ka Ena        only those
 *   npm run dialogue -- --dry         print the first prompt, send nothing
 *   npm run dialogue -- --groq        use gpt-oss-120b (see MODELS: it may reach a provider other than Groq)
 *
 * Output: tools/dialogue/drafts/tribe.md (tribe-2.md if there is one already: a review is never overwritten).
 * Needs FreeLLMAPI on :3001 and FREELLMAPI_API_KEY in the environment (or `launchctl setenv`).
 */
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PEOPLE, MOMENTS } from './tribe.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = process.env.FREELLMAPI_URL ?? 'http://127.0.0.1:3001/v1';
const EACH = 3;

/**
 * The router cannot be told which provider to use, only which model, and it fails over between everyone who hosts that
 * model. Gemini is hosted by Google alone (of the providers with a key here). gpt-oss-120b is on Groq and on OVH.
 */
const MODELS = {
  google: { id: 'gemini-3.5-flash-lite', platform: 'google' },
  groq: { id: 'gpt-oss-120b', platform: 'groq' },
};

const args = process.argv.slice(2);
const model = args.includes('--groq') ? MODELS.groq : MODELS.google;
const wanted = args.filter((a) => !a.startsWith('--')).map((a) => a.toLowerCase());
const unknown = wanted.filter((w) => !PEOPLE.some((p) => p.name.toLowerCase() === w));
if (unknown.length) fail(`Nobody called ${unknown.join(', ')}. There is ${PEOPLE.map((p) => p.name).join(', ')}.`);
const people = PEOPLE.filter((p) => !wanted.length || wanted.includes(p.name.toLowerCase()));

function fail(why) { console.error(why); process.exit(1); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function apiKey() {
  const ok = (k) => /^freellmapi-\S+$/.test(k ?? '');
  if (ok(process.env.FREELLMAPI_API_KEY)) return process.env.FREELLMAPI_API_KEY;
  // A shell opened before `launchctl setenv` still has the old value.
  try {
    const k = execFileSync('launchctl', ['getenv', 'FREELLMAPI_API_KEY'], { encoding: 'utf8' }).trim();
    if (ok(k)) return k;
  } catch { /* not a Mac, or not set */ }
  fail('FREELLMAPI_API_KEY is not set (or is not a freellmapi- key).');
}

function prompt(p) {
  return `Write spoken lines for ${p.name}, one of a small Stone Age tribe living in a cave in a cold valley.
${p.name}: ${p.nature}
${p.name} already says things like:
${p.own.map((l) => `- ${l}`).join('\n')}

How the tribe talks:
- Short, plain words. One to three short sentences, 14 words at most in all.
- Broken but clear grammar, no contractions. Concrete things they can see, hear, touch or smell.
- Real people with worries and humour. Not mystical, not poetic, no prophecy, no spirits or gods, no "strange one".
- They know: cave, sticks, stones, hides, deer, wolves, grass, water, weather, family. No numbers above three, no metal,
  cloth, houses, animals kept by people, or units of time or distance.
- They have no spears, boots or salt, and no word for a coat: to them it is a skin.
- They call the visitor "Stranger" or "you". Do not give anyone else a name.
- Only speech: no actions, no quotation marks. Do not repeat the example lines.

For each moment write ${EACH} different lines ${p.name} could say. Each should sound like ${p.name} and nobody else.
In moments marked NO FIRE the tribe has never made fire: do not mention fire, flames, smoke, burning or cooking.
${MOMENTS.map((m) => `- ${m.id}${m.fire ? '' : ' (NO FIRE)'}: ${m.when}`).join('\n')}

Answer with JSON only: an object whose keys are ${MOMENTS.map((m) => m.id).join(', ')}, each an array of ${EACH} strings.`;
}

/** What is wrong with a line, or null. Catches rule breaks; whether it is any good is for the reviewer. */
function problem(line, moment, seen) {
  const words = line.split(/\s+/).length;
  if (words > 16) return `${words} words`;
  if (!moment.fire && /\b(fires?|flames?|smoke|burn\w*|cook\w*|embers?|hearth)\b/i.test(line)) return 'speaks of fire too early';
  const bad = line.match(/\b(spirits?|gods?|magic|demons?|souls?|curse\w*|prophe\w*|strange one|metal|iron|cloth|fabric|house|minutes?|hours?|miles?|okay|ok|boots?|soup|salt|coats?|spears?|red flowers?)\b/i);
  if (bad) return `"${bad[0]}"`;
  if (/\w['’](t|re|ll|ve|m|d)\b|\b(it|that|he|she|what|there)['’]s\b/i.test(line)) return 'contraction';
  const name = line.match(/(?<![.?!…]\s)(?<!^)\b[A-Z][a-z]+/g)?.find((w) => w !== 'Stranger');
  if (name) return `names "${name}"`;
  if (moment.id === 'wolf' && /\byour arm\b/i.test(line)) return 'the stranger was not the one bitten';
  if (/[*"“”<>()[\]]/.test(line)) return 'not just speech';
  if (seen.has(line.toLowerCase())) return 'said already';
  return null;
}

async function ask(key, text) {
  for (let go = 1; ; go++) {
    let res, body;
    try {
      res = await fetch(`${BASE}/chat/completions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: model.id, temperature: 0.9, max_tokens: 4000, messages: [{ role: 'user', content: text }] }),
        signal: AbortSignal.timeout(90_000),
      });
      body = await res.json();
    } catch (e) {
      if (go >= 3) throw new Error(`no answer from the router: ${e.message}`);
      await sleep(3000 * go);
      continue;
    }
    if (res.ok) {
      const via = body._routed_via?.platform;
      if (via !== model.platform) throw Object.assign(new Error(`answered by ${via ?? 'an unknown provider'}, not ${model.platform}`), { stop: true });
      try {
        const said = body.choices[0].message.content;
        return JSON.parse(said.slice(said.indexOf('{'), said.lastIndexOf('}') + 1));
      } catch { if (go >= 3) throw new Error('the answer was not JSON'); continue; }
    }
    const why = body.error?.message ?? `HTTP ${res.status}`;
    const wait = body.error?.retryAtMs ? body.error.retryAtMs - Date.now() : 4000 * go;
    if (res.status === 401 || res.status === 404 || go >= 3 || wait > 90_000) throw Object.assign(new Error(why), { stop: true });
    await sleep(Math.max(1000, wait));
  }
}

if (args.includes('--dry')) { console.log(prompt(people[0])); process.exit(0); }

const key = apiKey(), seen = new Set(PEOPLE.flatMap((p) => p.own.map((l) => l.toLowerCase())));
const out = [], dropped = [], failed = [];
let kept = 0;
// One at a time: the free tiers refuse bursts.
for (const p of people) {
  process.stdout.write(`${p.name}… `);
  let got;
  try { got = await ask(key, prompt(p)); } catch (e) {
    console.log(`failed: ${e.message}`);
    failed.push(`${p.name}: ${e.message}`);
    if (e.stop) break;
    continue;
  }
  out.push(`## ${p.name}`, '', p.nature, '');
  let n = 0;
  for (const m of MOMENTS) {
    const lines = (Array.isArray(got[m.id]) ? got[m.id] : []).filter((l) => typeof l === 'string').map((l) => l.trim().replace(/^["“]|["”]$/g, ''));
    out.push(`**${m.id}**: ${m.when}`, '');
    for (const l of lines) {
      const bad = problem(l, m, seen);
      if (bad) { dropped.push(`- ${p.name}, ${m.id}: ${l} (${bad})`); continue; }
      seen.add(l.toLowerCase());
      out.push(`- [ ] ${l}`);
      n++;
    }
    out.push('');
  }
  kept += n;
  console.log(`${n} lines`);
}
if (!kept) fail('No lines drafted; nothing written.');

const dir = join(HERE, 'drafts');
mkdirSync(dir, { recursive: true });
let file = join(dir, 'tribe.md');
for (let i = 2; existsSync(file); i++) file = join(dir, `tribe-${i}.md`);
writeFileSync(file, [
  '# Tribe lines to review', '',
  `Drafted by ${model.id} (${model.platform}). Put an x in the box of each line to keep, and edit any wording you like.`, '',
  ...out,
  ...(dropped.length ? ['## Thrown out by the checks', '', ...dropped, ''] : []),
  ...(failed.length ? ['## Not drafted', '', ...failed.map((f) => `- ${f}`), ''] : []),
].join('\n'));
console.log(`${kept} lines to review, ${dropped.length} thrown out: ${relative(process.cwd(), file)}`);
if (failed.length) process.exitCode = 1;
