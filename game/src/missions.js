// missions.js — three chained courier sorties across the archipelago.
// Each mission: a briefing, a chain of target rings at set altitudes, a
// destination runway, wind, time of day and a fuel budget. Completing one
// unlocks the next; the score and combo carry across the campaign.
import { RUNWAYS } from './terrain.js';

export const MISSIONS = [
  {
    id: 1,
    name: 'Pagi di Pulau Bintang',
    brief: 'Antar 3 paket pos dari Bintang ke Karang. Terbang lewat ring emas, jaga bahan bakar, mendarat di landasan KARANG.',
    start: { x: 1150, y: 2500, heading: 0 },
    destRunway: RUNWAYS[1],
    fuel: 1,
    wind: { x: 0, y: 0 },
    night: false,
    storm: false,
    rings: [
      { x: 1900, y: 2100, alt: 1500, r: 130 },
      { x: 2650, y: 1750, alt: 2200, r: 130 },
      { x: 3300, y: 1500, alt: 1800, r: 130 },
    ],
    par: 150,
  },
  {
    id: 2,
    name: 'Badai Monsoon',
    brief: 'Angin barat kencang + awan badai. Antar suku cadang ke Pulau Senja. Ring lebih tinggi, bahan bakar lebih ketat — terbanglah efisien.',
    start: { x: 3550, y: 1450, heading: 0.35 },
    destRunway: RUNWAYS[2],
    fuel: 0.85,
    wind: { x: -26, y: 8 },
    night: false,
    storm: true,
    rings: [
      { x: 3950, y: 2100, alt: 2400, r: 120 },
      { x: 4400, y: 2750, alt: 3000, r: 120 },
      { x: 4750, y: 3050, alt: 2200, r: 120 },
    ],
    par: 190,
  },
  {
    id: 3,
    name: 'Malam Penyelamatan',
    brief: 'Penerbangan malam: antar obat-obatan ke Bintang. Gelap — ikuti lampu landasan dan ring yang menyala. Pendaratan presisi, tanpa boleh celaka.',
    start: { x: 4900, y: 3150, heading: Math.PI },
    destRunway: RUNWAYS[0],
    fuel: 0.9,
    wind: { x: 6, y: -10 },
    night: true,
    storm: false,
    rings: [
      { x: 4100, y: 2900, alt: 2000, r: 130 },
      { x: 3100, y: 2700, alt: 2600, r: 130 },
      { x: 1900, y: 2550, alt: 1600, r: 130 },
    ],
    par: 210,
  },
];

export class MissionState {
  constructor(mission) {
    this.mission = mission;
    this.ringIndex = 0;
    this.ringsDone = 0;
    this.score = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.time = 0;
    this.landed = false;
    this.failed = false;
    this.message = '';
  }

  get nextRing() {
    return this.ringIndex < this.mission.rings.length ? this.mission.rings[this.ringIndex] : null;
  }

  get ringsLeft() {
    return this.mission.rings.length - this.ringIndex;
  }

  // True when the plane is inside the ring's disc and altitude band.
  checkRing(plane) {
    const ring = this.nextRing;
    if (!ring) return false;
    const dx = plane.x - ring.x;
    const dy = plane.y - ring.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const altOk = Math.abs(plane.alt - ring.alt) <= 450;
    if (dist <= ring.r && altOk) {
      this.ringIndex++;
      this.ringsDone++;
      this.combo++;
      this.bestCombo = Math.max(this.bestCombo, this.combo);
      const base = 250;
      const comboBonus = (this.combo - 1) * 75;
      const altBonus = Math.max(0, 150 - Math.abs(plane.alt - ring.alt) / 3);
      this.score += Math.round(base + comboBonus + altBonus);
      return true;
    }
    return false;
  }

  // Landing scoring: soft touchdown + time vs par + remaining fuel.
  landingScore(plane, hard) {
    let pts = hard ? 150 : 500;
    const timeBonus = Math.max(0, Math.round((this.mission.par - this.time) * 4));
    const fuelBonus = Math.round(plane.fuel * 300);
    pts += timeBonus + fuelBonus;
    this.score += pts;
    this.landed = true;
    return { points: pts, timeBonus, fuelBonus };
  }
}
