import * as THREE from 'three';
import { Game } from './game';
import { World } from './world';
import { loadCharacters } from './models';
import { Menu } from './menu';
import { Sound } from './sound';
import { drawTextures } from './textures';
import { breathe, failed, loaded, modelFile, progress, tidy } from './loading';
import { pendingJourney, showJourney } from './journey';
import { here, setPlace, type PlaceId } from './place';
import { PENDING_LOAD, ROMAN, latestSlot, parseImport } from './saves';

const INTRO_SEEN = 'epoch.introSeen';
/** On the way to a new land: its map covers the loading. */
const trip = pendingJourney();
const arrived = trip ? showJourney(trip) : null;

/** Everything up front, behind the loading screen: models, sounds, the valley itself, and the intro if it is next. */
async function load(): Promise<Game> {
  progress('models', 0, `Fetching ${here.name.replace('The ', 'the ')}`);
  const sound = new Sound();
  const models = loadCharacters(modelFile);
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

document.getElementById('title')!.classList.remove('hidden');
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
document.getElementById('again')!.onclick = () => location.reload();
document.getElementById('next-epoch')!.onclick = () => game.nextEpoch();

// An old start-of-epoch checkpoint (saved by every build before full saves): still offered when there is no full save.
const save = Game.loadSave();
const legacy = save ? {
  label: `Epoch ${ROMAN[save.epoch]} (${save.path === 'wanderer' ? 'Wanderer' : 'Ascendant'}), from its start`,
  go: () => {
    if ((save.place ?? 'valley') === here.id) { hideTitle(); game.resume(save.epoch as 2 | 3 | 4, save.path, save); return; }
    sessionStorage.setItem('epoch.retry', 'continue');
    game.skipExitSave = true;
    location.reload();
  },
} : null;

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
 * put back in between: two lands are alive at once, and each only ever sees its own ground and water. Returns the longest
 * a frame was held up, and the time it all took.
 */
async function slowly(steps: Generator<void>, place: PlaceId, budget = 6): Promise<{ worst: number; took: number }> {
  const back = here.id, t0 = Date.now();
  let worst = 0;
  for (;;) {
    const a = Date.now();
    let done = false;
    setPlace(place);
    try {
      while (Date.now() - a < budget) if (steps.next().done) { done = true; break; }
    } finally { setPlace(back); }
    worst = Math.max(worst, Date.now() - a);
    if (done) return { worst, took: Date.now() - t0 };
    await nextFrame();
  }
}

/**
 * The people move on. The next land is built a little each frame while the map of the road is up and the old game still
 * runs under it; only then is the old one thrown away and a new Game made round the new world, picking up the save the old
 * game just stored. Models, sounds and the renderer are kept.
 */
async function moveOn(): Promise<void> {
  const trip = pendingJourney(), save = Game.loadSave();
  sessionStorage.removeItem('epoch.retry');
  if (!trip || !save) { location.reload(); return; }
  const ready = showJourney(trip);
  // Wall-clock milliseconds (Date.now: the playtester stops performance.now). `worst`: the longest frame the build held up.
  const ms: Record<string, number> = {};
  const outdoor = new THREE.Group(), from = here.id;
  setPlace(trip.to);
  const world = new World(outdoor, true);
  setPlace(from);
  const built = await slowly(world.steps(), trip.to);
  ms.world = built.took; ms.worst = built.worst;
  if (import.meta.env.DEV) { // as built, before the new game lays its town over it (the playtester compares it with one built all at once)
    const w = window as unknown as { playtest?: { worldPrint(f: boolean, of: World): unknown }; landPrint?: unknown };
    setPlace(trip.to); w.landPrint = w.playtest?.worldPrint(false, world); setPlace(from);
  }
  let t = Date.now();
  const lap = (k: string) => { const n = Date.now(); ms[k] = n - t; t = n; };
  const old = game, screen = old.dispose();
  old.ui.wipe();
  setPlace(trip.to);
  lap('dispose');
  const g = new Game(document.getElementById('app')!, old.sound, screen, { outdoor, world });
  lap('game');
  g.warm();
  lap('warm');
  use(g);
  g.resume(save.epoch as 2 | 3 | 4, save.path, save);
  lap('resume');
  if (import.meta.env.DEV) (window as unknown as { landBuild: unknown[] }).landBuild = [...((window as unknown as { landBuild?: unknown[] }).landBuild ?? []), { to: trip.to, ...ms }];
  g.ui.fade(false);
  g.paused = true;
  await ready();
  g.paused = false;
  g.arriveByRoad();
}
use(game);

// A load chosen mid-game reloaded the page to build the valley fresh: do it now.
const pending = parseImport(sessionStorage.getItem(PENDING_LOAD) ?? '');
sessionStorage.removeItem(PENDING_LOAD);
if (pending) menu.load(pending);

// Back from a death: straight to the start of the same epoch.
const retry = sessionStorage.getItem('epoch.retry');
sessionStorage.removeItem('epoch.retry');
if (!pending && retry === 'continue' && save) {
  hideTitle();
  game.resume(save.epoch as 2 | 3 | 4, save.path, save);
  if (trip && arrived) {
    game.paused = true;
    void arrived().then(() => { game.paused = false; game.arriveByRoad(); });
  }
} else if (!pending && retry) {
  hideTitle();
  game.start();
}

// ?epoch=2 or ?epoch=3 (optionally &path=ascendant) skips straight there with a typical earlier run.
const q = new URLSearchParams(location.search);
const jump = q.get('epoch');
if (jump === '2' || jump === '3' || jump === '4') {
  hideTitle();
  game.resume(Number(jump) as 2 | 3 | 4, q.get('path') === 'ascendant' ? 'ascendant' : 'wanderer');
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
