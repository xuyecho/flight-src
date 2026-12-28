// effects.js — particles: exhaust smoke, ring bursts, landing dust, crash fire.
// No images: everything is drawn circles and streaks on the canvas.
import { mulberry32 } from './random.js';

export class Particles {
  constructor() {
    this.list = [];
    this.rng = mulberry32(1234);
  }

  spawn(x, y, opts) {
    const n = opts.count || 10;
    for (let i = 0; i < n; i++) {
      const a = this.rng() * Math.PI * 2;
      const sp = (opts.speed || 40) * (0.4 + this.rng() * 0.8);
      this.list.push({
        x, y,
        vx: Math.cos(a) * sp + (opts.vx || 0),
        vy: Math.sin(a) * sp + (opts.vy || 0),
        life: opts.life || 0.7,
        maxLife: opts.life || 0.7,
        size: (opts.size || 5) * (0.6 + this.rng() * 0.8),
        color: opts.color || '#ffffff',
        grow: opts.grow || 0,
        gravity: opts.gravity || 0,
      });
    }
    if (this.list.length > 600) this.list.splice(0, this.list.length - 600);
  }

  burst(x, y, color) {
    this.spawn(x, y, { count: 26, speed: 130, life: 0.8, size: 6, color });
  }

  smoke(x, y, vx, vy) {
    this.spawn(x, y, { count: 1, speed: 12, life: 1.1, size: 7, color: 'rgba(220,220,220,0.5)', vx, vy, grow: 14 });
  }

  fire(x, y) {
    this.spawn(x, y, { count: 30, speed: 160, life: 0.9, size: 8, color: '#ff7a2a', gravity: -40 });
    this.spawn(x, y, { count: 16, speed: 90, life: 1.4, size: 10, color: '#555555', gravity: -60 });
  }

  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      p.life -= dt;
      if (p.life <= 0) { this.list.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.gravity * dt;
      p.size += p.grow * dt;
    }
  }

  draw(ctx) {
    for (const p of this.list) {
      const a = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = a * 0.85;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(0.5, p.size), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}
