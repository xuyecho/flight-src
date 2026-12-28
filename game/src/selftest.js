// selftest.js — headless playtest (?selftest=1). Drives the real game objects
// with scripted inputs and asserts the mechanics that make the game a game:
// throttle moves the plane, climb works, rings score, landings register,
// crashes register, fuel runs out, and the mission chain advances.
// Results land in window.__selftest and document.title so a headless run can
// read them without a human.
import { Plane } from './plane.js';
import { MissionState, MISSIONS } from './missions.js';
import { Terrain } from './terrain.js';

function stepPlane(plane, terrain, seconds, input, wind) {
  const steps = Math.round(seconds * 60);
  for (let i = 0; i < steps; i++) {
    plane.update(1 / 60, input, wind || { x: 0, y: 0 }, (x, y) => terrain.groundHeight(x, y));
  }
}

export function runSelfTest(game) {
  const checks = [];
  const check = (name, ok, detail) => checks.push({ name, ok: !!ok, detail: detail || '' });
  try {
    const terrain = new Terrain(20261126);
    const gh = (x, y) => terrain.groundHeight(x, y);

    // 1. Throttle accelerates the plane and it moves.
    const p1 = new Plane(1150, 2500, 0);
    p1.fuel = 1;
    const x0 = p1.x;
    stepPlane(p1, terrain, 5, { throttleUp: true }, { x: 0, y: 0 });
    check('throttle accelerates', p1.speed > 100 && p1.x > x0 + 200, 'speed=' + Math.round(p1.speed) + ' dx=' + Math.round(p1.x - x0));

    // 2. Full throttle climbs; cutting throttle descends. (Start at cruise
    // speed so the stall sink at speed 0 does not mask the climb.)
    const p2 = new Plane(3000, 2000, 0);
    p2.alt = 1000;
    p2.speed = 180;
    stepPlane(p2, terrain, 4, { throttleUp: true }, { x: 0, y: 0 });
    const climbed = p2.alt;
    stepPlane(p2, terrain, 4, { throttleDown: true }, { x: 0, y: 0 });
    check('climb and descend', climbed > 1800 && p2.alt < climbed, 'peak=' + Math.round(climbed) + ' after=' + Math.round(p2.alt));

    // 3. Turning changes heading both ways. (Keep the throttle open so the
    // turn does not bleed all speed and stop turning mid-test.)
    const p3 = new Plane(3000, 2000, 0);
    p3.speed = 180;
    p3.throttle = 0.8;
    const h0 = p3.heading;
    stepPlane(p3, terrain, 2, { left: true, throttleUp: true }, { x: 0, y: 0 });
    const turnedLeft = p3.heading - h0;
    stepPlane(p3, terrain, 4, { right: true, throttleUp: true }, { x: 0, y: 0 });
    check('turn left and right', turnedLeft < -0.2 && p3.heading > h0, 'left=' + turnedLeft.toFixed(2) + ' right=' + (p3.heading - h0).toFixed(2));

    // 4. Stall: slow plane below stall speed sinks.
    const p4 = new Plane(3000, 2000, 0);
    p4.alt = 1500; p4.speed = 40; p4.throttle = 0;
    stepPlane(p4, terrain, 2, {}, { x: 0, y: 0 });
    check('stall sinks', p4.alt < 1400, 'alt=' + Math.round(p4.alt));

    // 5. Ring pickup scores and advances the mission.
    const ms = new MissionState(MISSIONS[0]);
    const pr = new Plane(1900, 2100, 0);
    pr.alt = 1500;
    const hit = ms.checkRing(pr);
    check('ring scores', hit && ms.ringsDone === 1 && ms.score >= 250 && ms.combo === 1, 'score=' + ms.score);

    // 6. A ring at the wrong altitude does not count.
    const ms2 = new MissionState(MISSIONS[0]);
    const pr2 = new Plane(1900, 2100, 0);
    pr2.alt = 4000;
    check('ring altitude band enforced', !ms2.checkRing(pr2) && ms2.ringsDone === 0, 'ringsDone=' + ms2.ringsDone);

    // 7. Touchdown rules: good landing, hard landing, gear-up crash, off-runway crash.
    const p7 = new Plane(0, 0, 0);
    check('landing rules', p7.touchdown(-150, true, true) === 'landed', 'soft=' + p7.touchdown(-150, true, true));
    check('hard landing flagged', p7.touchdown(-400, true, true) === 'hard', '');
    check('gear-up is a crash', p7.touchdown(-150, true, false) === 'crash', '');
    check('off-runway is a crash', p7.touchdown(-150, false, true) === 'crash', '');

    // 8. Fuel burns and an empty tank kills thrust.
    const p8 = new Plane(3000, 2000, 0);
    p8.fuel = 0.05;
    stepPlane(p8, terrain, 30, { throttleUp: true }, { x: 0, y: 0 });
    check('fuel drains', p8.fuel <= 0.001, 'fuel=' + p8.fuel.toFixed(3));

    // 9. Terrain heights: sea is 0, islands rise, mountains are high.
    check('terrain heights', gh(100, 100) === 0 && gh(1150, 2500) > 100 && gh(4850, 3000) > 1000,
      'sea=' + gh(100, 100) + ' island=' + Math.round(gh(1150, 2500)) + ' mountain=' + Math.round(gh(4850, 3000)));

    // 10. Runway lookup finds the strip and misses open sea.
    check('runway lookup', terrain.runwayAt(1150, 2500) && terrain.runwayAt(1150, 2500).name === 'BINTANG' && !terrain.runwayAt(100, 100),
      'found=' + (terrain.runwayAt(1150, 2500) || {}).name);

    // 11. Mission chain: three missions, each with rings and a destination.
    check('three missions chained', MISSIONS.length === 3 && MISSIONS.every((m) => m.rings.length === 3 && m.destRunway),
      'missions=' + MISSIONS.length);

    // 12. The live game object boots in a sane state.
    check('game boots', game && game.state === 'briefing' && game.lives === 3 && game.totalScore === 0,
      'state=' + (game && game.state));

    // 13. Landing score rewards a soft touchdown with time + fuel bonus.
    const ms3 = new MissionState(MISSIONS[0]);
    ms3.time = 60;
    const pl = new Plane(0, 0, 0);
    pl.fuel = 0.8;
    const ls = ms3.landingScore(pl, false);
    check('landing scores', ls.points > 500 && ms3.landed, 'points=' + ls.points);
  } catch (e) {
    checks.push({ name: 'no exception', ok: false, detail: String(e && e.stack || e) });
  }
  const pass = checks.every((c) => c.ok);
  const result = { pass, checks };
  window.__selftest = result;
  return result;
}
