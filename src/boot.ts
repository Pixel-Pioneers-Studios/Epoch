/** The first thing to run: the player's language, then the game. */
import { setup } from './lang';

await setup();
await import('./main');
