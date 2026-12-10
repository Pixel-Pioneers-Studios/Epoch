import { Game, Path } from './game';
import { playIntro } from './cutscene';
import { loadCharacters } from './models';

const INTRO_SEEN = 'epoch.introSeen';

await loadCharacters();
const game = new Game(document.getElementById('app')!);

document.getElementById('begin')!.onclick = () => {
  document.getElementById('title')!.classList.add('hidden');
  const showPaths = () => document.getElementById('paths')!.classList.remove('hidden');
  // The intro plays once per browser; after that, Begin goes straight to choosing a path.
  if (localStorage.getItem(INTRO_SEEN)) return showPaths();
  playIntro(() => { localStorage.setItem(INTRO_SEEN, '1'); showPaths(); });
};

document.querySelectorAll<HTMLButtonElement>('.card').forEach((card) => {
  card.onclick = () => {
    document.getElementById('paths')!.classList.add('hidden');
    game.start(card.dataset.path as Path);
  };
});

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

// ?epoch=2 or ?epoch=3 (optionally &path=ascendant) skips straight there with a typical earlier run.
const q = new URLSearchParams(location.search);
const jump = q.get('epoch');
if (jump === '2' || jump === '3') {
  document.getElementById('title')!.classList.add('hidden');
  game.resume(jump === '2' ? 2 : 3, q.get('path') === 'ascendant' ? 'ascendant' : 'wanderer');
}

if (import.meta.env.DEV) (window as unknown as { epoch: Game }).epoch = game;
