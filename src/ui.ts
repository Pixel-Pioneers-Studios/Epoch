const $ = (id: string) => document.getElementById(id)!;

export interface DialogueOption {
  label: string;
  disabled?: string;
  fn: () => void;
}

export interface StatBar {
  label: string;
  value: number; // 0..100
  color: string;
  hint: string;
  /** What it is kept under when its label changes. */
  id?: string;
  /** It matters right now: keep it on screen. */
  pin?: boolean;
  /** Shown instead of the rounded value. */
  display?: string;
}

/** Thin DOM layer. Every setter caches its last value so per-frame calls are cheap. */
export class UI {
  private cache = new Map<string, string>();
  private dialogueOpts: DialogueOption[] = [];

  private set(id: string, html: string): void {
    if (this.cache.get(id) === html) return;
    this.cache.set(id, html);
    $(id).innerHTML = html;
  }

  show(id: string): void { $(id).classList.remove('hidden'); }
  hide(id: string): void { $(id).classList.add('hidden'); }

  /* ---------- messages: the big ones one at a time along the top, the rest in a feed down the left, clear of the action */

  private bigs: string[] = [];
  private bigNow: { el: HTMLElement; msg: string; at: number } | null = null;
  private held: [string, string][] = [];
  /** How many urgent messages have come in during this conversation. */
  private urgent = 0;
  private inTalk = false;
  /** Another land has the screen now: whatever was still waiting to be said here stays unsaid. */
  private gone = false;

  /** `big` waits its turn at the top; `now` goes straight there (danger); anything else joins the feed. */
  toast(msg: string, kind = ''): void {
    if (this.gone) return;
    if (this.inTalk && kind !== 'now') { this.held.push([msg, kind]); return; }
    if (kind === 'big' || kind === 'now') {
      if (kind === 'now' && this.inTalk) {
        this.bigs.splice(this.urgent++, 0, msg); // nobody has seen the earlier ones yet: they keep their order
      } else if (kind === 'now') {
        const was = this.bigNow;
        if (was) {
          was.el.remove();
          this.bigNow = null;
          if (performance.now() - was.at < 2000) this.bigs.unshift(was.msg); // hardly read: it comes back after
        }
        this.bigs.unshift(msg);
      } else {
        this.bigs.push(msg);
        if (this.bigs.length > 3) this.bigs.shift();
      }
      this.nextBig();
      return;
    }
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.innerHTML = msg;
    const box = $('feed');
    while (box.children.length >= 3) box.firstElementChild!.remove();
    box.appendChild(el);
    const stay = kind ? 3500 : 6500;
    setTimeout(() => el.classList.add('out'), stay);
    setTimeout(() => el.remove(), stay + 700);
  }

  private nextBig(): void {
    if (this.gone || this.bigNow || this.inTalk || !this.bigs.length) return;
    const msg = this.bigs.shift()!, el = document.createElement('div');
    el.className = 'toast big';
    el.innerHTML = msg;
    $('toasts').appendChild(el);
    const me = (this.bigNow = { el, msg, at: performance.now() });
    setTimeout(() => el.classList.add('out'), 5500);
    setTimeout(() => {
      el.remove();
      if (this.bigNow === me) { this.bigNow = null; this.nextBig(); }
    }, 6200);
  }

  /** In a conversation everything but the two of you goes away, and messages wait until it is over. */
  talk(on: boolean): void {
    if (on === this.inTalk) return;
    this.inTalk = on;
    document.body.classList.toggle('talk', on);
    this.urgent = 0;
    if (on) return;
    const held = this.held;
    this.held = [];
    for (const [m, k] of held) this.toast(m, k);
    this.nextBig();
  }

  /* ---------- what is on screen: only what has just changed or matters now, or everything while `peek` is on */

  private peek = false;
  private fight = false;
  private until = new Map<string, number>();

  /** Once a frame. `peek`: Tab is held (or the setting asks for everything). `fight`: only what a fight needs. */
  focus(peek: boolean, fight: boolean): void {
    this.peek = peek;
    if (fight !== this.fight) { this.fight = fight; document.body.classList.toggle('fight', fight); }
    document.body.classList.toggle('peek', peek);
    for (const id of ['clock', 'objectives', 'inventory', 'help']) $(id).classList.toggle('quiet', !peek && !this.lit(id));
  }

  /** Put something on screen for `sec` seconds. */
  light(id: string, sec: number): void {
    this.until.set(id, Math.max(this.until.get(id) ?? 0, performance.now() + sec * 1000));
  }

  private lit(id: string): boolean { return performance.now() < (this.until.get(id) ?? 0); }

  setPrompt(label: string | null, key = 'E', disabled?: string, alt?: { label: string; disabled?: string }): void {
    if (!label) return this.set('prompt', '');
    const row = (k: string, l: string, off?: string, cls = '') =>
      `<div class="prompt ${off ? 'off' : ''} ${cls}"><kbd>${k}</kbd><span>${l}</span>${off ? `<em>${off}</em>` : ''}</div>`;
    this.set('prompt', row(key, label, disabled) + (alt ? row('F', alt.label, alt.disabled, 'tech') : ''));
  }

  setHold(p: number | null): void {
    const el = $('holdbar');
    if (p === null) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    ($('holdfill') as HTMLElement).style.width = `${Math.min(100, p * 100)}%`;
  }

  setClock(era: string, year: string, day: number, night: boolean): void {
    const was = this.cache.get('clock');
    this.set('clock', `<div class="era">${era}</div><div class="year">${year}</div><div class="day">${night ? '☾' : '☀'} Day ${day}</div>`);
    if (was !== this.cache.get('clock')) this.light('clock', 8);
    // A new age: everything is shown for a while, so you know what there is.
    if (this.era !== era) {
      this.era = era;
      // Not at the very start of the story: you have just landed, and nothing on those bars means anything yet.
      const flood = !document.body.classList.contains('calm');
      if (flood) this.stats.forEach((s) => (s.until = performance.now() + 14000));
      this.newAge = flood ? performance.now() + 14000 : 0;
      this.light('objectives', 20);
      this.light('help', 60);
    }
  }
  private era = '';
  private newAge = 0;

  setObjectives(heading: string, list: { text: string; state: 'done' | 'cur' | 'opt' }[]): void {
    const icon = { done: '✓', cur: '◆', opt: '◇' };
    const items = list.map((o) => `<li class="${o.state}">${icon[o.state]} ${o.text}</li>`).join('');
    const rest = list.filter((o) => o.state === 'opt').length;
    const html = `<h3>${heading}</h3><ul>${items}</ul>${rest ? `<div class="more"><kbd>Tab</kbd> ${rest} more to do</div>` : ''}`;
    if (this.cache.get('objectives') !== html) this.light('objectives', 9);
    this.set('objectives', html);
  }

  private stats = new Map<string, { el: HTMLElement; value: number; until: number; jump: number; html: string }>();

  /** A bar is there while it matters (`pin`), for a few seconds after it jumps, and with everything else on Tab. */
  setStats(bars: StatBar[]): void {
    const box = $('stats'), now = performance.now();
    const keys = new Set(bars.map((b) => b.id ?? b.label));
    for (const [k, s] of this.stats) if (!keys.has(k)) { s.el.remove(); this.stats.delete(k); }
    let any = false, at = 0;
    for (const b of bars) {
      const k = b.id ?? b.label;
      let s = this.stats.get(k);
      if (!s) {
        const el = document.createElement('div');
        el.className = 'stat';
        el.innerHTML = '<div class="stat-row"><span></span><b></b></div><div class="bar"><i></i></div>';
        s = { el, value: b.value, until: this.newAge, jump: 0, html: '' };
        this.stats.set(k, s);
      }
      if (box.children[at] !== s.el) box.insertBefore(s.el, box.children[at] ?? null);
      at++;
      // A jump, not a slow drain.
      if (Math.abs(b.value - s.value) >= 0.9) { s.until = Math.max(s.until, now + 5000); s.jump = now; }
      s.value = b.value;
      const w = Math.round(Math.max(0, Math.min(100, b.value)) * 2) / 2, html = `${b.label}|${b.display ?? Math.round(b.value)}|${w}|${b.color}`;
      if (html !== s.html) {
        s.html = html;
        s.el.title = b.hint;
        s.el.querySelector('span')!.textContent = b.label;
        s.el.querySelector('b')!.textContent = b.display ?? String(Math.round(b.value));
        const i = s.el.querySelector('i')!;
        i.style.width = `${w}%`;
        i.style.background = b.color;
      }
      const on = this.inTalk ? now < s.jump + 4000 : this.peek || now < s.until || !!b.pin;
      s.el.classList.toggle('on', on);
      any ||= on;
    }
    box.classList.toggle('any', any);
  }

  setInventory(items: [string, string, number][]): void {
    const html = items
      .filter(([, , n]) => n > 0)
      .map(([icon, name, n]) => `<div class="slot" title="${name}"><span>${icon}</span><b>${n}</b><small>${name}</small></div>`)
      .join('');
    if ((this.cache.get('inventory') ?? '') !== html) this.light('inventory', 6);
    this.set('inventory', html);
  }

  openDialogue(title: string, text: string, opts: DialogueOption[]): void {
    this.dialogueOpts = opts;
    $('dlg-title').textContent = title;
    $('dlg-text').innerHTML = text;
    const box = $('dlg-opts');
    box.innerHTML = '';
    opts.forEach((o, i) => {
      const b = document.createElement('button');
      b.innerHTML = `<kbd>${i + 1}</kbd> ${o.label}${o.disabled ? `<em>${o.disabled}</em>` : ''}`;
      b.disabled = !!o.disabled;
      b.onclick = () => o.fn();
      box.appendChild(b);
    });
    this.show('dialogue');
  }

  chooseDialogue(i: number): void {
    const o = this.dialogueOpts[i];
    if (o && !o.disabled) o.fn();
  }

  closeDialogue(): void {
    this.dialogueOpts = [];
    this.hide('dialogue');
  }

  /* ---------- coaching minigame */

  openCoach(title: string): void {
    $('coach-title').textContent = title;
    this.cache.delete('coach-cue');
    this.show('coach');
  }

  setCoach(cue: string, hint: string, steps: ('done' | 'cur' | 'todo')[]): void {
    this.set('coach-cue', cue);
    this.set('coach-hint', hint);
    this.set('coach-steps', steps.map((s) => `<i class="${s}"></i>`).join(''));
  }

  /** zone centre/width and marker position are 0..1 along the track. */
  setCoachTrack(center: number, width: number, marker: number, result: 'hit' | 'miss' | null): void {
    const z = $('coach-zone') as HTMLElement, m = $('coach-mark') as HTMLElement;
    z.style.left = `${(center - width / 2) * 100}%`;
    z.style.width = `${width * 100}%`;
    m.style.left = `${marker * 100}%`;
    $('coach-track').className = result ?? '';
  }

  closeCoach(): void { this.hide('coach'); }

  /* ---------- time skip */

  setSkip(year: string, line: string): void {
    this.set('ts-year', year);
    if (this.cache.get('ts-line') !== line) {
      const el = $('ts-line');
      el.classList.remove('in');
      void el.offsetWidth; // restart the fade
      el.classList.add('in');
    }
    this.set('ts-line', line);
  }

  /** Black loading screen. Fades in and out via CSS. */
  fade(on: boolean): void { $('fade').classList.toggle('on', on); }

  /** Clear the screen of everything a game before this one left on it (a new land is a new game on the same page). */
  wipe(): void {
    this.gone = true;
    this.bigs = [];
    this.held = [];
    for (const id of ['toasts', 'feed', 'stats', 'objectives']) $(id).innerHTML = '';
    for (const id of ['dialogue', 'coach', 'holdbar', 'summary', 'skip', 'death']) document.getElementById(id)?.classList.add('hidden');
    // A fight or a conversation in the last land would otherwise keep half the screen hidden in this one.
    document.body.classList.remove('fight', 'talk', 'peek', 'siege');
  }
}
