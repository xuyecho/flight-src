// terrain.js — the archipelago: islands, sea, towns, mountains and runways.
// Everything here is generated from a fixed seed, so the same mission always
// builds the same world. No file is read, no network is touched.
import { mulberry32 } from './random.js';

export const WORLD_W = 6400;
export const WORLD_H = 4200;

// One island: an ellipse with a peak height (feet) and a palette.
function makeIslands() {
  return [
    { name: 'Pulau Bintang', cx: 1150, cy: 2500, rx: 950, ry: 750, peak: 420, sand: '#e8d9a0', grass: '#5da24a', forest: '#2f7a33' },
    { name: 'Pulau Karang', cx: 3550, cy: 1450, rx: 1050, ry: 800, peak: 1500, sand: '#e8d9a0', grass: '#63a34b', forest: '#2f7a33' },
    { name: 'Pulau Senja', cx: 4900, cy: 3150, rx: 1000, ry: 700, peak: 1900, sand: '#e8d9a0', grass: '#5da24a', forest: '#2f7a33' },
    { name: 'Pulau Kecil', cx: 2300, cy: 800, rx: 380, ry: 260, peak: 180, sand: '#e8d9a0', grass: '#6fb054', forest: '#3a8a3e' },
    { name: 'Karang Api', cx: 5600, cy: 900, rx: 300, ry: 220, peak: 260, sand: '#d9c48a', grass: '#7a8a4a', forest: '#4a6a2e' },
  ];
}

const MOUNTAINS = [
  { x: 3500, y: 1300, r: 320, h: 1500 },
  { x: 3750, y: 1600, r: 260, h: 1200 },
  { x: 4850, y: 3000, r: 340, h: 1900 },
  { x: 5100, y: 3300, r: 240, h: 1400 },
];

export const RUNWAYS = [
  { name: 'BINTANG', x: 1150, y: 2500, angle: 0, len: 560, wid: 64 },
  { name: 'KARANG', x: 3550, y: 1450, angle: 0.35, len: 620, wid: 64 },
  { name: 'SENJA', x: 4900, y: 3150, angle: -0.3, len: 600, wid: 64 },
];

const TOWNS = [
  { x: 1150, y: 2150, r: 150, name: 'Kota Bintang' },
  { x: 3550, y: 1100, r: 170, name: 'Kota Karang' },
  { x: 4900, y: 2800, r: 160, name: 'Kota Senja' },
];

export class Terrain {
  constructor(seed) {
    this.islands = makeIslands();
    this.rng = mulberry32(seed);
    // Deterministic tree scatter per island, for the forest look.
    this.trees = [];
    for (const isl of this.islands) {
      const n = 90;
      for (let i = 0; i < n; i++) {
        const a = this.rng() * Math.PI * 2;
        const d = Math.sqrt(this.rng()) * 0.92;
        const x = isl.cx + Math.cos(a) * isl.rx * d;
        const y = isl.cy + Math.sin(a) * isl.ry * d;
        if (this.groundHeight(x, y) > 60 && this.groundHeight(x, y) < isl.peak * 0.55) {
          this.trees.push({ x, y, r: 4 + this.rng() * 7 });
        }
      }
    }
    // Deterministic drifting clouds.
    this.clouds = [];
    for (let i = 0; i < 26; i++) {
      this.clouds.push({
        x: this.rng() * WORLD_W, y: this.rng() * WORLD_H,
        rx: 120 + this.rng() * 220, ry: 50 + this.rng() * 90,
        speed: 6 + this.rng() * 10, alpha: 0.10 + this.rng() * 0.12,
      });
    }
  }

  // Smooth island falloff: 1 at centre, 0 outside the ellipse.
  islandFactor(isl, x, y) {
    const dx = (x - isl.cx) / isl.rx;
    const dy = (y - isl.cy) / isl.ry;
    const d2 = dx * dx + dy * dy;
    if (d2 >= 1) return 0;
    const t = 1 - d2;
    return t * t * (3 - 2 * t);
  }

  groundHeight(x, y) {
    let h = 0;
    for (const isl of this.islands) {
      const f = this.islandFactor(isl, x, y);
      if (f > 0) h = Math.max(h, 60 + f * isl.peak);
    }
    for (const m of MOUNTAINS) {
      const dx = (x - m.x) / m.r;
      const dy = (y - m.y) / m.r;
      const d2 = dx * dx + dy * dy;
      if (d2 < 1) {
        const t = 1 - d2;
        h = Math.max(h, m.h * t * t);
      }
    }
    return h;
  }

  isWater(x, y) {
    return this.groundHeight(x, y) <= 0;
  }

  runwayAt(x, y) {
    for (const rw of RUNWAYS) {
      const dx = x - rw.x;
      const dy = y - rw.y;
      const c = Math.cos(-rw.angle);
      const s = Math.sin(-rw.angle);
      const lx = dx * c - dy * s;
      const ly = dx * s + dy * c;
      if (Math.abs(lx) <= rw.len / 2 && Math.abs(ly) <= rw.wid / 2) return rw;
    }
    return null;
  }

  draw(ctx, cam, time, night) {
    const { x: vx, y: vy, w: vw, h: vh } = cam.view;
    // Sea.
    const sea = ctx.createLinearGradient(0, vy, 0, vy + vh);
    if (night) { sea.addColorStop(0, '#0a1a33'); sea.addColorStop(1, '#061224'); }
    else { sea.addColorStop(0, '#2f7fb8'); sea.addColorStop(1, '#1d5f92'); }
    ctx.fillStyle = sea;
    ctx.fillRect(vx, vy, vw, vh);
    // Gentle swell lines.
    ctx.strokeStyle = night ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.07)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 14; i++) {
      const wy = vy + ((i * 173 + time * 12) % (vh + 80)) - 40;
      const wx = vx + (i * 397) % vw;
      ctx.moveTo(wx, wy);
      ctx.quadraticCurveTo(wx + 60, wy - 8, wx + 130, wy);
    }
    ctx.stroke();

    for (const isl of this.islands) {
      if (isl.cx + isl.rx < vx || isl.cx - isl.rx > vx + vw || isl.cy + isl.ry < vy || isl.cy - isl.ry > vy + vh) continue;
      // Sand rim.
      ctx.fillStyle = night ? '#8a7a52' : isl.sand;
      ctx.beginPath();
      ctx.ellipse(isl.cx, isl.cy, isl.rx, isl.ry, 0, 0, Math.PI * 2);
      ctx.fill();
      // Grass interior.
      ctx.fillStyle = night ? '#2c4a26' : isl.grass;
      ctx.beginPath();
      ctx.ellipse(isl.cx, isl.cy, isl.rx * 0.9, isl.ry * 0.88, 0, 0, Math.PI * 2);
      ctx.fill();
      // Forest patches.
      ctx.fillStyle = night ? '#1d3a1e' : isl.forest;
      for (const t of this.trees) {
        if (Math.abs(t.x - isl.cx) > isl.rx || Math.abs(t.y - isl.cy) > isl.ry) continue;
        ctx.beginPath();
        ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
        ctx.fill();
      }
      // Island name, below the centre so it never collides with the town label.
      ctx.fillStyle = night ? 'rgba(255,255,255,0.55)' : 'rgba(20,40,20,0.75)';
      ctx.font = 'bold 26px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(isl.name, isl.cx, isl.cy + isl.ry * 0.62);
    }

    // Mountains: shaded cones.
    for (const m of MOUNTAINS) {
      if (m.x + m.r < vx || m.x - m.r > vx + vw || m.y + m.r < vy || m.y - m.r > vy + vh) continue;
      const g = ctx.createRadialGradient(m.x, m.y, 10, m.x, m.y, m.r);
      if (night) { g.addColorStop(0, '#5a5a6a'); g.addColorStop(1, '#2c2c3a'); }
      else { g.addColorStop(0, '#8a7a66'); g.addColorStop(1, '#5a4a3a'); }
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = night ? '#c9c9d4' : '#f4f4f4';
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = night ? 'rgba(255,255,255,0.5)' : 'rgba(0,0,0,0.55)';
      ctx.font = 'bold 18px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(Math.round(m.h) + ' ft', m.x, m.y + m.r * 0.55);
    }

    // Towns: roof clusters + a road to the runway.
    for (const t of TOWNS) {
      if (t.x + t.r < vx || t.x - t.r > vx + vw || t.y + t.r < vy || t.y - t.r > vy + vh) continue;
      ctx.fillStyle = night ? '#3a3a4a' : '#c9b18a';
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.r * 0.55, 0, Math.PI * 2);
      ctx.fill();
      const rng = mulberry32(Math.round(t.x) * 7 + Math.round(t.y));
      ctx.fillStyle = night ? '#ffd27a' : '#b0503c';
      for (let i = 0; i < 26; i++) {
        const a = rng() * Math.PI * 2;
        const d = Math.sqrt(rng()) * t.r * 0.5;
        ctx.fillRect(t.x + Math.cos(a) * d - 5, t.y + Math.sin(a) * d - 4, 10, 8);
      }
      ctx.fillStyle = night ? 'rgba(255,210,122,0.9)' : 'rgba(20,40,20,0.8)';
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(t.name, t.x, t.y + t.r * 0.78);
    }

    // Runways.
    for (const rw of RUNWAYS) {
      ctx.save();
      ctx.translate(rw.x, rw.y);
      ctx.rotate(rw.angle);
      ctx.fillStyle = night ? '#22242c' : '#3a3d44';
      ctx.fillRect(-rw.len / 2, -rw.wid / 2, rw.len, rw.wid);
      ctx.strokeStyle = night ? '#ffd27a' : '#f2f2f2';
      ctx.lineWidth = 3;
      ctx.setLineDash([26, 22]);
      ctx.beginPath();
      ctx.moveTo(-rw.len / 2 + 20, 0);
      ctx.lineTo(rw.len / 2 - 20, 0);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = night ? '#ffd27a' : '#ffffff';
      ctx.lineWidth = 4;
      ctx.strokeRect(-rw.len / 2 + 6, -rw.wid / 2 + 6, rw.len - 12, rw.wid - 12);
      ctx.fillStyle = night ? '#ffe9a8' : '#ffffff';
      ctx.font = 'bold 24px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(rw.name, 0, -rw.wid / 2 - 14);
      ctx.restore();
    }

    // Drifting clouds (above terrain, below the plane's shadow layer is fine here).
    for (const c of this.clouds) {
      const cx = ((c.x + time * c.speed) % (WORLD_W + 600)) - 300;
      if (cx + c.rx < vx || cx - c.rx > vx + vw || c.y + c.ry < vy || c.y - c.ry > vy + vh) continue;
      ctx.fillStyle = night ? `rgba(200,200,220,${c.alpha * 0.5})` : `rgba(255,255,255,${c.alpha})`;
      ctx.beginPath();
      ctx.ellipse(cx, c.y, c.rx, c.ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
