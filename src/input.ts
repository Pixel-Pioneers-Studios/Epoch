export class Input {
  down = new Set<string>();
  private pressed = new Set<string>();

  constructor() {
    addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (!this.down.has(k)) this.pressed.add(k);
      this.down.add(k);
      if (k === 'tab' || k === ' ' || k.startsWith('arrow')) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.down.delete(e.key.toLowerCase()));
    addEventListener('blur', () => this.down.clear());
  }

  wasPressed(k: string): boolean {
    return this.pressed.has(k);
  }

  endFrame(): void {
    this.pressed.clear();
  }
}
