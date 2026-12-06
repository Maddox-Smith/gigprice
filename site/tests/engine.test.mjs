import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const E = require('../src/assets/engine.js');

const close = (a, b, eps = 0.01) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test('roundUp', () => {
  assert.equal(E.roundUp(41, 5), 45);
  assert.equal(E.roundUp(45, 5), 45);
  assert.equal(E.roundUp(45.01, 5), 50);
  close(E.roundUp(12.345, 0), 12.35);
});

test('lawn: 5000 sqft at 10000/h + 35 min = 1.0833 h', () => {
  const r = E.priceJob('lawn', { area: 5000, speed: 10000, trim: 15, cleanup: 10, setup: 10, rate: 20, taxPct: 0, bufferPct: 0, roundTo: 0 });
  close(r.hours, 0.5 + 35 / 60);
  close(r.price, r.hours * 20);
});

test('tax gross-up leaves exactly desired pay', () => {
  const r = E.priceJob('generic', { hours: 2, rate: 20, supplies: 10, taxPct: 20, bufferPct: 0, roundTo: 0 });
  // price = 10 + 40/0.8 = 60; keep = (60-10)*0.8 = 40
  close(r.price, 60);
  close(r.keep, 40);
  close(r.effectiveHourly, 20);
});

test('buffer and rounding never reduce take-home below target', () => {
  const r = E.priceJob('generic', { hours: 1.3, rate: 23, supplies: 4, miles: 6, costPerMile: 0.25, taxPct: 15, bufferPct: 10, roundTo: 5 });
  assert.ok(r.keep >= 1.3 * 23 - 1e-9);
  assert.equal(r.price % 5, 0);
});

test('minimum applies', () => {
  const r = E.priceJob('generic', { hours: 0.1, rate: 20, minimum: 30, roundTo: 1 });
  assert.equal(r.price, 30);
  assert.equal(r.minimumApplied, true);
});

test('bad / negative input is safe', () => {
  const r = E.priceJob('lawn', { area: 'abc', speed: 0, rate: -5, taxPct: 500, roundTo: 1 });
  assert.ok(Number.isFinite(r.price));
  assert.ok(r.price >= 0);
});

test('unknown model falls back to generic', () => {
  const r = E.priceJob('nope', { hours: 1, rate: 10, roundTo: 0 });
  close(r.price, 10);
});

test('extra dogs and kids add labor', () => {
  const d1 = E.priceJob('dogwalking', { walkMin: 30, handoffMin: 0, dogs: 1, perExtraDog: 5, rate: 20, roundTo: 0 });
  const d3 = E.priceJob('dogwalking', { walkMin: 30, handoffMin: 0, dogs: 3, perExtraDog: 5, rate: 20, roundTo: 0 });
  close(d3.price - d1.price, 10);
  const k = E.priceJob('babysitting', { hours: 4, kids: 2, perExtraKidHr: 3, rate: 18, roundTo: 0 });
  close(k.price, 4 * 18 + 4 * 3);
});

test('cleaning condition multiplier', () => {
  const base = { bedrooms: 3, bathrooms: 2, sqft: 1800, baseMin: 45, minPerBath: 30, minPerBed: 20, minPer1000: 30, rate: 25, roundTo: 0 };
  const a = E.priceJob('cleaning', { ...base, condition: 1 });
  const b = E.priceJob('cleaning', { ...base, condition: 2 });
  close(b.hours, a.hours * 2);
  close(a.hours, (45 + 60 + 60 + 54) / 60);
});

test('snow depth scales time above 4 inches', () => {
  const a = E.priceJob('snow', { area: 600, depth: 4, speed: 600, walkwayMin: 0, rate: 20, roundTo: 0 });
  const b = E.priceJob('snow', { area: 600, depth: 8, speed: 600, walkwayMin: 0, rate: 20, roundTo: 0 });
  const c = E.priceJob('snow', { area: 600, depth: 2, speed: 600, walkwayMin: 0, rate: 20, roundTo: 0 });
  close(a.hours, 1); close(b.hours, 2); close(c.hours, 1);
});

test('christmas lights install time, take-down and light cost', () => {
  const base = { roofline: 120, speed: 60, bushes: 3, minPerBush: 10, trees: 1, minPerTree: 30, setupMin: 20, rate: 20, roundTo: 0 };
  const a = E.priceJob('lights', { ...base, takedown: 0 });
  close(a.hours, (120 + 30 + 30 + 20) / 60); // 2h roofline + 80 min
  const b = E.priceJob('lights', { ...base, takedown: 1, takedownPct: 50 });
  close(b.hours, a.hours * 1.5);
  const c = E.priceJob('lights', { ...base, takedown: 0, lightsPerFt: 0.5, supplies: 4 });
  close(c.supplies, 64); // 120 ft x $0.50 + $4
  close(c.price - a.price, 64);
  const d = E.priceJob('lights', { ...base, takedown: 1, takedownPct: 'abc', speed: 0 });
  assert.ok(isFinite(d.price) && d.price > 0);
});

test('pet sitting visits, extra pets, overnights and holiday surcharge', () => {
  const base = { days: 3, visitsPerDay: 2, minPerVisit: 30, pets: 1, perExtraPet: 3, nights: 0, perNight: 40, holidayPct: 0, rate: 20, roundTo: 0 };
  const a = E.priceJob('petsitting', base);
  close(a.hours, 3); close(a.labor, 60);
  const b = E.priceJob('petsitting', { ...base, pets: 3 });
  close(b.labor, 60 + 2 * 3 * 6); // 2 extra pets x $3 x 6 visits
  const c = E.priceJob('petsitting', { ...base, nights: 2 });
  close(c.labor, 140); close(c.hours, 3);
  const d = E.priceJob('petsitting', { ...base, pets: 2, holidayPct: 50 });
  close(d.labor, (60 + 18) * 1.5);
  const e = E.priceJob('petsitting', { ...base, days: 'x', visitsPerDay: -2 });
  assert.ok(isFinite(e.price) && e.price >= 0);
});

test('tutoring: prep and travel time, level multiplier, group students', () => {
  const base = { sessionMin: 60, prepMin: 15, travelMin: 0, students: 1, perExtraStudent: 8, level: 1, rate: 20, roundTo: 0 };
  const a = E.priceJob('tutoring', base);
  close(a.hours, 1.25); close(a.labor, 25);
  const b = E.priceJob('tutoring', { ...base, level: 1.25 });
  close(b.labor, 25 * 1.25);
  const c = E.priceJob('tutoring', { ...base, students: 3 });
  close(c.labor, 25 + 16);
  const d = E.priceJob('tutoring', { ...base, travelMin: 30 });
  close(d.hours, 1.75);
  const e = E.priceJob('tutoring', { ...base, level: 'x', students: -4, sessionMin: 'abc' });
  assert.ok(isFinite(e.price) && e.price >= 0);
});

test('detailing size multiplier', () => {
  const r = E.priceJob('detailing', { packageHours: 2.5, vehicleSize: 1.5, rate: 20, roundTo: 0 });
  close(r.hours, 3.75);
});

test('freelance rate', () => {
  const r = E.freelanceRate({ goal: 40000, expenses: 3000, taxPct: 25, hoursPerWeek: 40, billablePct: 70, weeksOff: 4, roundTo: 5 });
  // hours = 40*48*0.7 = 1344; revenue = 40000/0.75 + 3000 = 56333.33; rate = 41.91
  close(r.billableHours, 1344);
  close(r.rate, 56333.333 / 1344);
  assert.equal(r.roundedRate, 45);
});

test('freelance zero hours does not divide by zero', () => {
  assert.equal(E.freelanceRate({ goal: 1000, hoursPerWeek: 0 }).rate, 0);
});

test('quote totals with discount and tax', () => {
  const t = E.quoteTotals([{ qty: 2, unit: 50 }, { qty: 1, unit: 25 }], 25, 10);
  close(t.subtotal, 125); close(t.discount, 25); close(t.tax, 10); close(t.total, 110);
  assert.equal(E.quoteTotals([{ qty: 1, unit: 10 }], 999, 0).total, 0);
});

test('invoice totals: paid amount and balance due', () => {
  const t = E.invoiceTotals([{ qty: 2, unit: 50 }, { qty: 1, unit: 25 }], 25, 10, 30);
  close(t.total, 110); close(t.paid, 30); close(t.balance, 80);
  const full = E.invoiceTotals([{ qty: 1, unit: 77 }], 0, 0, 500); // overpayment is capped at the total
  close(full.paid, 77); assert.equal(full.balance, 0);
  const bad = E.invoiceTotals([{ qty: 1, unit: 40 }], 0, 0, 'abc');
  close(bad.paid, 0); close(bad.balance, 40);
  const cents = E.invoiceTotals([{ qty: 3, unit: 0.1 }], 0, 0, 0.3); // float rounding must not leave a 0.0000001 balance
  assert.equal(cents.balance, 0);
});

test('money formatting', () => {
  assert.equal(E.money(1234.5), '$1,234.50');
});
