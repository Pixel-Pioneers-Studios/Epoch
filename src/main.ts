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

// ?epoch=2 (optionally &path=ascendant) skips straight to Epoch II with a typical Epoch I outcome.
const q = new URLSearchParams(location.search);
if (q.get('epoch') === '2') {
  document.getElementById('title')!.classList.add('hidden');
  game.skipToEpoch2(q.get('path') === 'ascendant' ? 'ascendant' : 'wanderer');
}

if (import.meta.env.DEV) (window as unknown as { epoch: Game }).epoch = game;
