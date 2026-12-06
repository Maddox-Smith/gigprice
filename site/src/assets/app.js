/* GigPrice UI binding. Reads forms marked data-calc, renders results. No network calls, no tracking. */
(function () {
  'use strict';
  var E = window.GigEngine;
  var $ = function (sel, el) { return (el || document).querySelector(sel); };

  function store(key, val) {
    try {
      if (val === undefined) return JSON.parse(localStorage.getItem(key) || 'null');
      localStorage.setItem(key, JSON.stringify(val));
    } catch (e) { return null; }
  }

  function readForm(form) {
    var data = {};
    Array.prototype.forEach.call(form.elements, function (el) {
      if (el.name) data[el.name] = el.value;
    });
    return data;
  }

  function row(label, value, cls) {
    return '<tr' + (cls ? ' class="' + cls + '"' : '') + '><th scope="row">' + label + '</th><td>' + value + '</td></tr>';
  }

  function renderJob(form, out) {
    var model = form.getAttribute('data-model');
    if (!E.models[model]) { // never show a price from the wrong formula (e.g. a stale cached engine)
      out.innerHTML = '<p class="note">This calculator was just updated. Please refresh the page to load the latest version.</p>';
      return;
    }
    var input = readForm(form);
    var r = E.priceJob(model, input);
    var hrs = (Math.round(r.hours * 100) / 100) + ' h (' + Math.round(r.hours * 60) + ' min)';
    out.innerHTML =
      '<p class="price-label">Suggested price</p>' +
      '<p class="price" data-testid="price">' + E.money(r.price) + '</p>' +
      (r.minimumApplied ? '<p class="note">Your minimum job price was applied.</p>' : '') +
      '<table class="breakdown"><tbody>' +
      row('Estimated time', hrs) +
      row('Your pay for the time', E.money(r.labor)) +
      row('Supplies', E.money(r.supplies)) +
      row('Travel', E.money(r.travel)) +
      row('Set aside for taxes', E.money(r.taxReserve)) +
      row('You keep (after costs &amp; tax set-aside)', E.money(r.keep), 'strong') +
      row('Effective hourly take-home', E.money(r.effectiveHourly) + '/h') +
      '</tbody></table>' +
      (r.notes.length ? '<p class="note">' + r.notes.join(' ') + '</p>' : '') +
      '<button type="button" class="btn" data-action="to-quote">Turn this into a printable quote →</button>';
    out.querySelector('[data-action="to-quote"]').addEventListener('click', function () {
      store('gp_quote_prefill', { desc: form.getAttribute('data-job') || 'Service', unit: r.price });
      window.location.href = 'quote.html';
    });
  }

  function renderFreelance(form, out) {
    var r = E.freelanceRate(readForm(form));
    out.innerHTML =
      '<p class="price-label">Minimum hourly rate</p>' +
      '<p class="price" data-testid="price">' + E.money(r.roundedRate) + '/h</p>' +
      '<table class="breakdown"><tbody>' +
      row('Exact rate needed', E.money(r.rate) + '/h') +
      row('Billable hours per year', Math.round(r.billableHours).toLocaleString('en-US')) +
      row('Revenue needed per year', E.money(r.revenueNeeded)) +
      row('Of which set aside for taxes', E.money(r.taxReserve)) +
      row('8-hour day rate', E.money(r.dayRate)) +
      '</tbody></table>' +
      '<p class="note">' + r.notes.join(' ') + '</p>';
  }

  function bindCalc(form) {
    var key = 'gp_inputs_' + (form.getAttribute('data-model') || form.getAttribute('data-kind'));
    var saved = store(key);
    if (saved) Object.keys(saved).forEach(function (k) { if (form.elements[k]) form.elements[k].value = saved[k]; });
    var out = $('#' + form.getAttribute('data-out'));
    var run = function () {
      store(key, readForm(form));
      if (form.getAttribute('data-kind') === 'freelance') renderFreelance(form, out); else renderJob(form, out);
    };
    form.addEventListener('input', run);
    form.addEventListener('change', run); // older browsers fire only 'change' on <select>
    form.addEventListener('submit', function (e) { e.preventDefault(); run(); });
    var reset = form.querySelector('[data-action="reset"]');
    if (reset) reset.addEventListener('click', function () { form.reset(); try { localStorage.removeItem(key); } catch (e) {} run(); });
    run();
  }

  /* ---------- Quote builder ---------- */
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  function bindQuote(root) {
    var list = $('#items', root);
    var tpl = function (it) {
      return '<div class="item">' +
        '<label>Description<input name="desc" value="' + esc(it.desc || '') + '" maxlength="120"></label>' +
        '<label>Qty<input name="qty" type="number" min="0" step="any" value="' + esc(it.qty == null ? 1 : it.qty) + '"></label>' +
        '<label>Unit price ($)<input name="unit" type="number" min="0" step="0.01" value="' + esc(it.unit == null ? '' : it.unit) + '"></label>' +
        '<button type="button" class="btn-ghost" data-action="remove" aria-label="Remove line">✕</button></div>';
    };
    function addItem(it) {
      var wrap = document.createElement('div');
      wrap.innerHTML = tpl(it || {});
      var node = wrap.firstChild;
      node.querySelector('[data-action="remove"]').addEventListener('click', function () { node.remove(); update(); });
      list.appendChild(node);
    }
    function items() {
      return Array.prototype.map.call(list.querySelectorAll('.item'), function (n) {
        return { desc: n.querySelector('[name=desc]').value, qty: n.querySelector('[name=qty]').value, unit: n.querySelector('[name=unit]').value };
      });
    }
    function update() {
      var f = $('#quote-meta', root);
      var its = items();
      var t = E.quoteTotals(its, f.elements.discount.value, f.elements.salestax.value);
      var p = $('#preview', root);
      var lines = its.filter(function (i) { return i.desc || parseFloat(i.unit) > 0; }).map(function (i) {
        var q = parseFloat(i.qty) || 0, u = parseFloat(i.unit) || 0;
        return '<tr><td>' + esc(i.desc) + '</td><td class="num">' + q + '</td><td class="num">' + E.money(u) + '</td><td class="num">' + E.money(q * u) + '</td></tr>';
      }).join('');
      p.innerHTML =
        '<div class="q-head"><div><h2>' + esc(f.elements.business.value || 'Your Business Name') + '</h2>' +
        '<p>' + esc(f.elements.contact.value || '') + '</p></div>' +
        '<div class="q-meta"><p class="q-title">QUOTE</p><p>No. ' + esc(f.elements.number.value) + '</p><p>Date: ' + esc(f.elements.date.value) + '</p>' +
        '<p>Valid for ' + esc(f.elements.valid.value) + ' days</p></div></div>' +
        '<p class="q-to"><strong>Prepared for:</strong> ' + esc(f.elements.client.value || '—') + '</p>' +
        '<table class="q-table"><thead><tr><th>Description</th><th class="num">Qty</th><th class="num">Unit</th><th class="num">Amount</th></tr></thead><tbody>' +
        (lines || '<tr><td colspan="4" class="muted">Add a line item</td></tr>') + '</tbody></table>' +
        '<table class="q-totals"><tbody>' +
        '<tr><th>Subtotal</th><td>' + E.money(t.subtotal) + '</td></tr>' +
        (t.discount > 0 ? '<tr><th>Discount</th><td>−' + E.money(t.discount) + '</td></tr>' : '') +
        (t.tax > 0 ? '<tr><th>Sales tax</th><td>' + E.money(t.tax) + '</td></tr>' : '') +
        '<tr class="total"><th>Total</th><td data-testid="quote-total">' + E.money(t.total) + '</td></tr></tbody></table>' +
        (f.elements.notes.value ? '<p class="q-notes">' + esc(f.elements.notes.value).replace(/\n/g, '<br>') + '</p>' : '') +
        (f.elements.credit.checked ? '<p class="q-credit">Made with GigPrice — free pricing tools</p>' : '');
    }
    var f = $('#quote-meta', root);
    if (!f.elements.date.value) f.elements.date.value = new Date().toISOString().slice(0, 10);
    if (!f.elements.number.value) f.elements.number.value = 'Q-' + new Date().toISOString().slice(2, 10).replace(/-/g, '') + '-01';
    var pre = store('gp_quote_prefill');
    if (pre) { addItem({ desc: pre.desc, qty: 1, unit: pre.unit }); try { localStorage.removeItem('gp_quote_prefill'); } catch (e) {} }
    else addItem({ desc: '', qty: 1, unit: '' });
    $('#add-item', root).addEventListener('click', function () { addItem({}); update(); });
    $('#print', root).addEventListener('click', function () { window.print(); });
    root.addEventListener('input', update);
    update();
  }

  document.addEventListener('DOMContentLoaded', function () {
    Array.prototype.forEach.call(document.querySelectorAll('form[data-calc]'), bindCalc);
    var q = document.getElementById('quote-app');
    if (q) bindQuote(q);
    var y = document.getElementById('year');
    if (y) y.textContent = new Date().getFullYear();
  });
})();
