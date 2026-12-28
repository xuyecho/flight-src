// main.js — Nusantara Air Courier: island-hopping courier flights.
// States: menu -> briefing -> flying -> landed / crashed -> next mission /
// game over -> victory. The loop runs on requestAnimationFrame; the physics
// in plane.js is stepped at a fixed 1/60 s so playtests are reproducible.
import { Terrain, WORLD_W, WORLD_H } from './terrain.js';
import { Plane, STALL_SPEED } from './plane.js';
import { Input } from './input.js';
import { AudioEngine } from './audio.js';
import { MISSIONS, MissionState } from './missions.js';
import { Particles } from './effects.js';
import { Hud } from './hud.js';
import { clamp, angleDiff } from './random.js';
import { runSelfTest } from './selftest.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot'); // cover | storm | night | menu | null
const SELFTEST = params.get('selftest') === '1';

export class Game {
  constructor() {
    this.terrain = new Terrain(20261126);
    this.input = new Input(canvas);
    this.audio = new AudioEngine();
    this.particles = new Particles();
    this.hud = new Hud();
    this.missionIndex = 0;
    this.totalScore = 0;
    this.lives = 3;
    this.state = 'menu'; // menu | briefing | flying | paused | landed | crashed | gameover | victory
    this.stateTime = 0;
    this.time = 0;
    this.cam = { x: 0, y: 0, zoom: 1 };
    this.flash = '';
    this.flashTime = 0;
    this.landingResult = null;
    this.loadMission(0);
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  get mission() { return MISSIONS[this.missionIndex]; }
  get missionState() { return this.ms; }
  get plane() { return this.planeObj; }

  loadMission(i) {
    this.missionIndex = i;
    const m = MISSIONS[i];
    this.ms = new MissionState(m);
    this.planeObj = new Plane(m.start.x, m.start.y, m.start.heading);
    this.planeObj.fuel = m.fuel;
    this.planeObj.throttle = 0;
    this.state = 'briefing';
    this.stateTime = 0;
    this.landingResult = null;
    this.cam.x = m.start.x;
    this.cam.y = m.start.y;
    this.setStatus('Misi ' + m.id + ': ' + m.name + '. ' + m.brief);
  }

  setStatus(text) { if (statusEl) statusEl.textContent = text; }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.viewW = window.innerWidth;
    this.viewH = window.innerHeight;
  }

  startFlying() {
    this.state = 'flying';
    this.stateTime = 0;
    this.audio.ensure();
    this.audio.resume();
    this.audio.click();
  }

  // ---- per-frame update ----
  update(dt) {
    this.time += dt;
    this.stateTime += dt;
    this.particles.update(dt);
    if (this.flashTime > 0) this.flashTime -= dt;

    if (this.state === 'menu') {
      if (this.input.wasPressed('enter') || this.input.wasPressed(' ') || this.input.wasPressed('mouse0')) {
        this.audio.ensure();
        this.loadMission(0);
      }
      return;
    }
    if (this.state === 'briefing') {
      if (this.input.wasPressed('enter') || this.input.wasPressed(' ') || this.input.wasPressed('mouse0') || this.stateTime > 14) {
        this.startFlying();
      }
      return;
    }
    if (this.state === 'paused') {
      if (this.input.wasPressed('p') || this.input.wasPressed('escape')) this.state = 'flying';
      return;
    }
    if (this.state === 'landed' || this.state === 'crashed' || this.state === 'gameover' || this.state === 'victory') {
      if (this.stateTime > 1.2 && (this.input.wasPressed('enter') || this.input.wasPressed(' ') || this.input.wasPressed('mouse0'))) {
        this.advanceAfterResult();
      }
      return;
    }
    if (this.state !== 'flying') return;

    const p = this.planeObj;
    const m = this.mission;

    if (this.input.wasPressed('p') || this.input.wasPressed('escape')) { this.state = 'paused'; return; }
    if (this.input.wasPressed('f')) { p.flaps = !p.flaps; this.audio.click(); }
    if (this.input.wasPressed('g')) { p.gear = !p.gear; this.audio.click(); }
    if (this.input.wasPressed('m')) { const muted = this.audio.toggleMute(); this.flash = muted ? 'SUARA MATI' : 'SUARA HIDUP'; this.flashTime = 1.2; }

    // Mouse steering: aim at the cursor's world position (only while the
    // mouse moved recently, so keyboard-only pilots are never overridden).
    let steerAngle = null;
    if (this.input.mouse.active && performance.now() - this.input.mouse.lastMove < 2500) {
      const wx = this.cam.x + (this.input.mouse.x - this.viewW / 2) / this.cam.zoom;
      const wy = this.cam.y + (this.input.mouse.y - this.viewH / 2) / this.cam.zoom;
      const dx = wx - p.x, dy = wy - p.y;
      if (Math.hypot(dx, dy) > 90) steerAngle = Math.atan2(dy, dx);
    }
    if (this.input.wheelThrottle != null) {
      p.throttle = clamp(p.throttle + this.input.wheelThrottle, 0, 1);
    }

    // Storm gusts in mission 2: the wind shoves the plane around.
    const wind = { x: m.wind.x, y: m.wind.y };
    if (m.storm) {
      const gust = Math.sin(this.time * 0.9) * 14 + Math.sin(this.time * 2.3) * 8;
      wind.x += gust;
      wind.y += Math.cos(this.time * 1.4) * 10;
      if (Math.random() < dt * 0.6) p.addDamage(0.01);
    }

    const wasAirborne = !p.onGround;
    const ground = p.update(dt, {
      throttleUp: this.input.throttleUp,
      throttleDown: this.input.throttleDown,
      left: this.input.left,
      right: this.input.right,
      steerAngle,
      throttleSet: null,
    }, wind, (x, y) => this.terrain.groundHeight(x, y));

    this.ms.time += dt;

    // Exhaust smoke when the engine works hard.
    if (p.throttle > 0.5 && p.alt > 10 && Math.random() < dt * 20) {
      const bx = p.x - Math.cos(p.heading) * 26;
      const by = p.y - Math.sin(p.heading) * 26;
      this.particles.smoke(bx, by, -Math.cos(p.heading) * 20, -Math.sin(p.heading) * 20);
    }

    // Ring pickup.
    if (this.ms.checkRing(p)) {
      this.audio.ring();
      const ring = this.mission.rings[this.ms.ringIndex - 1];
      this.particles.burst(ring.x, ring.y, '#ffd27a');
      this.flash = 'RING! +' + (250 + (this.ms.combo - 1) * 75);
      this.flashTime = 1.4;
      this.setStatus('Ring ' + this.ms.ringsDone + ' dari ' + this.mission.rings.length + ' dilewati.');
    }

    // Touchdown / crash detection.
    if (p.onGround && wasAirborne) {
      const rw = this.terrain.runwayAt(p.x, p.y);
      const result = p.touchdown(p.vspeed, !!rw && rw === m.destRunway, p.gear);
      if (result === 'landed' || result === 'hard') {
        this.finishLanding(result === 'hard', rw);
      } else {
        const reason = !rw
          ? 'Mendarat di luar landasan (laut/lapangan).'
          : rw !== m.destRunway
            ? 'Mendarat di ' + rw.name + ' — tujuannya ' + m.destRunway.name + '.'
            : !p.gear
              ? 'Mendarat tanpa roda (gear UP).'
              : 'Pendaratan terlalu keras (' + Math.round(-p.vspeed * 60) + ' fpm).';
        this.crashInto(reason);
      }
    } else if (p.onGround && p.alt <= ground + 2 && p.speed > 4 && !p.landed) {
      // Rolling on the ground after a good landing: bleed speed, stay safe.
      p.speed = Math.max(0, p.speed - 60 * dt);
      if (p.speed < 2 && this.state === 'flying' && this.terrain.runwayAt(p.x, p.y) === m.destRunway && this.ms.ringsLeft === 0) {
        this.finishLanding(false, m.destRunway);
      }
    }

    // Terrain strike: mountains and high ground.
    if (!p.onGround && p.alt < ground) {
      this.crashInto('Menabrak daratan / gunung pada ' + Math.round(ground) + ' ft.');
    }
    // Out of the world: turn back with a warning instead of dying.
    if (p.x < 80 || p.x > WORLD_W - 80 || p.y < 80 || p.y > WORLD_H - 80) {
      const cx = WORLD_W / 2, cy = WORLD_H / 2;
      const back = Math.atan2(cy - p.y, cx - p.x);
      p.heading += angleDiff(p.heading, back) * Math.min(1, dt * 2);
      this.flash = 'PUTAR BALIK — KELUAR AREA!';
      this.flashTime = 0.5;
    }
    // Ran out of fuel over water or land: glide down, then it ends on the ground.
    if (p.fuel <= 0 && p.alt <= 2 && p.speed < 5) {
      this.crashInto('Kehabisan bahan bakar.');
    }
    // Damage kills the plane.
    if (p.damage >= 1) this.crashInto('Pesawat rusak total.');

    this.audio.update(p.throttle, p.speed, p.onGround);
  }

  finishLanding(hard, rw) {
    const p = this.planeObj;
    p.landed = true;
    p.speed = Math.max(0, p.speed * 0.4);
    p.throttle = 0;
    const res = this.ms.landingScore(p, hard);
    this.totalScore += this.ms.score;
    this.landingResult = { ...res, hard, runway: rw.name };
    this.audio.land();
    this.particles.spawn(p.x, p.y, { count: 18, speed: 60, life: 0.8, size: 6, color: '#d8c9a0' });
    this.state = 'landed';
    this.stateTime = 0;
    this.setStatus('Mendarat di ' + rw.name + '. Skor misi ' + this.ms.score + '.');
  }

  crashInto(reason) {
    const p = this.planeObj;
    this.audio.crash();
    this.particles.fire(p.x, p.y);
    this.lives -= 1;
    this.ms.combo = 0;
    this.crashReason = reason;
    this.state = this.lives <= 0 ? 'gameover' : 'crashed';
    this.stateTime = 0;
    this.setStatus('Jatuh: ' + reason + ' Nyawa tersisa ' + Math.max(0, this.lives) + '.');
  }

  advanceAfterResult() {
    if (this.state === 'landed') {
      if (this.missionIndex + 1 < MISSIONS.length) {
        this.loadMission(this.missionIndex + 1);
      } else {
        this.state = 'victory';
        this.stateTime = 0;
      }
    } else if (this.state === 'crashed') {
      this.loadMission(this.missionIndex); // retry the same mission
    } else if (this.state === 'gameover' || this.state === 'victory') {
      this.totalScore = 0;
      this.lives = 3;
      this.loadMission(0);
    }
  }

  // ---- rendering ----
  draw() {
    const w = this.viewW, h = this.viewH;
    const p = this.planeObj;
    const m = this.mission;
    const night = m.night;

    // Camera follows the plane with a look-ahead in the direction of flight.
    const look = 90;
    const tx = p.x + Math.cos(p.heading) * look;
    const ty = p.y + Math.sin(p.heading) * look;
    this.cam.x += (tx - this.cam.x) * 0.08;
    this.cam.y += (ty - this.cam.y) * 0.08;
    const zoom = clamp(1.15 - p.alt / 9000, 0.62, 1.15);
    this.cam.zoom = zoom;
    const vw = w / zoom, vh = h / zoom;
    const vx = this.cam.x - vw / 2, vy = this.cam.y - vh / 2;
    const cam = { x: this.cam.x, y: this.cam.y, view: { x: vx, y: vy, w: vw, h: vh } };

    ctx.save();
    ctx.clearRect(0, 0, w, h);
    // Sky tint behind everything (visible at the world edge).
    ctx.fillStyle = night ? '#0a1226' : '#7ec3e8';
    ctx.fillRect(0, 0, w, h);
    ctx.translate(w / 2, h / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(-this.cam.x, -this.cam.y);

    this.terrain.draw(ctx, cam, this.time, night);

    // Destination runway beacon: a pulsing gold column so the pilot can see it.
    const dest = m.destRunway;
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 3);
    ctx.strokeStyle = `rgba(255,210,122,${0.35 + pulse * 0.4})`;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(dest.x, dest.y, 90 + pulse * 14, 0, Math.PI * 2);
    ctx.stroke();

    // Rings: gold for the next one, faint blue for later ones, green when done.
    m.rings.forEach((ring, i) => {
      const done = i < this.ms.ringIndex;
      const next = i === this.ms.ringIndex;
      const a = done ? 0.25 : next ? 0.95 : 0.4;
      const col = done ? '#7dffa8' : next ? '#ffd27a' : '#8fd8ff';
      ctx.save();
      ctx.translate(ring.x, ring.y);
      ctx.globalAlpha = a;
      ctx.strokeStyle = col;
      ctx.lineWidth = next ? 7 : 4;
      ctx.beginPath();
      ctx.ellipse(0, 0, ring.r, ring.r * 0.62, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, ring.r * 0.72, ring.r * 0.45, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.font = 'bold 22px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(ring.alt + ' ft', 0, -ring.r * 0.62 - 12);
      ctx.restore();
    });

    // Plane shadow (offset grows with altitude) then the plane itself.
    const shadowOff = clamp(p.alt / 18, 0, 130);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(p.x + shadowOff, p.y + shadowOff * 0.7, 26, 12, p.heading, 0, Math.PI * 2);
    ctx.fill();
    this.drawPlane(ctx, p, night);

    this.particles.draw(ctx);

    // Storm overlay: dark rain streaks across the view.
    if (m.storm) {
      ctx.strokeStyle = 'rgba(180,200,230,0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < 60; i++) {
        const rx = vx + ((i * 211 + this.time * 900) % (vw + 100)) - 50;
        const ry = vy + ((i * 137 + this.time * 1400) % (vh + 100)) - 50;
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - 14, ry + 34);
      }
      ctx.stroke();
      ctx.fillStyle = 'rgba(20,30,50,0.18)';
      ctx.fillRect(vx, vy, vw, vh);
    }

    // Night darkness with a lit circle around the plane.
    if (night) {
      const g = ctx.createRadialGradient(p.x, p.y, 120, p.x, p.y, 620);
      g.addColorStop(0, 'rgba(4,8,18,0)');
      g.addColorStop(1, 'rgba(4,8,18,0.82)');
      ctx.fillStyle = g;
      ctx.fillRect(vx, vy, vw, vh);
      // Landing lights: a cone ahead of the plane.
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.heading);
      const lg = ctx.createLinearGradient(0, 0, 420, 0);
      lg.addColorStop(0, 'rgba(255,240,180,0.30)');
      lg.addColorStop(1, 'rgba(255,240,180,0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.moveTo(20, 0);
      ctx.lineTo(420, -110);
      ctx.lineTo(420, 110);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    // HUD + screens (screen space, not world space).
    if (this.state === 'flying' || this.state === 'paused' || this.state === 'landed' || this.state === 'crashed') {
      this.hud.draw(ctx, w, h, this);
    }
    if (this.flashTime > 0 && this.flash) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd27a';
      ctx.font = 'bold 30px system-ui, sans-serif';
      ctx.fillText(this.flash, w / 2, 210);
    }
    if (this.state === 'paused') {
      this.hud.screen(ctx, w, h, [
        { text: 'JEDA', font: 'bold 52px system-ui, sans-serif' },
        { text: 'Tekan P untuk lanjut terbang', font: '20px system-ui, sans-serif', color: '#9fd8ff' },
      ]);
    }
    this.drawScreens(w, h);
  }

  drawScreens(w, h) {
    if (this.state === 'menu') {
      this.hud.screen(ctx, w, h, [
        { text: 'NUSANTARA AIR COURIER', font: 'bold 54px system-ui, sans-serif', color: '#ffd27a' },
        { text: 'Kurir udara kepulauan — antar paket, lewati ring, mendarat selamat.', font: '22px system-ui, sans-serif', color: '#eaf6ff' },
        { text: '3 misi • 3 nyawa • bahan bakar & kerusakan itu nyata', font: '19px system-ui, sans-serif', color: '#9fd8ff' },
        { text: 'W/S throttle  •  A/D belok  •  Mouse arahkan  •  F flap  •  G gear', font: '19px system-ui, sans-serif', color: '#9fd8ff' },
      ], 'Tekan ENTER atau klik untuk mulai');
    } else if (this.state === 'briefing') {
      const m = this.mission;
      this.hud.screen(ctx, w, h, [
        { text: 'MISI ' + m.id + ' — ' + m.name.toUpperCase(), font: 'bold 44px system-ui, sans-serif', color: '#ffd27a' },
        { text: m.brief, font: '20px system-ui, sans-serif', color: '#eaf6ff', gap: 60 },
        { text: 'Tujuan: ' + m.rings.length + ' ring, lalu mendarat di ' + m.destRunway.name + '  •  Bahan bakar ' + Math.round(m.fuel * 100) + '%', font: '19px system-ui, sans-serif', color: '#9fd8ff' },
      ], 'Tekan ENTER untuk lepas landas');
    } else if (this.state === 'landed') {
      const r = this.landingResult;
      this.hud.screen(ctx, w, h, [
        { text: 'MENDARAT!', font: 'bold 52px system-ui, sans-serif', color: '#7dffa8' },
        { text: 'Landasan ' + r.runway + (r.hard ? ' — pendaratan keras, +kerusakan' : ' — pendaratan mulus'), font: '22px system-ui, sans-serif' },
        { text: 'Skor misi: ' + this.ms.score + '  (waktu +' + r.timeBonus + ' • bahan bakar +' + r.fuelBonus + ')', font: '20px system-ui, sans-serif', color: '#ffd27a' },
        { text: 'Skor total: ' + this.totalScore, font: '20px system-ui, sans-serif', color: '#eaf6ff' },
      ], this.missionIndex + 1 < MISSIONS.length ? 'Tekan ENTER — misi berikutnya' : 'Tekan ENTER — lihat hasil akhir');
    } else if (this.state === 'crashed') {
      this.hud.screen(ctx, w, h, [
        { text: 'JATUH!', font: 'bold 52px system-ui, sans-serif', color: '#ff5a5a' },
        { text: this.crashReason || '', font: '20px system-ui, sans-serif', color: '#eaf6ff' },
        { text: 'Nyawa tersisa: ' + Math.max(0, this.lives), font: '22px system-ui, sans-serif', color: '#ffd27a' },
      ], 'Tekan ENTER — ulangi misi ini');
    } else if (this.state === 'gameover') {
      this.hud.screen(ctx, w, h, [
        { text: 'GAME OVER', font: 'bold 52px system-ui, sans-serif', color: '#ff5a5a' },
        { text: 'Tiga pesawat habis. Kepulauan menunggu kurir berikutnya.', font: '20px system-ui, sans-serif' },
        { text: 'Skor akhir: ' + this.totalScore, font: '24px system-ui, sans-serif', color: '#ffd27a' },
      ], 'Tekan ENTER — coba lagi dari misi 1');
    } else if (this.state === 'victory') {
      this.hud.screen(ctx, w, h, [
        { text: 'SEMUA PAKET TERKIRIM!', font: 'bold 48px system-ui, sans-serif', color: '#7dffa8' },
        { text: 'Tiga misi selesai. Kau kurir terbaik kepulauan.', font: '22px system-ui, sans-serif' },
        { text: 'Skor akhir: ' + this.totalScore + '  •  Kombo terbaik: x' + this.ms.bestCombo, font: '24px system-ui, sans-serif', color: '#ffd27a' },
      ], 'Tekan ENTER — terbang lagi');
    }
  }

  // The courier plane, drawn top-down: fuselage, wings, tail, spinning prop
  // blur, banking tilt and blinking nav lights. Altitude scales the drawing.
  drawPlane(ctx, p, night) {
    const scale = clamp(1 + p.alt / 6000, 1, 1.5);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.heading);
    ctx.scale(scale * (1 - Math.abs(p.bank) * 0.18), scale);
    // Wings.
    ctx.fillStyle = '#e8542f';
    ctx.beginPath();
    ctx.moveTo(4, -4); ctx.lineTo(-6, -34); ctx.lineTo(-12, -34); ctx.lineTo(-10, -2);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(4, 4); ctx.lineTo(-6, 34); ctx.lineTo(-12, 34); ctx.lineTo(-10, 2);
    ctx.closePath(); ctx.fill();
    // Tail.
    ctx.fillStyle = '#c23a1e';
    ctx.fillRect(-26, -12, 10, 24);
    ctx.fillRect(-30, -3, 8, 6);
    // Fuselage.
    ctx.fillStyle = '#f6f2e8';
    ctx.beginPath();
    ctx.ellipse(2, 0, 26, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2f6fb2';
    ctx.fillRect(-8, -8, 18, 16);
    // Cockpit windows.
    ctx.fillStyle = '#0e2a44';
    ctx.beginPath();
    ctx.ellipse(14, 0, 7, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    // Propeller blur.
    ctx.strokeStyle = 'rgba(40,40,40,0.35)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(30, 0, 10, 0, Math.PI * 2);
    ctx.stroke();
    // Nav lights (blink).
    const blink = Math.floor(this.time * 2) % 2 === 0;
    if (blink) {
      ctx.fillStyle = '#ff3b30';
      ctx.beginPath(); ctx.arc(-6, -34, 3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#34ff5e';
      ctx.beginPath(); ctx.arc(-6, 34, 3, 0, Math.PI * 2); ctx.fill();
    }
    if (night) {
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath(); ctx.arc(30, 0, 4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
}

// ---- boot ----
const game = new Game();

// Screenshot scenes (?shot=cover|storm|night|menu): jump straight into a live
// moment of the game so the capture shows real gameplay, not a blank menu.
function applyShot() {
  if (!SHOT) return;
  if (SHOT === 'menu') { game.state = 'menu'; return; }
  const missionIdx = SHOT === 'storm' ? 1 : SHOT === 'night' ? 2 : 0;
  game.loadMission(missionIdx);
  game.state = 'flying';
  const p = game.planeObj;
  if (SHOT === 'cover') {
    p.x = 1650; p.y = 2280; p.alt = 1500; p.heading = 0.45; p.speed = 190; p.throttle = 0.8;
  } else if (SHOT === 'storm') {
    p.x = 4150; p.y = 2450; p.alt = 2400; p.heading = 0.9; p.speed = 210; p.throttle = 0.85;
    game.ms.ringIndex = 1; game.ms.ringsDone = 1; game.ms.combo = 1;
  } else if (SHOT === 'night') {
    p.x = 3100; p.y = 2700; p.alt = 2600; p.heading = 2.6; p.speed = 200; p.throttle = 0.8;
    game.ms.ringIndex = 2; game.ms.ringsDone = 2; game.ms.combo = 2;
  }
  game.cam.x = p.x; game.cam.y = p.y;
  game.audio.ensure();
}

if (SELFTEST) {
  const result = runSelfTest(game);
  const el = document.createElement('div');
  el.id = 'selftest-result';
  el.textContent = JSON.stringify(result);
  document.body.appendChild(el);
  document.title = result.pass ? 'SELFTEST PASS' : 'SELFTEST FAIL';
} else {
  applyShot();
  let last = performance.now();
  let acc = 0;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    acc += dt;
    // Fixed 1/60 s physics steps for a stable, reproducible feel.
    while (acc >= 1 / 60) {
      game.update(1 / 60);
      acc -= 1 / 60;
    }
    game.draw();
    game.input.endFrame();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
