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

  toast(msg: string, kind = ''): void {
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.innerHTML = msg;
    const box = $('toasts');
    while (box.children.length >= 4) box.firstElementChild!.remove();
    box.appendChild(el);
    setTimeout(() => el.classList.add('out'), kind === 'big' ? 5500 : 4200);
    setTimeout(() => el.remove(), kind === 'big' ? 6200 : 4900);
  }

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
    this.set('clock', `<div class="era">${era}</div><div class="year">${year}</div><div class="day">${night ? '☾' : '☀'} Day ${day}</div>`);
  }

  setObjectives(heading: string, list: { text: string; state: 'done' | 'cur' | 'opt' }[]): void {
    const icon = { done: '✓', cur: '◆', opt: '◇' };
    const items = list.map((o) => `<li class="${o.state}">${icon[o.state]} ${o.text}</li>`).join('');
    this.set('objectives', `<h3>${heading}</h3><ul>${items}</ul>`);
  }

  setStats(bars: StatBar[]): void {
    this.set(
      'stats',
      bars
        .map(
          (b) => `<div class="stat" title="${b.hint}"><div class="stat-row"><span>${b.label}</span><b>${b.display ?? Math.round(b.value)}</b></div>
          <div class="bar"><i style="width:${Math.max(0, Math.min(100, b.value))}%;background:${b.color}"></i></div></div>`,
        )
        .join(''),
    );
  }

  setInventory(items: [string, string, number][]): void {
    this.set(
      'inventory',
      items
        .filter(([, , n]) => n > 0)
        .map(([icon, name, n]) => `<div class="slot" title="${name}"><span>${icon}</span><b>${n}</b><small>${name}</small></div>`)
        .join('') || '<div class="slot empty">Empty hands</div>',
    );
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
}
