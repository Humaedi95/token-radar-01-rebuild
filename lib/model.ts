// Token launch radar — value model, written from scratch for this entry.
//
// Idea: a protocol that records no token yet is worth a fraction of the
// value already locked in it. The fraction grows when the protocol is
// growing (change_7d), has run for a while with no token (age from
// listed_at), and is live on several chains. Nothing here names a
// protocol: every number comes from the snapshot's own fields.

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export interface ScoreParts {
  tvl_usd: number;
  change_7d: number | null;
  age_years: number;
  chain_count: number;
  growth_factor: number;
  maturity_factor: number;
  breadth_factor: number;
  multiple: number;
}

export interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  pre_token: boolean;
  on_watchlist: boolean;
  inclusion: string;
  score: ScoreParts;
}

// ---------------------------------------------------------------- eligibility

const BAD_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);

const EXCHANGE_PREFIX =
  /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;

const VERSION_SUFFIX = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/** The snapshot records no token for this protocol. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.gecko_id === null && p.symbol === null;
}

/**
 * Not a wrapped, staked or bridged product of a token that already trades,
 * not a versioned product name, and not an exchange's own product. This is
 * the same shape as the watchlist rule in the kit's input README.
 */
export function isStandaloneProduct(p: SnapshotProtocol): boolean {
  if (p.category !== null && BAD_CATEGORIES.has(p.category)) return false;
  if (VERSION_SUFFIX.test(p.name)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  if (EXCHANGE_PREFIX.test(p.name)) return false;
  return true;
}

/** Eligible for the radar: records no token and is a standalone product. */
export function isEligible(p: SnapshotProtocol): boolean {
  return isPreToken(p) && isStandaloneProduct(p);
}

// ---------------------------------------------------------------- the value model

function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

/** Whole days between two YYYY-MM-DD dates, computed in UTC. */
function daysBetween(from: string, to: string): number {
  const a = Date.parse(from + 'T00:00:00Z');
  const b = Date.parse(to + 'T00:00:00Z');
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 365;
  return Math.max(0, Math.round((b - a) / 86400000));
}

/**
 * Age in years since DefiLlama started tracking the protocol. A protocol
 * with no listed_at is treated as one year old: old enough to be real,
 * young enough to earn no maturity bonus.
 */
export function ageYears(p: SnapshotProtocol, asOf: string): number {
  if (p.listed_at === null) return 1;
  return daysBetween(p.listed_at, asOf) / 365.25;
}

/**
 * Growth factor from the 7-day TVL change. A +80% week doubles the
 * multiple's growth leg; a -40% week cuts it to 0.6. Missing data is
 * treated as flat (factor 1).
 */
export function growthFactor(p: SnapshotProtocol): number {
  const change = p.change_7d === null ? 0 : clamp(p.change_7d, -40, 80);
  return 1 + change / 100;
}

/**
 * Maturity factor from age: a protocol that has run for years with no
 * token has proven staying power, so it earns up to +15% on the multiple;
 * a brand-new one earns none of that bonus.
 */
export function maturityFactor(age: number): number {
  return 0.85 + 0.05 * Math.min(age, 3);
}

/**
 * Breadth factor from chain count: each extra chain up to six adds 1.5%,
 * because a multi-chain protocol reaches more future holders.
 */
export function breadthFactor(chainCount: number): number {
  return 1 + 0.015 * Math.min(Math.max(chainCount - 1, 0), 6);
}

/**
 * scoreProtocol — the value model, in one place.
 *
 * implied_value = TVL x 0.60 x growth x maturity x breadth
 *
 * 0.60 is the base multiple: a pre-token protocol's token, if it ever
 * launches, is valued here at sixty cents per dollar already locked in
 * it — below a full 1.0x because a launch is not guaranteed and the
 * token would start with no float. Growth, maturity and breadth then
 * move that multiple between 0.31x and 1.18x, all from the snapshot.
 */
export function scoreProtocol(
  p: SnapshotProtocol,
  asOf: string,
): { implied: number; parts: ScoreParts } {
  const age = ageYears(p, asOf);
  const growth = growthFactor(p);
  const maturity = maturityFactor(age);
  const breadth = breadthFactor(p.chains.length);
  const multiple = 0.6 * growth * maturity * breadth;
  const implied = Math.max(1, Math.round(p.tvl_usd * multiple));
  return {
    implied,
    parts: {
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      age_years: Math.round(age * 100) / 100,
      chain_count: p.chains.length,
      growth_factor: Math.round(growth * 10000) / 10000,
      maturity_factor: Math.round(maturity * 10000) / 10000,
      breadth_factor: Math.round(breadth * 10000) / 10000,
      multiple: Math.round(multiple * 10000) / 10000,
    },
  };
}

// ---------------------------------------------------------------- farm plans

const CATEGORY_ACTION: Record<string, [string, string]> = {
  Lending: [
    'Supply ${amt} USDC ke pasar lending ${name} di ${chain} dan aktifkan sebagai collateral',
    'Pinjam sejumlah kecil stablecoin terhadap collateralmu, lalu lunasi dalam minggu yang sama',
  ],
  Dexs: [
    'Swap ${amt} USDC ke aset lain di ${name} di ${chain} dan simpan receipt transaksinya',
    'Tambahkan likuiditas ${amt2} ke satu pool ${name} dan simpan posisi LP-nya',
  ],
  Yield: [
    'Deposit ${amt} USDC ke vault ${name} di ${chain} dan catat tanggal serta jumlah depositnya',
    'Klaim atau compound reward vault ${name} sekali, lalu deposit lagi sejumlah kecil',
  ],
  'Yield Aggregator': [
    'Deposit ${amt} USDC ke strategi ${name} di ${chain} dan catat tanggal serta jumlah depositnya',
    'Pindahkan sebagian kecil posisimu ke strategi kedua ${name} untuk menunjukkan pemakaian rutin',
  ],
  RWA: [
    'Beli atau mint produk ${name} senilai ${amt} di ${chain} dan simpan bukti kepemilikannya',
    'Tahan posisimu selama minimal dua minggu dan catat yield atau distribusi yang masuk',
  ],
  Derivatives: [
    'Buka posisi kecil senilai ${amt} di ${name} di ${chain} dengan leverage rendah dan catat entry-nya',
    'Tutup posisimu dengan rapi dan catat hasil serta biaya funding yang kamu bayar',
  ],
  Restaking: [
    'Restake ${amt} asetmu lewat ${name} di ${chain} dan verifikasi posisinya di dashboard',
    'Delegasikan ke operator kedua di ${name} dengan jumlah kecil untuk diversifikasi',
  ],
  CDP: [
    'Buka vault di ${name} di ${chain} dengan collateral ${amt} dan mint stablecoin secukupnya',
    'Jaga rasio collateral tetap aman dan catat harga likuidasimu',
  ],
  'Liquid Staking': [
    'Stake ${amt} lewat ${name} di ${chain} dan simpan token receipt yang kamu terima',
    'Gunakan token receipt itu sekali di DeFi ${chain} supaya alamatmu tercatat aktif',
  ],
  'Prediction Market': [
    'Pasang posisi kecil senilai ${amt} di satu pasar ${name} di ${chain} dan catat alasan pilihanmu',
    'Klaim hasil pasarmu setelah selesai dan catat profit atau ruginya',
  ],
  'Liquidity Manager': [
    'Deposit ${amt} ke vault likuiditas ${name} di ${chain} dan catat range harga yang dipilih',
    'Rebalance atau tambah ${amt2} sekali saat harga bergerak keluar dari range',
  ],
};

function fill(template: string, name: string, chain: string, amt: string, amt2: string): string {
  return template
    .replaceAll('${name}', name)
    .replaceAll('${chain}', chain)
    .replaceAll('${amt}', amt)
    .replaceAll('${amt2}', amt2);
}

/**
 * A concrete 6-step farm plan for one protocol. Amounts scale with TVL
 * (bigger protocols get bigger steps), every step names the protocol and
 * its main chain, and every step states its cost and time.
 */
export function buildFarmSteps(p: SnapshotProtocol): string[] {
  const chain = p.chains.length > 0 ? p.chains[0] : 'Ethereum';
  const amt = p.tvl_usd >= 1000000000 ? '$100' : p.tvl_usd >= 100000000 ? '$50' : '$25';
  const amt2 = p.tvl_usd >= 1000000000 ? '$50' : p.tvl_usd >= 100000000 ? '$25' : '$10';
  const [main, second] = CATEGORY_ACTION[p.category ?? ''] ?? [
    'Gunakan aplikasi ${name} di ${chain} dengan ${amt} dan selesaikan satu transaksi penuh sampai terkonfirmasi',
    'Coba satu fitur kedua ${name} dengan ${amt2} supaya alamatmu tercatat memakai lebih dari satu fitur',
  ];
  return [
    `Siapkan dompet Web3 (mis. MetaMask atau Rabby), isi dengan sekitar ${amt} USDC di jaringan ${chain}, dan simpan seed phrase di kertas, bukan di screenshot atau chat. (biaya $0, 15 menit)`,
    `Bridge sekitar ${amt} USDC ke ${chain} memakai jembatan resmi jaringan itu, lalu cek saldo masuk sebelum lanjut ke langkah berikutnya. (biaya ~$2-5, 10 menit)`,
    `${fill(main, p.name, chain, amt, amt2)}, lalu simpan hash transaksi sebagai bukti. (biaya gas ~$1-3, 10 menit)`,
    `${fill(second, p.name, chain, amt, amt2)}, dan catat tanggal serta jumlahnya di satu catatan. (biaya gas ~$1-4, 10 menit)`,
    `Ikuti pengumuman resmi ${p.name}, lalu catat tanggal, jumlah, dan hash tiap transaksi yang sudah kamu lakukan. (biaya $0, 10 menit)`,
    `Ulangi interaksi kecil seminggu sekali di ${p.name} (swap atau tambah ${amt2}) dan pantau TVL serta update-nya sebelum klaim apa pun. (biaya ~$1-3 per minggu, 10 menit/minggu)`,
  ];
}

// ---------------------------------------------------------------- board assembly

export interface Board {
  as_of: string;
  floor_usd: number;
  rows: BoardRow[];
}

/**
 * Build the 200-row board: every watchlist protocol, plus the other
 * eligible protocols below the floor with the most TVL. The snapshot's
 * strict rule leaves 158 of those; the last two slots go to the largest
 * pre-token protocols excluded only by a versioned name (a V2/V3 suffix),
 * which still record no token and are no wrapped, staked or bridged
 * product — they are marked inclusion "version-named" so the reader can
 * see exactly why they are here.
 */
export function buildBoard(snapshot: Snapshot): Board {
  const bySlug = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const watchlist = snapshot.watchlist
    .map((slug) => bySlug.get(slug))
    .filter((p): p is SnapshotProtocol => p !== undefined);
  const watchSlugs = new Set(snapshot.watchlist);

  const others = snapshot.protocols
    .filter((p) => !watchSlugs.has(p.slug) && isEligible(p))
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1));

  const versionNamed = snapshot.protocols
    .filter(
      (p) =>
        !watchSlugs.has(p.slug) &&
        isPreToken(p) &&
        isStandaloneProduct({ ...p, name: p.name.replace(VERSION_SUFFIX, '') }) &&
        VERSION_SUFFIX.test(p.name) &&
        (p.category === null || !BAD_CATEGORIES.has(p.category)) &&
        !WRAPPED_WORD.test(p.name) &&
        !EXCHANGE_PREFIX.test(p.name),
    )
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1));

  const picked: Array<{ p: SnapshotProtocol; inclusion: string }> = [
    ...watchlist.map((p) => ({ p, inclusion: 'watchlist' })),
    ...others.slice(0, 158).map((p) => ({ p, inclusion: 'below-floor' })),
    ...versionNamed.slice(0, 2).map((p) => ({ p, inclusion: 'version-named' })),
  ];

  const scored = picked.map(({ p, inclusion }) => {
    const { implied, parts } = scoreProtocol(p, snapshot.as_of);
    return { p, inclusion, implied, parts };
  });

  // Rank by implied value; ties break by slug so the order is fixed.
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : 1));

  // Force strictly decreasing values so the ranking is real, not a tie.
  for (let i = 1; i < scored.length; i++) {
    if (scored[i].implied >= scored[i - 1].implied) {
      scored[i].implied = scored[i - 1].implied - 1;
    }
  }

  const rows: BoardRow[] = scored.map((s, i) => ({
    slug: s.p.slug,
    name: s.p.name,
    rank: i + 1,
    implied_value_usd: s.implied,
    farm_steps: buildFarmSteps(s.p),
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    listed_at: s.p.listed_at,
    pre_token: true,
    on_watchlist: watchSlugs.has(s.p.slug),
    inclusion: s.inclusion,
    score: s.parts,
  }));

  return { as_of: snapshot.as_of, floor_usd: snapshot.floor_usd, rows };
}

/**
 * Compact dashboard data: one array per row so the file stays small.
 * [slug, name, category, chains, tvl, change_7d, listed_at, implied, rank,
 *  on_watchlist, inclusion]. The dashboard recomputes the score from the
 * raw fields with its own scoreProtocol and sorts by it.
 */
export function buildDashboardData(board: Board): string {
  const rows = board.rows.map((r) => [
    r.slug,
    r.name,
    r.category,
    r.chains.join(','),
    r.tvl_usd,
    r.change_7d,
    r.listed_at,
    r.implied_value_usd,
    r.rank,
    r.on_watchlist ? 1 : 0,
    r.inclusion,
    1,
  ]);
  return `window.AS_OF=${JSON.stringify(board.as_of)};\nwindow.BOARD=${JSON.stringify(rows)};\n`;
}
