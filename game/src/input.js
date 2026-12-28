// input.js — keyboard + mouse (+ touch) state, shared by the game loop.
// Arrow keys / WASD fly the plane; F flaps, G gear, P pause, M mute, R restart.
export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.mouse = { x: 0, y: 0, active: false, lastMove: 0 };
    this.wheelThrottle = null; // set by wheel, consumed by the loop
    this.pressed = new Set(); // edge-triggered keys, cleared each frame
    this.canvas = canvas;

    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.key.toLowerCase());
      this.keys.add(e.key.toLowerCase());
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());

    canvas.addEventListener('mousemove', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = e.clientX - r.left;
      this.mouse.y = e.clientY - r.top;
      this.mouse.active = true;
      this.mouse.lastMove = performance.now();
    });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.wheelThrottle = (this.wheelThrottle ?? 0) + (e.deltaY < 0 ? 0.12 : -0.12);
    }, { passive: false });
    canvas.addEventListener('mousedown', (e) => {
      if (e.button === 0) this.pressed.add('mouse0');
    });
    canvas.addEventListener('touchstart', (e) => {
      const t = e.touches[0];
      const r = canvas.getBoundingClientRect();
      this.mouse.x = t.clientX - r.left;
      this.mouse.y = t.clientY - r.top;
      this.mouse.active = true;
      this.mouse.lastMove = performance.now();
    }, { passive: true });
  }

  get throttleUp() { return this.keys.has('w') || this.keys.has('arrowup'); }
  get throttleDown() { return this.keys.has('s') || this.keys.has('arrowdown'); }
  get left() { return this.keys.has('a') || this.keys.has('arrowleft'); }
  get right() { return this.keys.has('d') || this.keys.has('arrowright'); }

  wasPressed(key) { return this.pressed.has(key); }
  endFrame() { this.pressed.clear(); this.wheelThrottle = null; }
}
