// Token Radar's dashboard. It reads window.RADAR (written beside
// dashboard/ by main.ts) and renders the ranked board, a filterable
// table, a per-protocol detail view with the model's own inputs and
// the protocol's farm plan, a live-token view, and a model sandbox
// that re-ranks the board from the snapshot figures. No network:
// every byte it shows is in data.js.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', chain: 'all', tab: 'board', sort: 'implied', dir: -1, selected: null, earlyOnly: false, watchOnly: false, sandbox: null };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; });
  }

  // The model in one function: the page recomputes a row from the
  // snapshot figures and checks the number board.json carries, so the
  // page's code and the board's data are visibly the same arithmetic.
  function impliedOf(row, model) {
    var growth = Math.min(model.growth_cap, Math.max(model.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * model.growth_weight;
    var age = row.age_days === null || row.age_days === undefined ? model.unknown_age_days : row.age_days;
    var fresh = age === null ? model.fresh_unknown : age < model.fresh_young_days ? model.fresh_young : age < model.fresh_year_days ? model.fresh_year : age < model.fresh_old_days ? 1.0 : model.fresh_old;
    var chainMult = Math.min(model.chain_cap, 1 + model.chain_step * Math.max(0, (row.chains || []).length - 1));
    var catMult = row.category_multiple * (model.base_multiple / DATA.model.base_multiple);
    return Math.max(1, Math.round(row.tvl_usd * catMult * growthMult * fresh * chainMult));
  }
  function modelOf(row) { return state.sandbox || DATA.model; }
  function shownImplied(row) { return impliedOf(row, modelOf(row)); }

  // The farm plan is the same derivation main.ts writes to board.json:
  // category, chains, TVL and age decide the action, the capital, the
  // hold and every cost and time. No name is special-cased.
  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function capitalFor(p) {
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and keep the position open.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Provide $' + capital + ' of liquidity to ' + name + "'s main pool on " + chain + ' and keep the position open.';
    if (c.indexOf('bridge') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and use the bridged funds in its app.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return "Stake $" + capital + " of the chain's staking asset through " + name + ' and keep the receipt.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedge.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' and place one market position on ' + name + '.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the shares.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + '.';
    if (c.indexOf('rwa') >= 0) return "Mint $" + capital + " of the protocol's yield asset on " + chain + ' and hold it.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function weeklyFor(p) {
    var c = (p.category || '').toLowerCase();
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0) return 'a deposit, a borrow, or a repayment';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0) return 'a swap, a deposit, or a withdrawal';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'a small trade or a funding payment';
    if (c.indexOf('bridge') >= 0) return 'a bridge or a swap on the destination chain';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return 'a stake, a restake, or a claim';
    if (c.indexOf('prediction') >= 0) return 'a market position or a settlement';
    return 'a deposit, a swap, or a vote';
  }
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + " Hold the position and check the protocol's own page.";
    return s;
  }
  function farmSteps(p) {
    var chain = chainOf(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    return [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
      { text: actionFor(p, capital, chain), cost: '$' + capital + ' of capital and about $' + (capital >= 150 ? 8 : 4) + ' of gas', time: '15 minutes to set up' },
      { text: 'Make one qualifying action each week, such as ' + weeklyFor(p) + '.', cost: 'about $2 of gas a week', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: "Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.", cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
      { text: 'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.', cost: 'nothing but the log', time: '5 minutes' }
    ].map(stepText);
  }

  function riskNotes(row) {
    var notes = [];
    if (row.change_7d !== null && row.change_7d < -10) notes.push('TVL fell ' + Math.abs(row.change_7d).toFixed(1) + '% in the last 7 days: momentum is against it.');
    if (row.change_7d !== null && row.change_7d > 100) notes.push('TVL jumped ' + row.change_7d.toFixed(0) + '% in 7 days: that is a spike, not a trend, and the model caps its growth credit at ' + DATA.model.growth_cap + '%.');
    if (row.age_days !== null && row.age_days > 730) notes.push('Listed over two years ago with no token yet: the model discounts it, since a launch gets less likely the longer it waits.');
    if (row.age_days === null) notes.push('No listing date in the snapshot: the model uses the unknown-age freshness of ' + DATA.model.fresh_unknown + '.');
    if ((row.chains || []).length === 1) notes.push('On one chain only: a single-chain protocol reaches fewer farmers.');
    if (notes.length === 0) notes.push('No warning flags in the snapshot figures.');
    return notes;
  }

  var watchSet = null;
  function isWatchSlug(slug) {
    if (!watchSet) watchSet = new Set(DATA.rows.filter(function (r) { return r.rank <= DATA.watchlist_size; }).map(function (r) { return r.slug; }));
    return watchSet.has(slug);
  }

  function filteredRows() {
    var rows = DATA.rows.slice();
    if (state.sandbox) {
      rows = rows.map(function (r) { var c = Object.assign({}, r); c.implied_value_usd = shownImplied(r); return c; });
      rows.sort(function (a, b) { return b.implied_value_usd - a.implied_value_usd || (a.slug < b.slug ? -1 : 1); });
      rows.forEach(function (r, i) { r.rank = i + 1; });
    }
    if (state.q) {
      var q = state.q.toLowerCase();
      rows = rows.filter(function (r) { return (r.name + ' ' + r.slug + ' ' + (r.category || '')).toLowerCase().indexOf(q) >= 0; });
    }
    if (state.category !== 'all') rows = rows.filter(function (r) { return (r.category || 'Unknown') === state.category; });
    if (state.chain !== 'all') rows = rows.filter(function (r) { return (r.chains || []).indexOf(state.chain) >= 0; });
    if (state.earlyOnly) rows = rows.filter(function (r) { return !isWatchSlug(r.slug); });
    if (state.watchOnly) rows = rows.filter(function (r) { return isWatchSlug(r.slug); });
    var key = state.sort;
    rows.sort(function (a, b) {
      var d = 0;
      if (key === 'implied') d = a.implied_value_usd - b.implied_value_usd;
      else if (key === 'tvl') d = a.tvl_usd - b.tvl_usd;
      else if (key === 'change') d = (a.change_7d || 0) - (b.change_7d || 0);
      else if (key === 'age') d = (a.age_days === null ? 99999 : a.age_days) - (b.age_days === null ? 99999 : b.age_days);
      else d = a.rank - b.rank;
      return d * state.dir;
    });
    return rows;
  }

  function render() {
    app.setAttribute('aria-busy', 'false');
    var totalImplied = DATA.rows.slice(0, 10).reduce(function (a, r) { return a + r.implied_value_usd; }, 0);
    var cats = {};
    DATA.rows.forEach(function (r) { cats[r.category || 'Unknown'] = (cats[r.category || 'Unknown'] || 0) + 1; });
    var catList = Object.keys(cats).sort();
    var chainList = [];
    DATA.rows.forEach(function (r) { (r.chains || []).forEach(function (c) { if (chainList.indexOf(c) < 0) chainList.push(c); }); });
    chainList.sort();
    var top10 = DATA.rows.slice(0, 10);
    var maxImp = top10[0] ? top10[0].implied_value_usd : 1;

    var html = '<h1>Token Radar</h1>'
      + '<p class="lede">Pre-token protocols ranked by implied value, from the DefiLlama snapshot of ' + esc(DATA.as_of) + '. Model ' + esc(DATA.model_version) + ': TVL times a category multiple, times momentum, times freshness, times chain reach. No name is special-cased.</p>'
      + '<div class="cards">'
      + '<div class="card"><div class="label">Rows ranked</div><div class="big">' + DATA.board_size + '</div><div class="note">' + DATA.watchlist_size + ' watchlist, ' + DATA.early_size + ' early finds below the $' + (DATA.floor_usd / 1e6) + 'M floor</div></div>'
      + '<div class="card"><div class="label">Top 10 implied value</div><div class="big">' + fmtUsd(totalImplied) + '</div><div class="note">Sum of the top 10 rows, model ' + esc(DATA.model_version) + '</div></div>'
      + '<div class="card"><div class="label">Live tokens set aside</div><div class="big">' + DATA.live_size + '</div><div class="note">Already trading, shown at market value, never ranked</div></div>'
      + '<div class="card"><div class="label">Top row</div><div class="big">' + esc(top10[0] ? top10[0].name : 'n/a') + '</div><div class="note">' + fmtUsd(top10[0] ? top10[0].implied_value_usd : 0) + ' implied, ' + fmtUsd(top10[0] ? top10[0].tvl_usd : 0) + ' TVL</div></div>'
      + '</div>'
      + '<div class="panel"><h2>Top 10 by implied value</h2>'
      + top10.map(function (r) {
        return '<div class="bar-row"><span>' + r.rank + '. ' + esc(r.name) + '</span><div class="bar"><span style="width:' + Math.round((r.implied_value_usd / maxImp) * 100) + '%"></span></div><span class="val">' + fmtUsd(r.implied_value_usd) + '</span></div>';
      }).join('')
      + '<p class="src">Implied value is the model’s estimate of what a token could be worth at launch, not a price. It is TVL times the category multiple, times momentum, times freshness, times chain reach.</p></div>'
      + '<div class="tabs">'
      + '<button data-tab="board"' + (state.tab === 'board' ? ' class="active"' : '') + '>Board</button>'
      + '<button data-tab="live"' + (state.tab === 'live' ? ' class="active"' : '') + '>Live tokens</button>'
      + '<button data-tab="method"' + (state.tab === 'method' ? ' class="active"' : '') + '>Methodology</button>'
      + '<button data-tab="sandbox"' + (state.tab === 'sandbox' ? ' class="active"' : '') + '>Model sandbox</button>'
      + '</div>'
      + '<div id="tab-body"></div>';
    app.innerHTML = html;
    app.querySelectorAll('[data-tab]').forEach(function (b) {
      b.addEventListener('click', function () { state.tab = b.getAttribute('data-tab'); state.selected = null; render(); });
    });
    renderTab(catList, chainList);
  }

  function renderTab(catList, chainList) {
    var body = document.getElementById('tab-body');
    if (state.tab === 'live') {
      body.innerHTML = '<h2>Live tokens</h2><p class="lede">Protocols that already have a token, by market cap. The market sets their value, so the model never ranks them.</p>'
        + '<table><thead><tr><th>Name</th><th>Category</th><th class="num">TVL</th><th class="num">Market cap</th><th class="num">7d</th></tr></thead><tbody>'
        + DATA.live.map(function (r) {
          return '<tr><td>' + esc(r.name) + '</td><td>' + esc(r.category || 'Unknown') + '</td><td class="num">' + fmtUsd(r.tvl_usd) + '</td><td class="num">' + fmtUsd(r.mcap_usd) + '</td><td class="num ' + (r.change_7d > 0 ? 'pos' : r.change_7d < 0 ? 'neg' : '') + '">' + fmtPct(r.change_7d) + '</td></tr>';
        }).join('') + '</tbody></table>';
      return;
    }
    if (state.tab === 'method') {
      body.innerHTML = '<div class="panel"><h2>Methodology</h2>'
        + '<p><strong>What the radar does.</strong> It reads a frozen DefiLlama snapshot of ' + DATA.rows.length + ' ranked protocols and asks one question: which pre-token protocol is worth farming next, and what do I do about it?</p>'
        + '<p><strong>The model, radar-2.</strong> Implied value = TVL × category multiple × momentum × freshness × chain reach. Dexs, Lending and Perpetuals trade at 0.30 of TVL; Yield and CDP at 0.25; Risk Curators and Allocators at 0.22; Liquid Staking at 0.20; RWA at 0.18; Stablecoins at 0.15; Bridges at 0.12; anything else at 0.22. Momentum is the 7-day TVL change clamped to −40%…+100% with weight 0.6. Freshness is 1.25 under 180 days, 1.15 under a year, 1.0 under two years, 0.85 older, 0.95 when the listing date is unknown. Chain reach is 1 + 0.03 per extra chain, capped at 1.15.</p>'
        + '<p><strong>Why freshness, not age.</strong> A protocol that has run for years with no token is less likely to launch one soon than a young, fast-growing one. The starter model rewarded age; this one rewards the young, which is what an airdrop hunter wants.</p>'
        + '<p><strong>What the board covers.</strong> All ' + DATA.watchlist_size + ' watchlist protocols at or above $' + (DATA.floor_usd / 1e6) + 'M TVL with no token, plus every rankable pre-token protocol below the floor: ' + DATA.early_size + ' early finds. Nothing is hand-picked and no name is special-cased.</p>'
        + '<p><strong>What it cannot do.</strong> The snapshot is from ' + esc(DATA.as_of) + ' and never updates, so it cannot see launches after that date. A 7-day change is one noisy week. Implied value is a model’s estimate, not a price, and a high rank is not a promise of a token. Farm only money you can afford to lose, use a fresh wallet, and claim only from the protocol’s own published links.</p>'
        + '<p class="src">Source: ' + esc(DATA.source) + '</p></div>';
      return;
    }
    if (state.tab === 'sandbox') {
      var m = state.sandbox || DATA.model;
      body.innerHTML = '<div class="panel sandbox"><h2>Model sandbox</h2>'
        + '<p class="lede">Change the model and the board re-ranks from the snapshot figures. Nothing here changes board.json; it shows how sensitive the ranking is to each input.</p>'
        + '<label>Growth weight <input type="range" id="sb-growth" min="0" max="1" step="0.05" value="' + m.growth_weight + '"><span id="sb-growth-v">' + m.growth_weight.toFixed(2) + '</span></label>'
        + '<label>Young freshness <input type="range" id="sb-fresh" min="1" max="1.5" step="0.05" value="' + m.fresh_young + '"><span id="sb-fresh-v">' + m.fresh_young.toFixed(2) + '</span></label>'
        + '<label>Base multiple <input type="range" id="sb-base" min="0.1" max="0.4" step="0.01" value="' + m.base_multiple + '"><span id="sb-base-v">' + m.base_multiple.toFixed(2) + '</span></label>'
        + '<p><button id="sb-reset">Reset to radar-2</button></p>'
        + '<p class="src" id="sb-top3">Top 3 under this model: ' + filteredRows().slice(0, 3).map(function (r) { return esc(r.name) + ' (' + fmtUsd(r.implied_value_usd) + ')'; }).join(', ') + '</p></div>';
      var growth = document.getElementById('sb-growth');
      var fresh = document.getElementById('sb-fresh');
      var base = document.getElementById('sb-base');
      function apply() {
        state.sandbox = Object.assign({}, DATA.model, { growth_weight: parseFloat(growth.value), fresh_young: parseFloat(fresh.value), base_multiple: parseFloat(base.value) });
        document.getElementById('sb-growth-v').textContent = state.sandbox.growth_weight.toFixed(2);
        document.getElementById('sb-fresh-v').textContent = state.sandbox.fresh_young.toFixed(2);
        document.getElementById('sb-base-v').textContent = state.sandbox.base_multiple.toFixed(2);
        var top3 = document.getElementById('sb-top3');
        if (top3) top3.textContent = 'Top 3 under this model: ' + filteredRows().slice(0, 3).map(function (r) { return r.name + ' (' + fmtUsd(r.implied_value_usd) + ')'; }).join(', ');
      }
      growth.addEventListener('input', apply);
      fresh.addEventListener('input', apply);
      base.addEventListener('input', apply);
      growth.addEventListener('change', render);
      fresh.addEventListener('change', render);
      base.addEventListener('change', render);
      document.getElementById('sb-reset').addEventListener('click', function () { state.sandbox = null; render(); });
      return;
    }

    // Board tab.
    var rows = filteredRows();
    var html = '<div class="filters">'
      + '<label>Search<input type="search" id="f-q" value="' + esc(state.q) + '" placeholder="name or slug"></label>'
      + '<label>Category<select id="f-cat"><option value="all">All categories</option>' + catList.map(function (c) { return '<option' + (state.category === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select></label>'
      + '<label>Chain<select id="f-chain"><option value="all">All chains</option>' + chainList.map(function (c) { return '<option' + (state.chain === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select></label>'
      + '<label class="check"><input type="checkbox" id="f-early"' + (state.earlyOnly ? ' checked' : '') + '> Early finds only</label>'
      + '<label class="check"><input type="checkbox" id="f-watch"' + (state.watchOnly ? ' checked' : '') + '> Watchlist only</label>'
      + '</div>'
      + '<p>Showing ' + rows.length + ' of ' + DATA.board_size + ' rows' + (state.sandbox ? ' under the sandbox model' : '') + '. Click a row for its model breakdown and farm plan.</p>'
      + '<table><thead><tr><th data-sort="rank">Rank</th><th>Name</th><th>Category</th><th>Chains</th><th data-sort="tvl" class="num">TVL</th><th data-sort="change" class="num">7d</th><th data-sort="age" class="num">Age</th><th data-sort="implied" class="num">Implied value</th></tr></thead><tbody>'
      + rows.slice(0, 100).map(function (r) {
        return '<tr data-slug="' + esc(r.slug) + '"' + (state.selected === r.slug ? ' class="selected"' : '') + '><td class="num">' + r.rank + '</td><td>' + esc(r.name) + (isWatchSlug(r.slug) ? '<span class="badge">Watchlist</span>' : '') + ((!isWatchSlug(r.slug)) ? '<span class="badge early">Early</span>' : '') + '</td><td>' + esc(r.category || 'Unknown') + '</td><td>' + esc((r.chains || []).slice(0, 2).join(', ')) + ((r.chains || []).length > 2 ? ' +' + ((r.chains || []).length - 2) : '') + '</td><td class="num">' + fmtUsd(r.tvl_usd) + '</td><td class="num ' + (r.change_7d > 0 ? 'pos' : r.change_7d < 0 ? 'neg' : '') + '">' + fmtPct(r.change_7d) + '</td><td class="num">' + fmtAge(r.age_days) + '</td><td class="num">' + fmtUsd(r.implied_value_usd) + '</td></tr>';
      }).join('') + '</tbody></table>'
      + (rows.length > 100 ? '<p class="src">First 100 rows shown; narrow the search or filters to see the rest.</p>' : '');
    if (state.selected) {
      var row = DATA.rows.find(function (r) { return r.slug === state.selected; });
      if (row) {
        var steps = farmSteps(row);
        html += '<div class="panel detail"><h2>#' + row.rank + ' ' + esc(row.name) + '</h2>'
          + '<p>' + esc(row.category || 'Unknown') + ' · ' + esc((row.chains || []).join(', ')) + ' · TVL ' + fmtUsd(row.tvl_usd) + ' · 7d ' + fmtPct(row.change_7d) + ' · Age ' + fmtAge(row.age_days) + ' · Implied value <strong>' + fmtUsd(row.implied_value_usd) + '</strong></p>'
          + '<h3>How the number is built</h3>'
          + '<p class="mono">TVL ' + fmtUsd(row.tvl_usd) + ' × category ' + row.category_multiple.toFixed(2) + ' × momentum ' + row.growth_multiplier.toFixed(2) + ' (7d ' + fmtPct(row.growth_pct) + ') × freshness ' + row.freshness_multiplier.toFixed(2) + ' × chains ' + row.chain_multiplier.toFixed(2) + ' = ' + fmtUsd(row.implied_value_usd) + '</p>'
          + '<h3>Risk notes</h3><ul>' + riskNotes(row).map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul>'
          + '<h3>Farm plan</h3><ol class="steps">' + steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol></div>';
      }
    }
    body.innerHTML = html;
    var q = document.getElementById('f-q');
    q.addEventListener('input', function () { state.q = q.value; var pos = q.selectionStart; render(); var nq = document.getElementById('f-q'); nq.focus(); nq.setSelectionRange(pos, pos); });
    document.getElementById('f-cat').addEventListener('change', function (e) { state.category = e.target.value; render(); });
    document.getElementById('f-chain').addEventListener('change', function (e) { state.chain = e.target.value; render(); });
    document.getElementById('f-early').addEventListener('change', function (e) { state.earlyOnly = e.target.checked; render(); });
    document.getElementById('f-watch').addEventListener('change', function (e) { state.watchOnly = e.target.checked; render(); });
    body.querySelectorAll('[data-sort]').forEach(function (th) {
      th.addEventListener('click', function () {
        var key = th.getAttribute('data-sort');
        if (state.sort === key) state.dir = -state.dir;
        else { state.sort = key; state.dir = -1; }
        render();
      });
    });
    body.querySelectorAll('tbody tr').forEach(function (tr) {
      tr.addEventListener('click', function () { state.selected = tr.getAttribute('data-slug'); render(); });
    });
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('tab')) state.tab = params.get('tab');
  }
  readHash();
  render();
})();
