import * as THREE from 'three';
import { num } from './lang';
import { Game, RETRY_RECORD } from './game';
import { ROUTE_NAME, divFromSave, route } from './divergence';
import { World } from './world';
import { LATER_FILES, laterModels, loadCharacters } from './models';
import { Menu } from './menu';
import { Sound } from './sound';
import { drawTextures } from './textures';
import { breathe, failed, leaveOut, loaded, modelFile, progress, tidy } from './loading';
import { pendingJourney, showJourney } from './journey';
import { ERAS, isLater, LAST_EPOCH, yearsInto } from './epochs';
import { here, setPlace, JOURNEY, PLACES, type PlaceId } from './place';
import { PASS } from './noise';
import { PENDING_LOAD, latestSlot, parseImport } from './saves';

const INTRO_SEEN = 'epoch.introSeen';
/** On the way to a new land: its map covers the loading. */
const trip = pendingJourney();
const arrived = trip ? showJourney(trip) : null;
/**
 * Someone new (no save of any kind, starting at the beginning) is shown the title as soon as Epoch I's models are in; what
 * later epochs need follows in the background. Anyone else loads everything first, as before. Playtests load it all, unless `&lazy`.
 */
const asked = new URLSearchParams(location.search);
const fresh = here.id === 'valley' && !trip && !latestSlot() && !Game.loadSave() && !sessionStorage.getItem(PENDING_LOAD)
  && !sessionStorage.getItem('epoch.retry') && !isLater(Number(asked.get('epoch'))) && (!asked.has('playtest') || asked.has('lazy'));
/** Whatever needs the later epochs' models waits for them (at once, unless this is a new player's first minute). */
const withLater = (go: () => void) => laterModels().then(go, (e) => {
  console.warn('later models', e);
  game.ui.toast('<small>Still fetching the next age. Check your connection and try again.</small>');
});

/** Everything up front, behind the loading screen: models, sounds, the valley itself, and the intro if it is next. */
async function load(): Promise<Game> {
  progress('models', 0, `Fetching ${here.name.replace('The ', 'the ')}`);
  const sound = new Sound();
  if (fresh) leaveOut(LATER_FILES);
  const models = loadCharacters(modelFile, fresh);
  models.catch(() => {}); // reported below, once the sounds are done
  // Sound is never worth failing over: without it the game plays on in silence.
  await sound.prepare((f) => progress('sounds', f)).catch((e) => console.warn('no sound', e));
  await models;
  progress('models', 1, 'Growing the grass');
  await breathe();
  await drawTextures((f) => progress('world', f * 0.3), breathe);
  const g = new Game(document.getElementById('app')!, sound);
  progress('world', 0.6, 'Waking the tribe');
  await breathe();
  g.warm();
  if (!localStorage.getItem(INTRO_SEEN)) await import('./cutscene').catch(() => {});
  progress('world', 1);
  await breathe();
  return g;
}
/** The game being played. Moving on to a new land replaces it with one built for that land (see moveOn). */
let game = await load().catch((e) => { failed(e); throw e; });
void tidy();
// Tried again by whatever needs it, if this fails.
if (fresh) laterModels().catch((e) => console.warn('later models', e));

document.getElementById('title')!.classList.remove('hidden');
performance.mark('epoch-title'); // for the playtests that time the first load
const hideTitle = () => document.getElementById('title')!.classList.add('hidden');

// New game: the intro (first time only), then straight through the gate. Nobody picks a path; what you do decides it.
const begin = () => {
  // The title stands in front of the land you were last in; a new story starts in the first one.
  if (here.id !== 'valley' && localStorage.getItem(INTRO_SEEN)) {
    sessionStorage.setItem('epoch.retry', 'start');
    game.skipExitSave = true;
    game.ui.fade(true);
    setTimeout(() => location.reload(), 450);
    return;
  }
  hideTitle();
  if (localStorage.getItem(INTRO_SEEN)) return game.start();
  playIntro();
};
const playIntro = () => {
  hideTitle();
  game.suspended = true;
  import('./cutscene').then(({ playIntro }) => playIntro(() => {
    localStorage.setItem(INTRO_SEEN, '1');
    game.suspended = false;
    game.start();
  }));
};

document.getElementById('retry')!.onclick = () => { game.skipExitSave = true; game.retry(); };
document.getElementById('wake')!.onclick = () => game.revive();
document.getElementById('again')!.onclick = () => location.reload();
document.getElementById('next-epoch')!.onclick = () => withLater(() => game.nextEpoch());

// An old start-of-epoch checkpoint (saved by every build before full saves): still offered when there is no full save.
const save = Game.loadSave();
const legacy = save ? {
  label: `Epoch ${ERAS[save.epoch].roman} (${ROUTE_NAME[route(divFromSave(save))]}), from its start`,
  go: () => {
    if ((save.place ?? 'valley') === here.id) { hideTitle(); fromStart(); return; }
    sessionStorage.setItem('epoch.retry', 'continue');
    game.skipExitSave = true;
    location.reload();
  },
} : null;

/** The start of the epoch you had got to, again. Where the way in is over the sea, that is the quay. */
function fromStart(told = false): void {
  game.resume(save!.epoch, 0, save!);
  if (here.bySea && !told) game.arriveBySea();
}

const menu = new Menu(game, begin, playIntro, legacy);

// Death: load the most recent full save, if there is one.
const loadLast = document.getElementById('load-last')!;
/** Hook a game up to the page: the menus, death, moving on, and the dev handles. */
function use(g: Game): void {
  game = g;
  menu.use(g);
  g.onDeathShown = () => {
    const last = latestSlot();
    loadLast.classList.toggle('hidden', !last);
    if (last) loadLast.onclick = () => menu.load(last.snap);
  };
  g.onMigrate = () => void moveOn();
  if (import.meta.env.DEV) (window as unknown as { epoch: Game }).epoch = g;
  (window as unknown as { playtest?: { adopt(g: Game): void } }).playtest?.adopt(g);
}

/** The next frame, or a tenth of a second if frames have stopped (a hidden tab). */
const nextFrame = () => new Promise<void>((r) => { requestAnimationFrame(() => r()); setTimeout(r, 100); });

/**
 * Run `steps` between frames, about `budget` ms of each, with `place` as the land while they run and the one being played
 * put back in between: two lands are alive at once, and each only ever sees its own ground and water. A step that yields true
 * is the last of its frame. Returns the longest a frame was held up, and the time it all took.
 */
async function slowly(steps: Generator<boolean | void>, place: PlaceId, budget = 6): Promise<{ worst: number; took: number }> {
  const t0 = Date.now();
  let worst = 0;
  for (;;) {
    const a = Date.now(), back = here.id;
    let done = false;
    setPlace(place);
    try {
      while (Date.now() - a < budget) { const s = steps.next(); if (s.done) done = true; if (s.done || s.value) break; }
    } finally { setPlace(back); }
    worst = Math.max(worst, Date.now() - a);
    if (done) return { worst, took: Date.now() - t0 };
    await nextFrame();
  }
}

/** Wait, a frame at a time, until `ok()`. */
async function until(ok: () => boolean): Promise<void> { while (!ok()) await nextFrame(); }

/**
 * The years going by on the walk through the pass, low on the screen: the count runs down as you go, and the new land's
 * name comes up as the canyon opens. The map used to tell this; now you walk it.
 */
function passYears(epoch: number, to: PlaceId): (k: number) => void {
  const el = document.createElement('div');
  el.id = 'pass-years';
  el.innerHTML = '<p class="py-years"></p><p class="py-name"></p>';
  document.body.appendChild(el);
  const [y0, y1] = yearsInto(epoch), years = el.querySelector('.py-years')!, name = el.querySelector('.py-name')!;
  name.textContent = PLACES[to].name;
  let gone = false;
  return (k: number) => {
    if (gone) return;
    if (k > 1.6) { gone = true; el.classList.remove('on'); setTimeout(() => el.remove(), 2000); return; }
    const e = Math.min(1, Math.max(0, k)), y = Math.round(y0 * (y1 / y0) ** (e * e * (3 - 2 * e)));
    years.textContent = `${num(y > 20000 ? Math.round(y / 1000) * 1000 : y)} BCE`;
    el.classList.toggle('on', k > 0.05);
    el.classList.toggle('named', k > 0.85);
  };
}

/**
 * The people move on, and you follow them on foot. When you are into the canyon to the north (the way on), the next land is
 * built a little each frame while this one is still played. At the bend halfway, where both lands' canyons are the same rock,
 * this land's game is thrown away and the new one, made ready meanwhile, has its turn, with you put down at the same step of its way in,
 * facing the same way under the same sky. Models, sounds and the renderer are kept. No map, nothing goes black.
 * Where the way on is over the sea it is the same, with a ship for the canyon and thick fog for the bend (crossing.ts).
 */
async function moveOn(): Promise<void> {
  await laterModels().catch(() => {}); // a fresh Game for the next land needs them; a failure shows when it is built
  const trip = pendingJourney(), save = Game.loadSave();
  sessionStorage.removeItem('epoch.retry');
  if (!trip || !save) { location.reload(); return; }
  const years = passYears(save.epoch, trip.to);
  const sea = game.crossing;
  const along = () => sea ? sea.way() : (game.inWayOn()?.s ?? -1) / PASS.L;
  // Into the canyon, or cast off: start on the next land.
  await until(() => { years(along()); return sea ? sea.stage === 'out' : along() > 0.02; });
  // There is no walking back out of the fog: a reload in the middle of it goes on to the new land, over the map.
  if (sea) { sessionStorage.setItem('epoch.retry', 'continue'); sessionStorage.setItem(JOURNEY, JSON.stringify(trip)); }
  const ms: Record<string, number> = {};
  const outdoor = new THREE.Group(), from = here.id;
  setPlace(trip.to);
  const world = new World(outdoor, true, save.epoch === 4); // Epoch IV's land is in drought: paint it dry as it is built
  setPlace(from);
  let built = false;
  const dev = window as unknown as { landState?: string };
  if (import.meta.env.DEV) dev.landState = 'building';
  // Then its game is made and its town laid out in it, the scenery merged, the shaders built and everything drawn once out of
  // sight (Game.prepare), all between frames of this one, so that at the bend there is nothing left to do but change over.
  let next: Game | null = null, ready = false;
  void (async () => {
    const step = async (k: string, steps: Generator<boolean | void>, budget?: number) => {
      const b = await slowly(steps, trip.to, budget);
      ms[k] = b.took; ms[`${k}Worst`] = b.worst; ms.worst = Math.max(ms.worst ?? 0, b.worst);
    };
    await step('world', world.steps());
    if (import.meta.env.DEV) { // as built, before the new game lays its town over it (the playtester compares it with one built all at once)
      const w = window as unknown as { playtest?: { worldPrint(f: boolean, of: World): unknown }; landPrint?: unknown };
      setPlace(trip.to); w.landPrint = w.playtest?.worldPrint(false, world); setPlace(from);
    }
    await nextFrame();
    const made: { g?: Game } = {};
    await step('game', (function* () {
      const g = made.g = new Game(document.getElementById('app')!, game.sound, game.screen, { outdoor, world });
      g.hold();
      yield true;
      yield* g.resuming(save.epoch, 0, save); // its title comes up where the canyon opens out: the new age begins there
    })());
    next = made.g!;
    built = true;
    await step('ready', next.prepare(game.phase, !sea), 4);
    ready = true;
    if (import.meta.env.DEV && dev.landState === 'building') dev.landState = 'built';
  })();
  // Halfway, if it is ready (it nearly always is long before: the far end of the canyon is shut, so you cannot overshoot).
  // Running flat out you can be there before the last of it has been drawn: a few steps' grace, then it has to do.
  await until(() => { years(along()); return built && (sea ? sea.ready() && ready : along() >= (PASS.MID + (ready ? 0 : 20)) / PASS.L); });
  let t = Date.now();
  const lap = (k: string) => { const n = Date.now(); ms[k] = n - t; t = n; };
  const old = game, g = next!, shaders = g.screen.renderer.info.programs!.length;
  const deck = sea && old.shipOver(), hand = deck ? null : old.handOver();
  old.dispose();
  old.ui.wipe();
  setPlace(trip.to);
  lap('dispose');
  const say = g.wake(old.input.down);
  use(g);
  say();
  if (hand) g.enterByPass(hand); else g.enterByShip(sea!, deck!);
  if (sea) { sessionStorage.removeItem('epoch.retry'); sessionStorage.removeItem(JOURNEY); }
  lap('enter');
  if (ready) g.frame(1 / 60); else g.warm();
  lap('draw');
  if (import.meta.env.DEV) {
    dev.landState = 'switched';
    const w = window as unknown as { landBuild?: unknown[] };
    w.landBuild = [...(w.landBuild ?? []), { to: trip.to, ...ms, ready, late: g.screen.renderer.info.programs!.length - shaders }]; // `late`: shaders the first frame still had to build
  }
  // On to the mouth, and a little past it, with the years still counting down.
  const inWayIn = () => { const p = g.inWayIn(); return p ? p.s / PASS.L : 2; };
  const on = sea ? () => sea.way() : inWayIn;
  await until(() => { years(on()); return on() > 1.6; });
}
use(game);

// A load chosen mid-game reloaded the page to build the valley fresh: do it now.
const pending = parseImport(sessionStorage.getItem(PENDING_LOAD) ?? '');
sessionStorage.removeItem(PENDING_LOAD);
if (pending) menu.load(pending);

// Back from a death: straight to the start of the same epoch.
const retry = sessionStorage.getItem('epoch.retry');
sessionStorage.removeItem('epoch.retry');
// What Sovereign had learned before you died in Epoch I (Game.retry); only ever read once, straight after that death.
const keptRecord = sessionStorage.getItem(RETRY_RECORD);
sessionStorage.removeItem(RETRY_RECORD);
if (!pending && retry === 'continue' && save) {
  hideTitle();
  fromStart(!!(trip && arrived));
  if (trip && arrived) {
    game.paused = true;
    void arrived().then(() => { game.paused = false; if (here.bySea) game.arriveBySea(); else game.arriveByRoad(); });
  }
} else if (!pending && retry) {
  hideTitle();
  game.start();
  if (retry === 'start' && keptRecord) {
    try { game.setRecord(JSON.parse(keptRecord)); } catch { /* damaged: he starts over with nothing */ }
  }
}

// ?epoch=2 and up (optionally &div=0..100, or the old &path=ascendant for 100) skips straight there with a typical earlier run. In development that
// includes an epoch still being built, which the story does not lead to yet.
const q = new URLSearchParams(location.search);
const jump = Number(q.get('epoch'));
if (isLater(jump) && (jump <= LAST_EPOCH || import.meta.env.DEV)) {
  hideTitle();
  game.resume(jump, q.get('path') === 'ascendant' ? 100 : Number(q.get('div')) || 0);
}


// Dev: ?playtest hands the game to the playtester (src/playtest.ts, driven by tools/playtest/run.mjs).
if (import.meta.env.DEV && q.has('playtest')) import('./playtest').then(({ install }) => install(game));

// Dev: ?intro or ?intro=N plays the intro (from shot N), whether or not it has been seen.
if (import.meta.env.DEV && q.has('intro')) {
  hideTitle();
  game.suspended = true;
  import('./cutscene').then(({ playIntro }) => playIntro(() => { game.suspended = false; game.start(); }, Number(q.get('intro')) || 0));
}

loaded();
