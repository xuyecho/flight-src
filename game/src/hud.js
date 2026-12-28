// hud.js — every instrument and screen, drawn on the canvas so the
// screenshots show the game exactly as the player sees it: altitude, speed,
// heading tape, fuel, damage, lives, score, combo, objective and minimap.
import { clamp } from './random.js';
import { WORLD_W, WORLD_H, RUNWAYS } from './terrain.js';

function panel(ctx, x, y, w, h, title) {
  ctx.fillStyle = 'rgba(8, 14, 24, 0.72)';
  ctx.strokeStyle = 'rgba(120, 220, 255, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
  ctx.stroke();
  if (title) {
    ctx.fillStyle = '#8fd8ff';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(title, x + 10, y + 16);
  }
}

function bar(ctx, x, y, w, h, frac, color, bg) {
  ctx.fillStyle = bg || 'rgba(255,255,255,0.14)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 4);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, Math.max(0, w * clamp(frac, 0, 1)), h, 4);
  ctx.fill();
}

export class Hud {
  draw(ctx, w, h, game) {
    const p = game.plane;
    const ms = game.missionState;
    const mission = game.mission;

    // ---- Top-left: primary flight instruments ----
    panel(ctx, 14, 12, 250, 118, 'INSTRUMEN');
    ctx.textAlign = 'left';
    ctx.fillStyle = '#eaf6ff';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText(p.altitudeFt.toLocaleString('en-US') + ' ft', 28, 56);
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillStyle = '#9fd8ff';
    ctx.fillText('ALTITUDE', 28, 74);
    ctx.fillStyle = '#eaf6ff';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText(p.airspeedKts + ' kt', 150, 56);
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillStyle = '#9fd8ff';
    ctx.fillText('AIRSPEED', 150, 74);
    // Vertical speed.
    const vs = Math.round(p.vspeed * 60);
    ctx.fillStyle = vs > 60 ? '#7dffa8' : vs < -60 ? '#ff9a7a' : '#eaf6ff';
    ctx.font = 'bold 17px system-ui, sans-serif';
    ctx.fillText((vs >= 0 ? '+' : '') + vs + ' fpm', 28, 102);
    ctx.fillStyle = '#9fd8ff';
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillText('VERT SPEED', 150, 102);

    // ---- Top-centre: heading compass tape ----
    const cx = w / 2;
    panel(ctx, cx - 190, 12, 380, 56);
    const hdg = p.headingDeg;
    ctx.save();
    ctx.beginPath();
    ctx.rect(cx - 186, 14, 372, 52);
    ctx.clip();
    ctx.fillStyle = '#eaf6ff';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (let d = -45; d <= 45; d += 5) {
      const deg = (hdg + d + 360) % 360;
      const x = cx + d * 4;
      if (d % 15 === 0) {
        const label = deg % 90 === 0 ? ['N', 'E', 'S', 'W'][Math.round(deg / 90) % 4] : String(deg).padStart(3, '0');
        ctx.fillText(label, x, 38);
      }
      ctx.fillRect(x - 1, 46, 2, d % 15 === 0 ? 12 : 6);
    }
    ctx.restore();
    ctx.fillStyle = '#ffd27a';
    ctx.beginPath();
    ctx.moveTo(cx - 7, 14);
    ctx.lineTo(cx + 7, 14);
    ctx.lineTo(cx, 26);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffd27a';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('HDG ' + String(hdg).padStart(3, '0') + '°', cx, 62);

    // ---- Top-right: score, combo, lives ----
    panel(ctx, w - 264, 12, 250, 118, 'MISI ' + mission.id + ' — ' + mission.name.toUpperCase());
    ctx.textAlign = 'left';
    ctx.fillStyle = '#eaf6ff';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText(game.totalScore.toLocaleString('en-US'), w - 250, 56);
    ctx.fillStyle = '#9fd8ff';
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillText('SKOR', w - 250, 74);
    if (ms.combo >= 2) {
      ctx.fillStyle = '#ffd27a';
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.fillText('KOMBO x' + ms.combo, w - 150, 56);
    }
    // Lives as little planes.
    ctx.fillStyle = '#ff5a5a';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillText('NYAWA', w - 250, 102);
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i < game.lives ? '#ff5a5a' : 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.moveTo(w - 180 + i * 26, 96);
      ctx.lineTo(w - 168 + i * 26, 102);
      ctx.lineTo(w - 180 + i * 26, 108);
      ctx.lineTo(w - 192 + i * 26, 102);
      ctx.closePath();
      ctx.fill();
    }

    // ---- Objective banner ----
    const obj = ms.nextRing
      ? `Ring ${ms.ringsDone + 1}/${mission.rings.length} — ketinggian ${ms.nextRing.alt} ft  •  lalu mendarat di ${mission.destRunway.name}`
      : `Semua ring dilewati — mendarat di landasan ${mission.destRunway.name}!`;
    ctx.font = 'bold 16px system-ui, sans-serif';
    const ow = ctx.measureText(obj).width + 32;
    panel(ctx, cx - ow / 2, 76, ow, 34);
    ctx.fillStyle = '#ffd27a';
    ctx.textAlign = 'center';
    ctx.fillText(obj, cx, 99);

    // ---- Left: throttle + fuel + damage ----
    panel(ctx, 14, h - 168, 46, 154, '');
    ctx.fillStyle = '#8fd8ff';
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('THR', 37, h - 152);
    bar(ctx, 24, h - 140, 26, 96, p.throttle, '#7dffa8');
    ctx.fillStyle = '#eaf6ff';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillText(Math.round(p.throttle * 100) + '%', 37, h - 30);
    panel(ctx, 68, h - 168, 170, 74, 'BAHAN BAKAR');
    const fuelColor = p.fuel < 0.25 ? '#ff5a5a' : p.fuel < 0.5 ? '#ffd27a' : '#7dffa8';
    bar(ctx, 80, h - 138, 146, 16, p.fuel, fuelColor);
    ctx.fillStyle = '#eaf6ff';
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(Math.round(p.fuel * 100) + '%', 80, h - 108);
    panel(ctx, 68, h - 86, 170, 72, 'KERUSAKAN');
    bar(ctx, 80, h - 56, 146, 16, p.damage, p.damage > 0.6 ? '#ff5a5a' : '#ffb14d');
    ctx.fillStyle = '#eaf6ff';
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.fillText(Math.round(p.damage * 100) + '%', 80, h - 26);

    // ---- Flaps / gear indicators: bottom centre, above the controls hint ----
    panel(ctx, w / 2 - 112, h - 56, 224, 34, '');
    ctx.textAlign = 'left';
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.fillStyle = p.flaps ? '#7dffa8' : '#9fb8cc';
    ctx.fillText('FLAP ' + (p.flaps ? 'ON' : 'OFF') + '  [F]', w / 2 - 100, h - 34);
    ctx.fillStyle = p.gear ? '#7dffa8' : '#ff9a7a';
    ctx.fillText('GEAR ' + (p.gear ? 'DOWN' : 'UP') + '  [G]', w / 2 + 14, h - 34);

    // ---- Minimap bottom-right ----
    const mw = 210, mh = 140;
    const mx = w - mw - 14, my = h - mh - 14;
    panel(ctx, mx, my, mw, mh, 'PETA');
    const sx = mw / WORLD_W, sy = mh / WORLD_H;
    ctx.save();
    ctx.beginPath();
    ctx.rect(mx + 4, my + 20, mw - 8, mh - 24);
    ctx.clip();
    ctx.fillStyle = '#123a5c';
    ctx.fillRect(mx + 4, my + 20, mw - 8, mh - 24);
    for (const isl of game.terrain.islands) {
      ctx.fillStyle = '#3f8a44';
      ctx.beginPath();
      ctx.ellipse(mx + isl.cx * sx, my + 20 + isl.cy * sy, Math.max(2, isl.rx * sx), Math.max(2, isl.ry * sy), 0, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const rw of RUNWAYS) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(mx + (rw.x - rw.len / 2) * sx, my + 20 + rw.y * sy);
      ctx.lineTo(mx + (rw.x + rw.len / 2) * sx, my + 20 + rw.y * sy);
      ctx.stroke();
    }
    const ring = ms.nextRing;
    if (ring) {
      ctx.strokeStyle = '#ffd27a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(mx + ring.x * sx, my + 20 + ring.y * sy, 6, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = '#ffffff';
    ctx.save();
    ctx.translate(mx + p.x * sx, my + 20 + p.y * sy);
    ctx.rotate(p.heading);
    ctx.beginPath();
    ctx.moveTo(7, 0); ctx.lineTo(-5, 4); ctx.lineTo(-5, -4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.restore();

    // ---- Warnings ----
    const warns = [];
    if (p.fuel < 0.25 && p.fuel > 0) warns.push('BAHAN BAKAR RENDAH!');
    if (p.fuel <= 0) warns.push('TANGKI KOSONG — MELUNCUR!');
    if (p.damage > 0.6) warns.push('KERUSAKAN PARAH!');
    if (p.speed < 70 && p.alt > 100) warns.push('STALL! TAMBAH THROTTLE');
    if (mission.storm) warns.push('BADAI — ANGIN BARAT KUAT');
    if (warns.length) {
      ctx.textAlign = 'center';
      ctx.font = 'bold 22px system-ui, sans-serif';
      warns.forEach((msg, i) => {
        ctx.fillStyle = i === 0 && (Date.now() % 1000 < 500) ? '#ff5a5a' : 'rgba(255,90,90,0.75)';
        ctx.fillText(msg, cx, 150 + i * 28);
      });
    }

    // ---- Controls hint: bottom centre, clear of every panel ----
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillText('W/S throttle • A/D belok • Mouse arahkan • Roda mouse throttle • F flap • G gear • P jeda • M suara', w / 2, h - 16);
  }

  // Full-screen overlay screens (menu, briefing, pause, results).
  screen(ctx, w, h, lines, footer) {
    ctx.fillStyle = 'rgba(6, 12, 22, 0.78)';
    ctx.fillRect(0, 0, w, h);
    ctx.textAlign = 'center';
    let y = h * 0.5 - (lines.length * 34) / 2;
    for (const line of lines) {
      ctx.fillStyle = line.color || '#eaf6ff';
      ctx.font = line.font || 'bold 30px system-ui, sans-serif';
      ctx.fillText(line.text, w / 2, y);
      y += line.gap || 44;
    }
    if (footer) {
      ctx.fillStyle = '#9fd8ff';
      ctx.font = '16px system-ui, sans-serif';
      ctx.fillText(footer, w / 2, h - 48);
    }
  }
}
