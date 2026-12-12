import { Game } from './game';
import { loadCharacters } from './models';
import { Menu } from './menu';
import { PENDING_LOAD, latestSlot, parseImport } from './saves';

const INTRO_SEEN = 'epoch.introSeen';

await loadCharacters();
const game = new Game(document.getElementById('app')!);

const hideTitle = () => document.getElementById('title')!.classList.add('hidden');

// New game: the intro (first time only), then straight through the gate. Nobody picks a path; what you do decides it.
const begin = () => {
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
  label: `Epoch ${save.epoch === 2 ? 'II' : 'III'} (${save.path === 'wanderer' ? 'Wanderer' : 'Ascendant'}), from its start`,
  go: () => { hideTitle(); game.resume(save.epoch as 2 | 3, save.path, save); },
} : null;

const menu = new Menu(game, begin, playIntro, legacy);

// Death: load the most recent full save, if there is one.
const loadLast = document.getElementById('load-last')!;
game.onDeathShown = () => {
  const last = latestSlot();
  loadLast.classList.toggle('hidden', !last);
  if (last) loadLast.onclick = () => menu.load(last.snap);
};

// A load chosen mid-game reloaded the page to build the valley fresh: do it now.
const pending = parseImport(sessionStorage.getItem(PENDING_LOAD) ?? '');
sessionStorage.removeItem(PENDING_LOAD);
if (pending) menu.load(pending);

// Back from a death: straight to the start of the same epoch.
const retry = sessionStorage.getItem('epoch.retry');
sessionStorage.removeItem('epoch.retry');
if (!pending && retry === 'continue' && save) {
  hideTitle();
  game.resume(save.epoch as 2 | 3, save.path, save);
} else if (!pending && retry) {
  hideTitle();
  game.start();
}

// ?epoch=2 or ?epoch=3 (optionally &path=ascendant) skips straight there with a typical earlier run.
const q = new URLSearchParams(location.search);
const jump = q.get('epoch');
if (jump === '2' || jump === '3') {
  hideTitle();
  game.resume(jump === '2' ? 2 : 3, q.get('path') === 'ascendant' ? 'ascendant' : 'wanderer');
}

if (import.meta.env.DEV) (window as unknown as { epoch: Game }).epoch = game;

// Dev: ?playtest hands the game to the playtester (src/playtest.ts, driven by tools/playtest/run.mjs).
if (import.meta.env.DEV && q.has('playtest')) import('./playtest').then(({ install }) => install(game));

// Dev: ?intro or ?intro=N plays the intro (from shot N), whether or not it has been seen.
if (import.meta.env.DEV && q.has('intro')) {
  hideTitle();
  game.suspended = true;
  import('./cutscene').then(({ playIntro }) => playIntro(() => { game.suspended = false; game.start(); }, Number(q.get('intro')) || 0));
}
