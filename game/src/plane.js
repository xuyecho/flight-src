// plane.js — the courier aircraft: throttle, turn, climb, stall, fuel, damage.
// Pure numbers in, pure numbers out; the renderer in main.js draws the state.
import { clamp, angleDiff } from './random.js';

export const MAX_SPEED = 260; // knots at full throttle, clean
export const STALL_SPEED = 62; // knots: below this the wing stops flying
export const MAX_ALT = 5200; // feet
export const FUEL_BURN = 0.011; // fraction of tank per second at full throttle

export class Plane {
  constructor(x, y, heading) {
    this.reset(x, y, heading);
  }

  reset(x, y, heading) {
    this.x = x;
    this.y = y;
    this.alt = 0; // feet above sea level
    this.vspeed = 0; // feet per second
    this.heading = heading; // radians, 0 = east, -PI/2 = north
    this.speed = 0; // knots
    this.throttle = 0;
    this.bank = 0; // -1..1, smoothed
    this.flaps = false;
    this.gear = true; // down by default: safe to land, draggy in the air
    this.fuel = 1; // 0..1
    this.damage = 0; // 0..1, 1 = destroyed
    this.onGround = true;
    this.landed = false;
  }

  // input: { throttleUp, throttleDown, left, right, steerAngle|null, flaps, gear }
  // wind: { x, y } in knots pushing the airframe. dt in seconds.
  update(dt, input, wind, groundHeightAt) {
    // Throttle.
    if (input.throttleUp) this.throttle = clamp(this.throttle + dt * 0.55, 0, 1);
    if (input.throttleDown) this.throttle = clamp(this.throttle - dt * 0.7, 0, 1);
    if (input.throttleSet != null) this.throttle = clamp(input.throttleSet, 0, 1);

    // Steering: keyboard bank, or mouse steer toward a target heading.
    let targetBank = 0;
    if (input.left) targetBank -= 1;
    if (input.right) targetBank += 1;
    if (input.steerAngle != null) {
      const diff = angleDiff(this.heading, input.steerAngle);
      targetBank = clamp(diff * 1.6, -1, 1);
    }
    this.bank += (targetBank - this.bank) * Math.min(1, dt * 5);

    // Turn rate grows with bank and with speed (a slow plane barely turns).
    const speedFactor = clamp(this.speed / 140, 0.15, 1);
    this.heading += this.bank * 0.62 * speedFactor * dt;

    // Speed chases the throttle target; flaps and gear add drag.
    let targetSpeed = this.throttle * MAX_SPEED;
    if (this.flaps) targetSpeed *= 0.72;
    if (this.gear && this.alt > 50) targetSpeed *= 0.88;
    if (this.fuel <= 0) targetSpeed = 0;
    const accel = this.speed < targetSpeed ? 34 : 46;
    this.speed += clamp(targetSpeed - this.speed, -accel * dt, accel * dt);

    // Vertical speed: throttle lifts, drag and flaps sink; stall sinks hard.
    const stall = this.flaps ? STALL_SPEED * 0.8 : STALL_SPEED;
    let targetVspeed = (this.throttle - 0.42) * 900;
    if (this.flaps) targetVspeed -= 260;
    if (this.speed < stall && this.alt > 0) targetVspeed -= (stall - this.speed) * 14;
    if (this.fuel <= 0) targetVspeed = -620;
    this.vspeed += (targetVspeed - this.vspeed) * Math.min(1, dt * 1.6);
    this.alt = clamp(this.alt + this.vspeed * dt, 0, MAX_ALT);

    // Move through the air, plus wind drift.
    const ktsToPx = 1.15; // 1 knot ~= 1.15 px/s at this map scale
    const vx = Math.cos(this.heading) * this.speed * ktsToPx + wind.x * ktsToPx;
    const vy = Math.sin(this.heading) * this.speed * ktsToPx + wind.y * ktsToPx;
    this.x += vx * dt;
    this.y += vy * dt;

    // Fuel burns with throttle; empty tank means gliding down.
    if (this.throttle > 0 && this.fuel > 0) {
      this.fuel = Math.max(0, this.fuel - FUEL_BURN * (0.35 + this.throttle) * dt);
    }

    const ground = groundHeightAt(this.x, this.y);
    this.onGround = this.alt <= ground + 2;
    if (this.onGround) this.alt = Math.max(this.alt, ground);
    return ground;
  }

  // Called by the game when the wheels touch. Returns 'landed' | 'hard' | 'crash'.
  touchdown(vspeed, onRunway, gearDown) {
    if (!onRunway) return 'crash'; // ditching in sea or field: no.
    if (!gearDown) return 'crash'; // belly landing.
    if (vspeed < -520) return 'crash'; // slammed in.
    if (vspeed < -300) return 'hard'; // survivable, costs damage.
    return 'landed';
  }

  addDamage(amount) {
    this.damage = clamp(this.damage + amount, 0, 1);
  }

  get airspeedKts() { return Math.round(this.speed); }
  get altitudeFt() { return Math.round(this.alt); }
  get headingDeg() { return Math.round(((this.heading * 180) / Math.PI + 360) % 360); }
}
