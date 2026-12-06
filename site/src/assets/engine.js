/* GigPrice pricing engine — pure functions, no DOM. Works in browsers (window.GigEngine) and Node (module.exports). */
(function (root) {
  'use strict';

  function num(v, fallback) {
    var n = typeof v === 'number' ? v : parseFloat(v);
    return isFinite(n) ? n : (fallback === undefined ? 0 : fallback);
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function roundUp(v, step) {
    step = num(step, 1);
    if (step <= 0) return Math.round(v * 100) / 100;
    return Math.ceil((v - 1e-9) / step) * step;
  }

  /* ---- Per-job time models. Each returns { hours, laborRate?, notes[] } from raw inputs. ---- */
  var models = {
    lawn: function (i) {
      var area = Math.max(0, num(i.area));
      var speed = Math.max(1, num(i.speed, 10000));
      var extraMin = Math.max(0, num(i.trim)) + Math.max(0, num(i.cleanup)) + Math.max(0, num(i.setup));
      return { hours: area / speed + extraMin / 60, notes: ['Mowing time = lawn area ÷ mowing speed, plus trimming, cleanup and setup minutes.'] };
    },
    cleaning: function (i) {
      var mins = Math.max(0, num(i.baseMin, 45)) +
        Math.max(0, num(i.bathrooms)) * Math.max(0, num(i.minPerBath, 30)) +
        Math.max(0, num(i.bedrooms)) * Math.max(0, num(i.minPerBed, 20)) +
        (Math.max(0, num(i.sqft)) / 1000) * Math.max(0, num(i.minPer1000, 30));
      var mult = Math.max(0.1, num(i.condition, 1));
      return { hours: (mins * mult) / 60, notes: ['Time = base + per-bathroom + per-bedroom + per-1,000 sq ft minutes, times the condition multiplier.'] };
    },
    dogwalking: function (i) {
      var dogs = Math.max(1, Math.round(num(i.dogs, 1)));
      var mins = Math.max(0, num(i.walkMin, 30)) + Math.max(0, num(i.handoffMin, 10));
      return { hours: mins / 60, laborBonus: (dogs - 1) * Math.max(0, num(i.perExtraDog)), notes: ['Includes pickup/drop-off minutes. Each extra dog adds a flat amount.'] };
    },
    petsitting: function (i) {
      var visits = Math.max(0, Math.round(num(i.days, 1))) * Math.max(0, Math.round(num(i.visitsPerDay, 2)));
      var hours = visits * Math.max(0, num(i.minPerVisit, 30)) / 60;
      var pets = Math.max(1, Math.round(num(i.pets, 1)));
      var extraPets = (pets - 1) * Math.max(0, num(i.perExtraPet)) * visits;
      var nights = Math.max(0, Math.round(num(i.nights))) * Math.max(0, num(i.perNight));
      var holiday = clamp(num(i.holidayPct), 0, 200) / 100;
      var base = hours * Math.max(0, num(i.rate)) + extraPets;
      var notes = ['Visit time = days × visits per day × minutes per visit. Extra pets add a flat amount per visit.'];
      if (nights > 0) notes.push('Overnight stays are a flat amount per night, not counted as working hours.');
      if (holiday > 0) notes.push('Holiday surcharge applied to your pay for visits and extra pets.');
      return { hours: hours, laborBonus: extraPets + base * holiday + nights, notes: notes };
    },
    tutoring: function (i) {
      var mins = Math.max(0, num(i.sessionMin, 60)) + Math.max(0, num(i.prepMin)) + Math.max(0, num(i.travelMin));
      var hours = mins / 60;
      var level = clamp(num(i.level, 1), 0.5, 3);
      var students = Math.max(1, Math.round(num(i.students, 1)));
      var levelBonus = hours * Math.max(0, num(i.rate)) * (level - 1);
      var notes = ['Paid time = session + preparation + travel minutes, so the price covers all the time the session really takes.'];
      if (level !== 1) notes.push('Subject level changes your hourly rate by ' + Math.round((level - 1) * 100) + '%.');
      if (students > 1) notes.push('Each extra student in the group adds a flat amount per session.');
      return { hours: hours, laborBonus: levelBonus + (students - 1) * Math.max(0, num(i.perExtraStudent)), notes: notes };
    },
    babysitting: function (i) {
      var kids = Math.max(1, Math.round(num(i.kids, 1)));
      var hours = Math.max(0, num(i.hours));
      return { hours: hours, laborBonus: hours * (kids - 1) * Math.max(0, num(i.perExtraKidHr)), notes: ['Each extra child adds an hourly amount on top of your base rate.'] };
    },
    detailing: function (i) {
      var hours = Math.max(0, num(i.packageHours, 2.5)) * Math.max(0.1, num(i.vehicleSize, 1));
      return { hours: hours, notes: ['Time = package hours × vehicle size multiplier.'] };
    },
    snow: function (i) {
      var area = Math.max(0, num(i.area));
      var depth = Math.max(0, num(i.depth, 4));
      var speed = Math.max(1, num(i.speed, 600));
      var depthFactor = Math.max(1, depth / 4); // speed is entered for up to 4 inches of snow
      var mins = (area / speed) * depthFactor * 60 + Math.max(0, num(i.walkwayMin));
      return { hours: mins / 60, notes: ['Shoveling speed is for up to 4 in of snow; deeper snow scales time proportionally.'] };
    },
    lights: function (i) {
      var roof = Math.max(0, num(i.roofline));
      var speed = Math.max(1, num(i.speed, 60));
      var installMin = (roof / speed) * 60 +
        Math.max(0, num(i.bushes)) * Math.max(0, num(i.minPerBush, 10)) +
        Math.max(0, num(i.trees)) * Math.max(0, num(i.minPerTree, 30)) +
        Math.max(0, num(i.setupMin));
      var takedown = num(i.takedown) > 0 ? installMin * clamp(num(i.takedownPct, 40), 0, 200) / 100 : 0;
      var notes = ['Install time = roofline feet ÷ your hanging speed, plus minutes per bush, per tree and for setup.'];
      if (takedown > 0) notes.push('Take-down visit adds ' + Math.round(takedown) + ' min (a % of install time) and is included in this price.');
      return { hours: (installMin + takedown) / 60, extraSupplies: roof * Math.max(0, num(i.lightsPerFt)), notes: notes };
    },
    generic: function (i) {
      return { hours: Math.max(0, num(i.hours, 1)), notes: [] };
    }
  };

  /*
   * Price a job.
   * Shared inputs: rate (desired hourly pay), supplies ($), miles (round trip), costPerMile ($),
   * taxPct (share of profit set aside for taxes), bufferPct (business buffer markup), minimum ($), roundTo ($).
   * Formula: price = (costs + labor / (1 - tax)) * (1 + buffer), floored at minimum, rounded up.
   * This guarantees that after paying costs and setting aside tax, you keep at least your desired pay.
   */
  function priceJob(modelName, input) {
    var model = models[modelName] || models.generic;
    var m = model(input || {});
    var hours = Math.max(0, num(m.hours));
    var rate = Math.max(0, num(input.rate));
    var labor = hours * rate + Math.max(0, num(m.laborBonus));
    var travel = Math.max(0, num(input.miles)) * Math.max(0, num(input.costPerMile));
    var supplies = Math.max(0, num(input.supplies)) + Math.max(0, num(m.extraSupplies));
    var costs = travel + supplies;
    var tax = clamp(num(input.taxPct) / 100, 0, 0.9);
    var buffer = clamp(num(input.bufferPct) / 100, 0, 5);
    var laborGrossed = labor / (1 - tax);
    var raw = (costs + laborGrossed) * (1 + buffer);
    var minimum = Math.max(0, num(input.minimum));
    var floored = Math.max(raw, minimum);
    var price = roundUp(floored, num(input.roundTo, 1));
    var profit = price - costs;
    var taxReserve = profit * tax;
    var keep = profit - taxReserve;
    return {
      hours: hours,
      labor: labor,
      travel: travel,
      supplies: supplies,
      costs: costs,
      taxReserve: taxReserve,
      keep: keep,
      price: price,
      minimumApplied: minimum > raw,
      effectiveHourly: hours > 0 ? keep / hours : 0,
      notes: m.notes || []
    };
  }

  /*
   * Freelance hourly rate needed to hit an annual take-home goal.
   * rate = (goal / (1 - tax) + expenses) / billableHoursPerYear
   */
  function freelanceRate(input) {
    var goal = Math.max(0, num(input.goal));
    var expenses = Math.max(0, num(input.expenses));
    var tax = clamp(num(input.taxPct) / 100, 0, 0.9);
    var weeks = clamp(52 - Math.max(0, num(input.weeksOff)), 0, 52);
    var billablePct = clamp(num(input.billablePct, 70) / 100, 0, 1);
    var hoursYear = Math.max(0, num(input.hoursPerWeek)) * weeks * billablePct;
    var revenueNeeded = goal / (1 - tax) + expenses;
    var rate = hoursYear > 0 ? revenueNeeded / hoursYear : 0;
    return {
      billableHours: hoursYear,
      revenueNeeded: revenueNeeded,
      taxReserve: (revenueNeeded - expenses) * tax,
      rate: rate,
      roundedRate: roundUp(rate, num(input.roundTo, 5)),
      dayRate: rate * 8,
      notes: ['Billable hours = hours per week × working weeks × billable %.']
    };
  }

  /* Quote totals: items [{desc, qty, unit}] , discount ($), taxRatePct (sales tax) */
  function quoteTotals(items, discount, taxRatePct) {
    var subtotal = 0;
    (items || []).forEach(function (it) { subtotal += Math.max(0, num(it.qty)) * Math.max(0, num(it.unit)); });
    var disc = clamp(num(discount), 0, subtotal);
    var taxable = subtotal - disc;
    var tax = taxable * clamp(num(taxRatePct) / 100, 0, 1);
    return { subtotal: subtotal, discount: disc, tax: tax, total: taxable + tax };
  }

  /* Invoice totals: quote totals plus amount already paid (deposit) and balance due. */
  function invoiceTotals(items, discount, taxRatePct, paid) {
    var t = quoteTotals(items, discount, taxRatePct);
    t.paid = clamp(num(paid), 0, t.total);
    t.balance = Math.max(0, Math.round((t.total - t.paid) * 100) / 100);
    return t;
  }

  function money(v) {
    return '$' + (Math.round(num(v) * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  var api = { priceJob: priceJob, freelanceRate: freelanceRate, quoteTotals: quoteTotals, invoiceTotals: invoiceTotals, roundUp: roundUp, money: money, models: models };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GigEngine = api;
})(typeof self !== 'undefined' ? self : this);
