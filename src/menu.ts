import type { Game, Snapshot } from './game';
import { here } from './place';
import { laterModels } from './models';
import { lang, LANGS } from './lang';
import { settings, setSettings, resetSettings, Settings } from './settings';
import { quality } from './quality';
import {
  SlotId, SLOTS, SLOT_NAME, readSlot, deleteSlot, latestSlot, describe, download, parseImport, PENDING_LOAD,
} from './saves';
import CHANGELOG from '../CHANGELOG.md?raw';

const ISSUES = 'https://github.com/Pixel-Pioneers-Studios/Epoch/issues/new';
/** True in the build for itch.io (vite.config.ts), whose title links to the game's page there, for a rating or a comment. */
declare const __ITCH__: boolean;
declare const __CRAZY__: boolean;
// CrazyGames wants text of at least 11 px in its smallest (800x450) frame, so its build raises the few smaller labels.
if (__CRAZY__) {
  const s = document.createElement('style');
  s.textContent = '.slot small, #compass span small, .menu-btn small, .menu-hint kbd, .slot-name, .changelog h4, .settings h4 { font-size: 11px !important; }';
  document.head.appendChild(s);
}
const ITCH_PAGE = 'https://wronglysod.itch.io/epoch';

const $ = (id: string) => document.getElementById(id)!;

const CONTROLS: [string, string][] = [
  ['W A S D', 'Move'],
  ['Mouse', 'Look and aim'],
  ['Shift', 'Sprint'],
  ['Space', 'Jump; in a fight, spring aside (or back, standing still)'],
  ['Q', 'Crouch'],
  ['Click', 'Strike (hold for a heavy blow)'],
  ['Right click', 'Hold to aim a spear or a flint, let go to throw (click to think better of it); with a shield up in a raid, guard'],
  ['E', 'Interact (hold for longer actions)'],
  ['F', 'Use 2879 tech (they will see it)'],
  ['C', 'Craft'],
  ['V', 'Treat your wounds: salve, or a meal'],
  ['R', 'Raise your guard (shield, club, or the shaft of a spear). Just as a blow lands, it turns it aside'],
  ['X', 'Change between spear and club'],
  ['H', 'Send a hunting party'],
  ['1 – 9', 'Answer in a conversation'],
  ['Tab', 'Hold to see every bar, goal and thing you carry'],
  ['Scroll', 'Zoom the camera'],
  ['Esc / P', 'Pause menu (Esc stops a lesson first)'],
  ['T', 'Turn off the tutorial hints, while one is up'],
  ['F5', 'Quicksave'],
  ['F9', 'Quickload'],
];

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const inline = (t: string) => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');

/**
 * CHANGELOG.md (the same file as in the repo) as HTML: `## date` sections, `### kind` headings and `- ` items, an item
 * running on over indented lines. Everything above the first date is left out.
 */
function changelogHtml(md: string): string {
  const out: string[] = [];
  let item: string | null = null, inList = false;
  const flush = () => { if (item !== null) out.push(`<li>${inline(item)}</li>`); item = null; };
  const endList = () => { flush(); if (inList) out.push('</ul>'); inList = false; };
  let started = false;
  for (const line of md.split('\n')) {
    if (line.startsWith('## ')) { endList(); started = true; out.push(`<h4>${esc(line.slice(3))}</h4>`); continue; }
    if (!started) continue;
    if (line.startsWith('### ')) { endList(); out.push(`<h5>${esc(line.slice(4))}</h5>`); continue; }
    if (line.startsWith('- ')) { flush(); if (!inList) out.push('<ul>'); inList = true; item = line.slice(2); continue; }
    if (item !== null && /^\s+\S/.test(line)) { item += ` ${line.trim()}`; continue; }
    if (line.trim()) { endList(); out.push(`<p>${inline(line)}</p>`); }
  }
  endList();
  return out.join('');
}

/**
 * Every menu outside play: the title screen, the pause menu, and the sheets they open
 * (save / load slots, settings, controls, confirmations).
 */
export class Menu {
  /** What the sheet goes back to when closed. */
  private stack: (() => void)[] = [];
  private openedAt = 0;

  constructor(
    private game: Game,
    private onNewGame: () => void,
    private onReplayIntro: () => void,
    /** An old start-of-epoch checkpoint, offered as Continue when there is no full save. */
    private legacy: { label: string; go: () => void } | null,
  ) {
    this.use(game);
    addEventListener('keydown', (e) => this.onKey(e));
    // Leaving the page counts as a save point.
    addEventListener('pagehide', () => { if (!this.game.skipExitSave) this.game.autosave(false, true, true); });
    $('pause-resume').onclick = () => this.closePause();
    $('pause-save').onclick = () => this.slots('save');
    $('pause-load').onclick = () => this.slots('load');
    $('pause-settings').onclick = () => this.settingsSheet();
    $('pause-controls').onclick = () => this.controlsSheet();
    $('pause-about').onclick = () => this.aboutSheet();
    // CrazyGames allows no links off the site, so its build has no GitHub feedback buttons.
    if (__CRAZY__) $('pause-feedback').style.display = $('death-feedback').style.display = 'none';
    else $('pause-feedback').onclick = $('death-feedback').onclick = () => this.feedback();
    $('pause-quit').onclick = () => this.confirm('Quit to the title screen?',
      settings.autosave ? 'Your progress is autosaved as you leave.' : 'Autosave is off: anything since your last save is lost.',
      'Quit', () => { this.game.autosave(false, true); this.reload(); });
    this.renderTitle();
  }

  /** Work for this game from now on (a new land is a new Game on the same page). */
  use(g: Game): void {
    this.game = g;
    g.onPauseRequest = () => this.openPause();
  }

  /* ------------------------------------------------------------------ title */

  renderTitle(): void {
    const last = latestSlot();
    const legacy = this.legacy;
    const box = $('title-menu');
    box.innerHTML = '';
    const add = (label: string, fn: () => void, cls = '', sub = '') => {
      const b = document.createElement('button');
      b.className = `menu-btn ${cls}`;
      b.innerHTML = `${label}${sub ? `<small>${sub}</small>` : ''}`;
      b.onclick = fn;
      box.appendChild(b);
      return b;
    };
    if (last) {
      const d = describe(last.snap);
      add('Continue', () => this.load(last.snap), 'primary', `${d.title} · Day ${last.snap.day}`);
    } else if (legacy) {
      add('Continue', legacy.go, 'primary', legacy.label);
    }
    add(last || legacy ? 'New game' : 'Begin', () => this.onNewGame(), last || legacy ? '' : 'primary');
    add('Load game', () => this.slots('load'));
    add('Settings', () => this.settingsSheet());
    add('Controls', () => this.controlsSheet());
    add('About', () => this.aboutSheet());
    const intro = document.createElement('button');
    intro.className = 'menu-link';
    intro.textContent = 'Watch the intro';
    intro.onclick = () => this.onReplayIntro();
    const links = document.createElement('div');
    links.className = 'menu-links';
    links.appendChild(intro);
    box.appendChild(links);
    if (__ITCH__) {
      const a = document.createElement('a');
      a.className = 'menu-link';
      a.id = 'itch-feedback';
      a.href = ITCH_PAGE;
      a.target = '_blank';
      a.rel = 'noopener';
      a.textContent = 'Leave feedback';
      links.appendChild(a);
    }
  }

  /* ------------------------------------------------------------------ pause */

  openPause(): void {
    if (this.game.paused || !this.game.wantsPause()) return;
    this.game.pause();
    this.openedAt = performance.now();
    $('pause-where').textContent = `${$('clock').querySelector('.era')?.textContent ?? ''} · ${$('clock').querySelector('.day')?.textContent?.replace(/^[^\w]+/, '') ?? ''}`;
    const block = this.game.saveBlock();
    const save = $('pause-save') as HTMLButtonElement;
    save.disabled = !!block;
    save.title = block ?? '';
    $('pause-note').textContent = block ?? '';
    $('pause').classList.remove('hidden');
  }

  closePause(): void {
    if (this.stack.length) return;
    $('pause').classList.add('hidden');
    this.game.resumePlay();
  }

  private onKey(e: KeyboardEvent): void {
    const k = e.key;
    if (k === 'F5' || k === 'F9') {
      e.preventDefault();
      if (this.game.mode !== 'play' || this.game.paused) return;
      if (k === 'F5') {
        const err = this.game.saveTo('quick');
        this.game.ui.toast(err ? `Can't quicksave: ${err}` : '<small>Quicksaved</small>', err ? '' : 'save');
      } else {
        const q = readSlot('quick');
        if (!q) this.game.ui.toast('No quicksave yet. Press <kbd>F5</kbd> to make one.');
        else this.load(q);
      }
      return;
    }
    if (performance.now() - this.openedAt < 300) return;
    const paused = !$('pause').classList.contains('hidden');
    if (k === 'Escape' && this.stack.length) { this.back(); return; }
    if ((k === 'Escape' || (k.toLowerCase() === 'p' && !this.stack.length)) && paused) this.closePause();
  }

  /* ------------------------------------------------------------------ sheets */

  /** Open a sheet over whatever is showing. */
  private sheet(title: string, body: HTMLElement, footer?: HTMLElement): void {
    const s = $('sheet');
    const panel = s.querySelector('.sheet-body')!;
    $('sheet-title').textContent = title;
    panel.replaceChildren(body);
    const foot = s.querySelector('.sheet-foot')!;
    foot.replaceChildren(...(footer ? [footer] : []));
    const back = document.createElement('button');
    back.className = 'menu-btn small';
    back.textContent = 'Back';
    back.onclick = () => this.back();
    foot.appendChild(back);
    s.classList.remove('hidden');
    this.openedAt = performance.now();
  }

  private push(render: () => void): void {
    this.stack.push(render);
    render();
  }

  private back(): void {
    this.stack.pop();
    const prev = this.stack[this.stack.length - 1];
    if (prev) prev();
    else $('sheet').classList.add('hidden');
    if (this.game.mode === 'title') this.renderTitle();
  }

  slots(mode: 'save' | 'load'): void {
    const render = () => {
      const list = document.createElement('div');
      list.className = 'slots';
      for (const id of SLOTS) {
        const snap = readSlot(id);
        if (mode === 'save' && id === 'auto') continue;
        const row = document.createElement('div');
        row.className = `slot-row ${snap ? '' : 'empty'}`;
        const d = snap ? describe(snap) : null;
        row.innerHTML = `<div class="slot-info"><span class="slot-name">${SLOT_NAME[id]}</span>
          <b>${d ? d.title : 'Empty'}</b><small>${d ? d.detail : mode === 'save' ? 'Save your game here' : ''}</small></div>`;
        const acts = document.createElement('div');
        acts.className = 'slot-acts';
        const btn = (label: string, fn: () => void, cls = '') => {
          const b = document.createElement('button');
          b.className = `menu-btn small ${cls}`;
          b.textContent = label;
          b.onclick = fn;
          acts.appendChild(b);
          return b;
        };
        if (mode === 'save') {
          btn(snap ? 'Overwrite' : 'Save', () => {
            const write = () => {
              const err = this.game.saveTo(id);
              this.game.ui.toast(err ?? `<small>Saved to ${SLOT_NAME[id]}</small>`, err ? '' : 'save');
              render();
            };
            if (snap) this.confirm(`Overwrite ${SLOT_NAME[id]}?`, `${d!.title}, ${d!.detail}`, 'Overwrite', () => { this.back(); write(); });
            else write();
          }, 'primary');
        } else if (snap) {
          btn('Load', () => this.loadAsk(snap), 'primary');
        }
        if (snap) {
          btn('Export', () => download(snap));
          btn('Delete', () => this.confirm(`Delete ${SLOT_NAME[id]}?`, 'This cannot be undone.', 'Delete', () => {
            deleteSlot(id);
            this.back();
          }), 'danger');
        }
        row.appendChild(acts);
        list.appendChild(row);
      }
      let foot: HTMLElement | undefined;
      if (mode === 'load') {
        foot = document.createElement('button');
        foot.className = 'menu-btn small';
        foot.textContent = 'Import save file…';
        foot.onclick = () => this.importFile();
      }
      this.sheet(mode === 'save' ? 'Save game' : 'Load game', list, foot);
    };
    this.push(render);
  }

  private importFile(): void {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return;
      const snap = parseImport(await f.text());
      if (!snap) { this.game.ui.toast('That file is not an Epoch save.'); return; }
      this.loadAsk(snap);
    };
    input.click();
  }

  /** Loading in the middle of play loses whatever is unsaved: ask first. */
  private loadAsk(snap: Snapshot): void {
    if (this.game.mode !== 'play') { this.load(snap); return; }
    const d = describe(snap);
    this.confirm('Load this save?', `${d.title}, ${d.detail}.<br>Anything since your last save will be lost.`, 'Load', () => this.load(snap));
  }

  /** At the title the valley is still untouched, so build straight into it; mid-game, reload and build on a fresh one. */
  load(snap: Snapshot): void {
    // Only if the land behind the title is the one it happened in.
    if (this.game.mode === 'title' && (snap.base.place ?? 'valley') === here.id) {
      this.stack = [];
      $('sheet').classList.add('hidden');
      $('title').classList.add('hidden');
      this.game.ui.fade(true);
      setTimeout(() => void laterModels().then(() => {
        this.game.loadSnapshot(snap);
        setTimeout(() => this.game.ui.fade(false), 300);
        this.game.ui.toast(`<b>${describe(snap).title}</b><br><small>Day ${snap.day}. Loaded.</small>`);
      }, () => { // the models it needs would not come: a page load fetches everything first
        try { sessionStorage.setItem(PENDING_LOAD, JSON.stringify(snap)); } catch { /* ignore */ }
        this.reload();
      }), 500);
      return;
    }
    try { sessionStorage.setItem(PENDING_LOAD, JSON.stringify(snap)); } catch { /* ignore */ }
    this.reload();
  }

  /** Texts are read as the game loads, so it loads again: at the title, or back in the same moment of play. */
  private changeLanguage(to: Settings['language']): void {
    if (to === lang) return;
    const g = this.game, block = g.mode === 'play' ? g.saveBlock() : null;
    if (block) { g.ui.toast(block); return; }
    setSettings({ language: to });
    // A link with ?lang= in it would win over the choice.
    const q = new URL(location.href); q.searchParams.delete('lang'); history.replaceState(null, '', q);
    if (g.mode === 'play') this.load(g.snapshot()); else this.reload();
  }

  private reload(): void {
    this.game.skipExitSave = true;
    this.game.ui.fade(true);
    setTimeout(() => location.reload(), 450);
  }

  confirm(title: string, text: string, ok: string, fn: () => void): void {
    this.push(() => {
      const body = document.createElement('p');
      body.className = 'sheet-text';
      body.innerHTML = text;
      const b = document.createElement('button');
      b.className = 'menu-btn small primary';
      b.textContent = ok;
      b.onclick = fn;
      this.sheet(title, body, b);
    });
  }

  controlsSheet(): void {
    this.push(() => {
      const t = document.createElement('div');
      t.className = 'keys';
      t.innerHTML = CONTROLS.map(([k, v]) => `<div><span>${k.split(' / ').map((x) => `<kbd>${x}</kbd>`).join(' ')}</span><em>${v}</em></div>`).join('');
      this.sheet('Controls', t);
    });
  }

  /** A new issue on GitHub with where you are in the game filled in. Nothing is sent until the player posts it there. */
  private feedback(): void {
    const g = this.game, where = `Epoch ${g.epoch}, day ${g.day}${g.dead ? ', just died' : ''}`;
    const q = new URLSearchParams({
      title: `Feedback: ${where}`,
      body: `**What happened, or what confused you?**\n\n\n**What did you expect?**\n\n\n---\n${where}, ${Math.round(g.playTime / 60)} min played, difficulty ${settings.difficulty}`,
    });
    if (!__CRAZY__) window.open(`${ISSUES}?${q}`, '_blank', 'noopener');
  }

  /** What Epoch is, and every change to it, newest first (CHANGELOG.md). */
  aboutSheet(): void {
    this.push(() => {
      const a = document.createElement('div');
      a.className = 'about';
      a.innerHTML = `<p class="sheet-text">In 2879 humanity is losing a war against the machines. One traveler is sent back to the dawn
        of humanity, once and for good, to get people ready in time. You do not age while the link in your arm holds.</p>
        <h3>What's new</h3><div class="changelog">${changelogHtml(CHANGELOG)}</div>`;
      this.sheet('About', a);
    });
  }

  settingsSheet(): void {
    this.push(() => {
      const f = document.createElement('div');
      f.className = 'settings';
      const row = (label: string, control: HTMLElement, hint = '') => {
        const r = document.createElement('div');
        r.className = 'set-row';
        r.innerHTML = `<span>${label}${hint ? `<small>${hint}</small>` : ''}</span>`;
        r.appendChild(control);
        f.appendChild(r);
      };
      const head = (t: string) => { const h = document.createElement('h4'); h.textContent = t; f.appendChild(h); };
      const slider = (key: keyof Settings, min: number, max: number, step: number, fmt: (v: number) => string) => {
        const wrap = document.createElement('div');
        wrap.className = 'slider';
        const i = document.createElement('input');
        i.type = 'range'; i.min = `${min}`; i.max = `${max}`; i.step = `${step}`; i.value = `${settings[key]}`;
        const out = document.createElement('output');
        out.textContent = fmt(Number(i.value));
        i.oninput = () => { out.textContent = fmt(Number(i.value)); setSettings({ [key]: Number(i.value) } as Partial<Settings>); };
        wrap.append(i, out);
        return wrap;
      };
      const choice = <K extends keyof Settings>(key: K, opts: [Settings[K], string][]) => {
        const seg = document.createElement('div');
        seg.className = 'seg';
        for (const [v, l] of opts) {
          const b = document.createElement('button');
          b.type = 'button';
          b.textContent = l;
          b.classList.toggle('on', settings[key] === v);
          b.onclick = (e) => {
            e.preventDefault();
            // A quality chosen by hand is kept as it is: automatic quality turns itself off (and its row shows it).
            const byHand = key === 'resolution' || key === 'shadows' || key === 'effects';
            if (key === 'autoQuality' || (byHand && settings.autoQuality)) quality.reset();
            setSettings({ [key]: v, ...(byHand ? { autoQuality: false } : {}) } as Partial<Settings>);
            seg.querySelectorAll('button').forEach((x) => x.classList.remove('on'));
            b.classList.add('on');
            if (byHand) autoSeg?.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x.dataset.v === 'off'));
          };
          b.dataset.v = v === true ? 'on' : v === false ? 'off' : String(v);
          seg.appendChild(b);
        }
        return seg;
      };
      const toggle = (key: 'invertY' | 'showLabels' | 'showCompass' | 'showControls' | 'tutorial' | 'shake' | 'autoQuality') => choice(key, [[true, 'On'], [false, 'Off']]);
      let autoSeg: HTMLElement | null = null;

      const tongue = document.createElement('div');
      tongue.className = 'seg';
      for (const [k, name] of LANGS) {
        const b = document.createElement('button');
        b.type = 'button'; b.textContent = name; b.lang = k;
        b.classList.toggle('on', lang === k);
        b.onclick = () => this.changeLanguage(k);
        tongue.appendChild(b);
      }
      row('Language / Idioma', tongue, 'The page starts again, and you carry on where you were');

      head('Controls');
      row('Mouse sensitivity', slider('sensitivity', 0.3, 3, 0.05, (v) => `${v.toFixed(2)}×`));
      row('Invert vertical look', toggle('invertY'));
      row('Tutorial', toggle('tutorial'), 'Hints for each control when you first need it. Off and on again starts it over');
      head('Display');
      row('Field of view', slider('fov', 45, 85, 1, (v) => `${v}°`));
      row('Camera shake', toggle('shake'), 'The jolt when a blow lands');
      row('Automatic quality', autoSeg = toggle('autoQuality'), 'Lowers the settings below when frames come slowly');
      row('Resolution', choice('resolution', [[1, 'Low'], [1.5, 'Medium'], [2, 'High']]), 'Lower runs faster on big screens');
      row('Shadows', choice('shadows', [['off', 'Off'], ['low', 'Low'], ['high', 'High']]));
      row('Effects', choice('effects', [['low', 'Low'], ['high', 'High']]), 'Soft shading, glow and reflections');
      row('Name labels', toggle('showLabels'));
      row('Compass', toggle('showCompass'));
      row('Screen', choice('hud', [['quiet', 'Quiet'], ['full', 'Full']]), 'Quiet shows bars and goals when they change; hold Tab for all of them');
      row('Controls bar', toggle('showControls'), 'The key hints along the bottom');
      head('Sound');
      const pct = (v: number) => (v === 0 ? 'Off' : `${Math.round(v * 100)}%`);
      row('Volume', slider('volume', 0, 1, 0.05, pct));
      row('Sounds', slider('sounds', 0, 1, 0.05, pct));
      row('Music', slider('music', 0, 1, 0.05, pct));
      head('Game');
      row('Difficulty', choice('difficulty', [['story', 'Story'], ['survivor', 'Survivor'], ['brutal', 'Brutal']]), 'How hard they hit, how many come at once, how fast you heal');
      row('Autosave', choice('autosave', [[0, 'Off'], [2, '2 min'], [5, '5 min'], [10, '10 min']]), 'Also saves at each new epoch and when you leave');

      const foot = document.createElement('div');
      foot.className = 'row-inline';
      const reset = document.createElement('button');
      reset.className = 'menu-btn small';
      reset.textContent = 'Reset to defaults';
      reset.onclick = () => { resetSettings(); this.stack.pop(); this.settingsSheet(); };
      const wipe = document.createElement('button');
      wipe.className = 'menu-btn small danger';
      wipe.textContent = 'Delete all saves';
      wipe.onclick = () => this.confirm('Delete every save?', 'All save slots, the autosave and the epoch checkpoint will be erased. This cannot be undone.', 'Delete everything', () => {
        for (const id of SLOTS) deleteSlot(id as SlotId);
        localStorage.removeItem('epoch.save');
        this.back();
        this.game.ui.toast('All saves deleted.');
      });
      foot.append(reset, wipe);
      this.sheet('Settings', f, foot);
    });
  }
}
