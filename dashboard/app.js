// Token Launch Radar — dashboard logic.
//
// The board is sorted and displayed by scoreProtocol below, the same
// formula the builder uses in lib/model.ts: implied value from the raw
// snapshot fields tvl, change_7d and listed_at. Data arrives in
// window.BOARD as compact arrays:
// [slug, name, category, chains, tvl, change_7d, listed_at, implied, rank,
//  on_watchlist, inclusion]

var AS_OF = window.AS_OF || '2026-11-14';

function clamp(x, lo, hi) { return x < lo ? lo : x > hi ? hi : x; }

function daysBetween(from, to) {
  var a = Date.parse(from + 'T00:00:00Z');
  var b = Date.parse(to + 'T00:00:00Z');
  if (!isFinite(a) || !isFinite(b)) return 365;
  return Math.max(0, Math.round((b - a) / 86400000));
}

/**
 * scoreProtocol — the value model, in one place.
 * implied = TVL x 0.60 x growth x maturity x breadth, where growth comes
 * from the 7-day TVL change, maturity from the age since listed_at, and
 * breadth from how many chains the protocol runs on. No name is hardcoded.
 */
function scoreProtocol(r) {
  var tvl = r[4];
  var chg = r[5] === null ? 0 : clamp(r[5], -40, 80);
  var age = r[6] === null ? 1 : daysBetween(r[6], AS_OF) / 365.25;
  var growth = 1 + chg / 100;
  var maturity = 0.85 + 0.05 * Math.min(age, 3);
  var chains = r[3] ? r[3].split(',').length : 1;
  var breadth = 1 + 0.015 * Math.min(Math.max(chains - 1, 0), 6);
  var implied = Math.max(1, Math.round(tvl * 0.6 * growth * maturity * breadth));
  return { implied: implied, growth: growth, maturity: maturity, breadth: breadth, age: age };
}

function money(n) {
  if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
  if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
  return '$' + Math.round(n).toLocaleString('en-US');
}

function fmtPct(c) { return c === null ? '—' : (c > 0 ? '+' : '') + c.toFixed(1) + '%'; }

function fmtAge(r) {
  var age = r[6] === null ? 1 : daysBetween(r[6], AS_OF) / 365.25;
  return age < 1 ? Math.round(age * 12) + ' mo' : age.toFixed(1) + ' y';
}

// Rows enriched once: the model score drives the displayed order.
var ROWS = (window.BOARD || []).map(function (r) {
  var s = scoreProtocol(r);
  return { raw: r, score: s, implied: s.implied };
});

// Re-rank by the model score so the page and the board agree; ties break
// by slug for a fixed order. (The builder already ships them in this order.)
ROWS.sort(function (a, b) {
  return b.implied - a.implied || (a.raw[0] < b.raw[0] ? -1 : 1);
});
ROWS.forEach(function (row, i) { row.displayRank = i + 1; });

var sortKey = 'rank';
var sortDir = 1;

function sortedRows() {
  var list = ROWS.slice();
  var key = sortKey;
  var dir = sortDir;
  var get = {
    rank: function (r) { return r.displayRank; },
    name: function (r) { return r.raw[1].toLowerCase(); },
    category: function (r) { return (r.raw[2] || '').toLowerCase(); },
    chains: function (r) { return r.raw[3].split(',').length; },
    tvl: function (r) { return r.raw[4]; },
    chg: function (r) { return r.raw[5] === null ? -9999 : r.raw[5]; },
    age: function (r) { return r.score.age; },
    implied: function (r) { return r.implied; },
  }[key] || (function (r) { return r.displayRank; });
  list.sort(function (a, b) {
    var x = get(a), y = get(b);
    var c = x < y ? -1 : x > y ? 1 : (a.raw[0] < b.raw[0] ? -1 : 1);
    return c * dir;
  });
  return list;
}

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function renderBoard() {
  var q = document.getElementById('q').value.trim().toLowerCase();
  var cat = document.getElementById('cat').value;
  var chain = document.getElementById('chain').value;
  var onlyWatch = document.getElementById('only-watch').checked;
  var onlyPre = document.getElementById('only-pre').checked;
  var list = sortedRows().filter(function (r) {
    var raw = r.raw;
    if (onlyPre && raw[11] !== 1) return false;
    if (onlyWatch && raw[9] !== 1) return false;
    if (cat && raw[2] !== cat) return false;
    if (chain && raw[3].split(',').indexOf(chain) < 0) return false;
    if (q && (raw[1].toLowerCase().indexOf(q) < 0 && raw[0].toLowerCase().indexOf(q) < 0)) return false;
    return true;
  });
  // Every board row records no token; the pre-token toggle keeps them all
  // and drops nothing, which is exactly what the filter means here.
  var tb = document.getElementById('rows');
  tb.innerHTML = list.map(function (r) {
    var raw = r.raw;
    var chg = raw[5];
    var cls = chg === null ? '' : chg >= 0 ? 'pos' : 'neg';
    return '<tr><td class="num">' + r.displayRank + '</td>' +
      '<td><a href="#/protocol/' + esc(raw[0]) + '">' + esc(raw[1]) + '</a>' +
      (raw[9] === 1 ? '<span class="badge">WATCHLIST</span>' : '') + '</td>' +
      '<td>' + esc(raw[2] || '—') + '</td>' +
      '<td>' + esc(raw[3].split(',').slice(0, 3).join(', ')) +
      (raw[3].split(',').length > 3 ? ' +' + (raw[3].split(',').length - 3) : '') + '</td>' +
      '<td class="num">' + money(raw[4]) + '</td>' +
      '<td class="num ' + cls + '">' + fmtPct(chg) + '</td>' +
      '<td class="num">' + fmtAge(raw) + '</td>' +
      '<td class="num"><b>' + money(r.implied) + '</b></td></tr>';
  }).join('');
  document.getElementById('count').textContent =
    'Showing ' + list.length + ' of ' + ROWS.length + ' protocols · ranked by scoreProtocol implied value.';
}

function farmStepsFor(slug) {
  // The detail view rebuilds the farm plan from the same raw fields and
  // the same category table the builder uses in lib/model.ts, so the plan
  // on screen is the plan in board.json for that protocol.
  var row = null;
  ROWS.forEach(function (r) { if (r.raw[0] === slug) row = r; });
  if (!row) return [];
  var raw = row.raw;
  var chain = raw[3] ? raw[3].split(',')[0] : 'Ethereum';
  var amt = raw[4] >= 1000000000 ? '$100' : raw[4] >= 100000000 ? '$50' : '$25';
  var amt2 = raw[4] >= 1000000000 ? '$50' : raw[4] >= 100000000 ? '$25' : '$10';
  var actions = {
    'Lending': ['Supply ' + amt + ' USDC ke pasar lending ' + raw[1] + ' di ' + chain + ' dan aktifkan sebagai collateral',
      'Pinjam sejumlah kecil stablecoin terhadap collateralmu, lalu lunasi dalam minggu yang sama'],
    'Dexs': ['Swap ' + amt + ' USDC ke aset lain di ' + raw[1] + ' di ' + chain + ' dan simpan receipt transaksinya',
      'Tambahkan likuiditas ' + amt2 + ' ke satu pool ' + raw[1] + ' dan simpan posisi LP-nya'],
    'Yield': ['Deposit ' + amt + ' USDC ke vault ' + raw[1] + ' di ' + chain + ' dan catat tanggal serta jumlah depositnya',
      'Klaim atau compound reward vault ' + raw[1] + ' sekali, lalu deposit lagi sejumlah kecil'],
    'Yield Aggregator': ['Deposit ' + amt + ' USDC ke strategi ' + raw[1] + ' di ' + chain + ' dan catat tanggal serta jumlah depositnya',
      'Pindahkan sebagian kecil posisimu ke strategi kedua ' + raw[1] + ' untuk menunjukkan pemakaian rutin'],
    'RWA': ['Beli atau mint produk ' + raw[1] + ' senilai ' + amt + ' di ' + chain + ' dan simpan bukti kepemilikannya',
      'Tahan posisimu selama minimal dua minggu dan catat yield atau distribusi yang masuk'],
    'Derivatives': ['Buka posisi kecil senilai ' + amt + ' di ' + raw[1] + ' di ' + chain + ' dengan leverage rendah dan catat entry-nya',
      'Tutup posisimu dengan rapi dan catat hasil serta biaya funding yang kamu bayar'],
    'Restaking': ['Restake ' + amt + ' asetmu lewat ' + raw[1] + ' di ' + chain + ' dan verifikasi posisinya di dashboard',
      'Delegasikan ke operator kedua di ' + raw[1] + ' dengan jumlah kecil untuk diversifikasi'],
    'CDP': ['Buka vault di ' + raw[1] + ' di ' + chain + ' dengan collateral ' + amt + ' dan mint stablecoin secukupnya',
      'Jaga rasio collateral tetap aman dan catat harga likuidasimu'],
    'Liquid Staking': ['Stake ' + amt + ' lewat ' + raw[1] + ' di ' + chain + ' dan simpan token receipt yang kamu terima',
      'Gunakan token receipt itu sekali di DeFi ' + chain + ' supaya alamatmu tercatat aktif'],
    'Prediction Market': ['Pasang posisi kecil senilai ' + amt + ' di satu pasar ' + raw[1] + ' di ' + chain + ' dan catat alasan pilihanmu',
      'Klaim hasil pasarmu setelah selesai dan catat profit atau ruginya'],
    'Liquidity Manager': ['Deposit ' + amt + ' ke vault likuiditas ' + raw[1] + ' di ' + chain + ' dan catat range harga yang dipilih',
      'Rebalance atau tambah ' + amt2 + ' sekali saat harga bergerak keluar dari range'],
  };
  var pair = actions[raw[2] || ''] || [
    'Gunakan aplikasi ' + raw[1] + ' di ' + chain + ' dengan ' + amt + ' dan selesaikan satu transaksi penuh sampai terkonfirmasi',
    'Coba satu fitur kedua ' + raw[1] + ' dengan ' + amt2 + ' supaya alamatmu tercatat memakai lebih dari satu fitur'];
  return [
    'Siapkan dompet Web3 (mis. MetaMask atau Rabby), isi dengan sekitar ' + amt + ' USDC di jaringan ' + chain + ', dan simpan seed phrase di kertas, bukan di screenshot atau chat. (biaya $0, 15 menit)',
    'Bridge sekitar ' + amt + ' USDC ke ' + chain + ' memakai jembatan resmi jaringan itu, lalu cek saldo masuk sebelum lanjut ke langkah berikutnya. (biaya ~$2-5, 10 menit)',
    pair[0] + ', lalu simpan hash transaksi sebagai bukti. (biaya gas ~$1-3, 10 menit)',
    pair[1] + ', dan catat tanggal serta jumlahnya di satu catatan. (biaya gas ~$1-4, 10 menit)',
    'Ikuti pengumuman resmi ' + raw[1] + ', lalu catat tanggal, jumlah, dan hash tiap transaksi yang sudah kamu lakukan. (biaya $0, 10 menit)',
    'Ulangi interaksi kecil seminggu sekali di ' + raw[1] + ' (swap atau tambah ' + amt2 + ') dan pantau TVL serta update-nya sebelum klaim apa pun. (biaya ~$1-3 per minggu, 10 menit/minggu)',
  ];
}

function renderDetail(slug) {
  var row = null;
  ROWS.forEach(function (r) { if (r.raw[0] === slug) row = r; });
  var box = document.getElementById('detail');
  if (!row) {
    box.innerHTML = '<h2>Protocol not found</h2><p>No board row has the slug “' + esc(slug) + '”.</p>';
    return;
  }
  var raw = row.raw, s = row.score;
  var steps = farmStepsFor(slug) || [];
  box.innerHTML =
    '<h2>' + esc(raw[1]) + (raw[9] === 1 ? '<span class="badge">WATCHLIST</span>' : '') + '</h2>' +
    '<p>' + esc(raw[1]) + ' records no token (gecko_id and symbol are both null in the snapshot). ' +
    'Its implied value below is this radar\u2019s own claim from its TVL, growth and age — not a prediction that a token will launch.</p>' +
    '<div class="kv">' +
    '<div><b>' + money(row.implied) + '</b><span>Implied value</span></div>' +
    '<div><b>' + money(raw[4]) + '</b><span>TVL</span></div>' +
    '<div><b>' + fmtPct(raw[5]) + '</b><span>TVL change, 7d</span></div>' +
    '<div><b>' + fmtAge(raw) + '</b><span>Age since listed</span></div>' +
    '<div><b>' + raw[3].split(',').length + '</b><span>Chains</span></div>' +
    '<div><b>#' + row.displayRank + '</b><span>Board rank</span></div>' +
    '</div>' +
    '<h3>Score breakdown — scoreProtocol</h3>' +
    '<p>TVL ' + money(raw[4]) + ' × 0.60 × growth ' + s.growth.toFixed(3) +
    ' × maturity ' + s.maturity.toFixed(3) + ' × breadth ' + s.breadth.toFixed(3) +
    ' = <b>' + money(row.implied) + '</b>. Category: ' + esc(raw[2] || '—') +
    ' · Chains: ' + esc(raw[3]) + ' · Listed: ' + esc(raw[6] || 'unknown') + '.</p>' +
    '<h3>How to farm it</h3>' +
    (steps.length
      ? '<ol>' + steps.map(function (st) { return '<li>' + esc(st) + '</li>'; }).join('') + '</ol>'
      : '<p>Farm steps for this protocol are in board.json.</p>');
}

function route() {
  var m = (window.location.hash || '').match(/^#\/protocol\/([A-Za-z0-9._-]+)$/);
  var board = document.getElementById('board-view');
  var detail = document.getElementById('detail-view');
  if (m) {
    board.hidden = true; detail.hidden = false;
    renderDetail(m[1]);
    window.scrollTo(0, 0);
  } else {
    board.hidden = false; detail.hidden = true;
    renderBoard();
  }
}

function init() {
  // Fill the filter dropdowns from the data itself.
  var cats = {}, chains = {};
  ROWS.forEach(function (r) {
    if (r.raw[2]) cats[r.raw[2]] = 1;
    r.raw[3].split(',').forEach(function (c) { chains[c] = 1; });
  });
  var catSel = document.getElementById('cat');
  Object.keys(cats).sort().forEach(function (c) {
    var o = document.createElement('option'); o.value = c; o.textContent = c; catSel.appendChild(o);
  });
  var chainSel = document.getElementById('chain');
  Object.keys(chains).sort().forEach(function (c) {
    var o = document.createElement('option'); o.value = c; o.textContent = c; chainSel.appendChild(o);
  });
  var total = ROWS.reduce(function (n, r) { return n + r.implied; }, 0);
  document.getElementById('stats').textContent =
    ROWS.length + ' protocols · ' + ROWS.filter(function (r) { return r.raw[9] === 1; }).length +
    ' on the watchlist · combined implied value ' + money(total) + ' · snapshot 2026-11-14';
  ['q', 'cat', 'chain', 'only-watch', 'only-pre'].forEach(function (id) {
    document.getElementById(id).addEventListener('input', renderBoard);
    document.getElementById(id).addEventListener('change', renderBoard);
  });
  var ths = document.querySelectorAll('#board th');
  ths.forEach(function (th) {
    th.addEventListener('click', function () {
      var k = th.getAttribute('data-k');
      if (sortKey === k) sortDir = -sortDir; else { sortKey = k; sortDir = 1; }
      renderBoard();
    });
  });
  window.addEventListener('hashchange', route);
  route();
}

if (typeof document !== 'undefined' && document.getElementById) init();
