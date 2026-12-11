import { Game, Path } from './game';
import { loadCharacters } from './models';

const INTRO_SEEN = 'epoch.introSeen';

await loadCharacters();
const game = new Game(document.getElementById('app')!);

// Begin: the intro (first time only), then straight through the gate. Nobody picks a path; what you do decides it.
const begin = () => {
  document.getElementById('title')!.classList.add('hidden');
  if (localStorage.getItem(INTRO_SEEN)) return game.start();
  game.suspended = true;
  import('./cutscene').then(({ playIntro }) => playIntro(() => {
    localStorage.setItem(INTRO_SEEN, '1');
    game.suspended = false;
    game.start();
  }));
};
document.getElementById('begin')!.onclick = begin;
document.getElementById('retry')!.onclick = () => game.retry();

document.getElementById('again')!.onclick = () => location.reload();
document.getElementById('next-epoch')!.onclick = () => game.nextEpoch();

// Continue: rebuild the valley at the start of the last epoch you reached.
const save = Game.loadSave();
const cont = document.getElementById('continue') as HTMLButtonElement;
if (save) {
  cont.textContent = `Continue: Epoch ${save.epoch === 2 ? 'II' : 'III'} (${save.path === 'wanderer' ? 'Wanderer' : 'Ascendant'})`;
  cont.classList.remove('hidden');
  cont.onclick = () => {
    document.getElementById('title')!.classList.add('hidden');
    game.resume(save.epoch as 2 | 3, save.path, save);
  };
}

// Back from a death: straight to the start of the same epoch.
const retry = sessionStorage.getItem('epoch.retry');
sessionStorage.removeItem('epoch.retry');
if (retry === 'continue' && save) {
  document.getElementById('title')!.classList.add('hidden');
  game.resume(save.epoch as 2 | 3, save.path, save);
} else if (retry) {
  document.getElementById('title')!.classList.add('hidden');
  game.start();
}

// ?epoch=2 or ?epoch=3 (optionally &path=ascendant) skips straight there with a typical earlier run.
const q = new URLSearchParams(location.search);
const jump = q.get('epoch');
if (jump === '2' || jump === '3') {
  document.getElementById('title')!.classList.add('hidden');
  game.resume(jump === '2' ? 2 : 3, q.get('path') === 'ascendant' ? 'ascendant' : 'wanderer');
}

if (import.meta.env.DEV) (window as unknown as { epoch: Game }).epoch = game;

// Dev: ?intro or ?intro=N plays the intro (from shot N), whether or not it has been seen.
if (import.meta.env.DEV && q.has('intro')) {
  document.getElementById('title')!.classList.add('hidden');
  game.suspended = true;
  import('./cutscene').then(({ playIntro }) => playIntro(() => { game.suspended = false; game.start(); }, Number(q.get('intro')) || 0));
}
