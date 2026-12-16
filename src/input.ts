export class Input {
  down = new Set<string>();
  private pressed = new Set<string>();

  private bye = new AbortController();

  constructor() {
    const o = { signal: this.bye.signal };
    addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (!this.down.has(k)) this.pressed.add(k);
      this.down.add(k);
      if (k === 'tab' || k === ' ' || k.startsWith('arrow')) e.preventDefault();
    }, o);
    addEventListener('keyup', (e) => this.down.delete(e.key.toLowerCase()), o);
    addEventListener('blur', () => this.down.clear(), o);
  }

  /** Stop listening: the game this belonged to has gone (a new land was built). */
  stop(): void { this.bye.abort(); }

  wasPressed(k: string): boolean {
    return this.pressed.has(k);
  }

  endFrame(): void {
    this.pressed.clear();
  }
}
