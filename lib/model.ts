// Token Radar 2's model: one DefiLlama snapshot in, one ranked board of pre-token protocols out.
//
// A protocol is pre-token when its snapshot record carries no market cap, no CoinGecko id and no
// symbol. The watchlist is the floor of the board, never its ceiling: the radar also adds the largest
// early pre-token protocols under the watchlist's TVL floor. Protocols whose token already trades are
// set aside and shown at the market's own market cap; they never enter the ranked board.
//
// The claim on each row is "what a token would be worth today if this protocol issued one", and it is
// a product of the snapshot's own numbers and its category field:
//
//   implied = round( tvl_usd x SECTOR x GROWTH x WINDOW )
//
//   SECTOR  A category multiple: RWA and chains at the top, bridges at the bottom, matched on
//           lowercased substrings of the category string with a general-DeFi default. No name of a
//           protocol ever appears in the tables below.
//   GROWTH  change_7d, asymmetric on purpose: in this snapshot growth is scarce, so a gain is
//           rewarded at 1.2x its rate and a loss is charged at 0.5x, capped at +150% and -50%.
//   WINDOW  A hump over age_days, not a ramp. Young protocols are unproven; protocols that have run
//           for years without a token may never issue one. The peak sits between 270 and 540 days.
//
// Every constant is exported in MODEL and written into data.js, so the dashboard recomputes a row
// with the very same numbers it prints.

/** One protocol record from the sealed snapshot: exactly the ten fields it carries. */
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

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** One sector tier: the keywords it matches, its multiple, and why the market pays it. */
export interface SectorRule {
  key: string;
  label: string;
  keywords: string[];
  multiple: number;
  note: string;
}

/** One vertex of the piecewise-linear issuance-window hump. `at` is an age in days. */
export interface WindowStop {
  at: number;
  value: number;
}

/** The model's constants, serialized to data.js so the page and the board share one arithmetic. */
export interface ModelConstants {
  sector_rules: SectorRule[];
  sector_default: number;
  sector_default_label: string;
  sector_default_note: string;
  growth_up_weight: number;
  growth_down_weight: number;
  growth_up_cap: number;
  growth_down_cap: number;
  growth_unknown: number;
  window_stops: WindowStop[];
  unknown_age_days: number;
}

// Tiers are ordered: the first rule whose keyword appears in the lowercased category wins. That is
// why RWA precedes yield (for "yield-bearing"), trading precedes the DEX tier (for "leveraged
// farming"), and bridges precede chains (for "cross chain bridge").
export const MODEL: ModelConstants = {
  sector_rules: [
    {
      key: 'rwa',
      label: 'RWA & treasuries',
      keywords: ['rwa', 'real-world', 'real world', 'treasury', 'yield-bearing', 'yield bearing', 'tokenized', 'receivables'],
      multiple: 0.5,
      note: 'A new asset class with scarce supply; the market pays a premium for tokenized yield.',
    },
    {
      key: 'trading',
      label: 'Perps, options & basis',
      keywords: ['perpetual', 'derivative', 'basis trading', 'options', 'leveraged', 'synthetic'],
      multiple: 0.45,
      note: 'Leveraged trading throws off high fee income, and fee income is what token buyers price.',
    },
    {
      key: 'lending',
      label: 'Lending & CDP',
      keywords: ['lend', 'cdp', 'collateral', 'borrow'],
      multiple: 0.35,
      note: 'Steady credit fee income earns a middle-of-the-market multiple.',
    },
    {
      key: 'dex',
      label: 'DEX, yield & farms',
      keywords: ['dex', 'swap', 'yield', 'farm', 'liquidity', 'amm', 'index', 'marketplace'],
      multiple: 0.3,
      note: 'Swap and pool fees are competitive; the market values them near one-third of TVL.',
    },
    {
      key: 'curator',
      label: 'Curators & allocators',
      keywords: ['curator', 'allocator', 'vault', 'strategy', 'governance'],
      multiple: 0.4,
      note: 'The fee layer over other people’s capital is young and compounding.',
    },
    {
      key: 'staking',
      label: 'Staking & restaking',
      keywords: ['restak', 'staking', 'stake', 'lsd', 'lrt'],
      multiple: 0.2,
      note: 'Liquid-staking receipt tokens trade below the TVL they lock, so multiples stay low.',
    },
    {
      key: 'bridge',
      label: 'Bridges',
      keywords: ['bridge'],
      multiple: 0.15,
      note: 'Commoditised infrastructure with a thin take rate.',
    },
    {
      key: 'insurance',
      label: 'Insurance',
      keywords: ['insurance', 'cover'],
      multiple: 0.25,
      note: 'A small, niche market with infrequent demand.',
    },
    {
      key: 'chain',
      label: 'Chains & infra',
      keywords: ['chain', 'infra', 'l1', 'l2', 'rollup', 'modular'],
      multiple: 0.5,
      note: 'A base layer captures the economy built above it; infrastructure commands a premium.',
    },
    {
      key: 'payments',
      label: 'Payments & stables',
      keywords: ['payment', 'stable', 'card'],
      multiple: 0.3,
      note: 'Enormous payment flows, thin margins; a standard multiple.',
    },
  ],
  sector_default: 0.3,
  sector_default_label: 'General DeFi',
  sector_default_note: 'No sector keyword matched, so the protocol takes the house default multiple.',
  growth_up_weight: 1.2,
  growth_down_weight: 0.5,
  growth_up_cap: 150,
  growth_down_cap: -50,
  growth_unknown: 1,
  window_stops: [
    { at: 0, value: 0.55 },
    { at: 90, value: 0.6 },
    { at: 270, value: 0.85 },
    { at: 540, value: 1 },
    { at: 900, value: 0.85 },
    { at: 1500, value: 0.6 },
  ],
  unknown_age_days: 400,
};

/** The version the dashboard and the dossier quote. */
export const MODEL_VERSION = 'radar-2';

/** Early pre-token protocols below the watchlist floor that the board adds, largest TVL first. */
export const EARLY_ROWS = 160;

/** Live-token protocols the dashboard's Live token tab carries, by market cap. */
export const LIVE_ROWS = 24;

/** A farm step before it is flattened to the gate's one-string form. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One ranked row: the protocol, its implied value, the factors behind it and its farm plan. */
export interface BoardRow {
  rank: number;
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
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    sector_key: string;
    sector_label: string;
    sector_multiple: number;
    growth_pct: number | null;
    growth_multiplier: number;
    window_multiplier: number;
    window_age_days: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** A board row's compact form for data.js; the page rebuilds the farm plan from the same record. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  sector_label: string;
  sector_multiplier: number;
  growth_multiplier: number;
  window_multiplier: number;
}

/** A protocol that already trades: the board shows the market's value, never a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything data.js carries. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why a snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** Whole days from `listedAt` to `asOf`, clamped at zero; null when either date is unusable. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const end = Date.parse(`${asOf}T00:00:00Z`);
  const start = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(end) || !Number.isFinite(start)) return null;
  return Math.max(0, Math.floor((end - start) / DAY_MS));
}

/** The sector tier a category falls into, or the default tier when nothing matches. */
export function sectorFor(category: string | null, model: ModelConstants = MODEL): SectorRule {
  const c = (category ?? '').toLowerCase();
  if (c !== '') {
    for (const rule of model.sector_rules) {
      for (const keyword of rule.keywords) {
        if (c.includes(keyword)) return rule;
      }
    }
  }
  return {
    key: 'default',
    label: model.sector_default_label,
    keywords: [],
    multiple: model.sector_default,
    note: model.sector_default_note,
  };
}

/** The growth factor: missing growth is neutral, gains count 1.2x, losses 0.5x, both capped. */
export function growthFor(change: number | null, model: ModelConstants = MODEL): { pct: number | null; multiplier: number } {
  if (change === null) return { pct: null, multiplier: model.growth_unknown };
  if (change >= 0) {
    const pct = Math.min(change, model.growth_up_cap);
    return { pct, multiplier: 1 + (pct / 100) * model.growth_up_weight };
  }
  const pct = Math.max(change, model.growth_down_cap);
  return { pct, multiplier: 1 + (pct / 100) * model.growth_down_weight };
}

/** The issuance-window factor: linear between the stops, flat past the last one. */
export function windowFor(age: number | null, model: ModelConstants = MODEL): { multiplier: number; age: number } {
  const stops = model.window_stops;
  const effective = Math.max(0, age ?? model.unknown_age_days);
  const first = stops[0];
  if (first === undefined) return { multiplier: 1, age: effective };
  if (effective <= first.at) return { multiplier: first.value, age: effective };
  for (let i = 1; i < stops.length; i += 1) {
    const low = stops[i - 1]!;
    const high = stops[i]!;
    if (effective <= high.at) {
      const t = (effective - low.at) / (high.at - low.at);
      return { multiplier: low.value + (high.value - low.value) * t, age: effective };
    }
  }
  return { multiplier: stops[stops.length - 1]!.value, age: effective };
}

/** Everything one protocol scores under `model`. */
export interface Scored {
  implied: number;
  age: number | null;
  windowAge: number;
  sector: SectorRule;
  growthPct: number | null;
  growthMult: number;
  windowMult: number;
}

/** The implied value of a protocol under the four-factor model. */
export function impliedValue(protocol: SnapshotProtocol, asOf: string, model: ModelConstants = MODEL): Scored {
  const age = ageDays(asOf, protocol.listed_at);
  const sector = sectorFor(protocol.category, model);
  const growth = growthFor(protocol.change_7d, model);
  const window = windowFor(age, model);
  const raw = protocol.tvl_usd * sector.multiple * growth.multiplier * window.multiplier;
  const implied = Math.max(1, Math.round(raw));
  return {
    implied,
    age,
    windowAge: window.age,
    sector,
    growthPct: growth.pct,
    growthMult: growth.multiplier,
    windowMult: window.multiplier,
  };
}

/** DefiLlama's version-marker rule: a name that ends in a release is another protocol's pool. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether the record carries no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether the board may rank it: pre-token, not a CEX, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

/** The snapshot's protocols by slug. */
function slugIndex(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  const index = new Map<string, SnapshotProtocol>();
  for (const p of protocols) index.set(p.slug, p);
  return index;
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** One step as the gate's single string: action, cost and time, inside 20..600 characters. */
export function stepText(step: FarmStep): string {
  let text = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (text.length > 600) text = `${text.slice(0, 596)}...`;
  if (text.length < 20) text = `${text} Check the protocol's own page before acting.`;
  return text;
}

/** The chain a farm plan acts on: the protocol's first listed chain, or a neutral phrase. */
function farmChain(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** Capital for one farm position, scaled by the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to keep the position open, from the protocol's age. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 45;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** A gas tier and its dollar ranges. Ethereum and Bitcoin anchor the expensive tier; known fast
 *  chains and L2s anchor the cheap one; anything unrecognised takes the middle. */
interface GasTier {
  id: 'high' | 'mid' | 'low';
  action: string;
  weekly: string;
  exit: string;
}

const GAS_HIGH: GasTier = { id: 'high', action: '$6-12', weekly: '$5-9', exit: '$6-12' };
const GAS_MID: GasTier = { id: 'mid', action: '$2-5', weekly: '$1-3', exit: '$2-5' };
const GAS_LOW: GasTier = { id: 'low', action: '$0.50-2', weekly: '$0.50-1.50', exit: '$0.50-2' };

const PRICEY_CHAINS = new Set(['ethereum', 'bitcoin', 'binance', 'bnb']);
const CHEAP_CHAINS = new Set([
  'solana', 'monad', 'base', 'arbitrum', 'optimism', 'polygon', 'sui', 'aptos', 'linea', 'mantle',
  'sonic', 'plasma', 'hyperliquid l1', 'ink', 'scroll', 'blast', 'zksync', 'starknet', 'berachain',
  'avalanche', 'tron', 'stellar', 'algorand', 'ripple', 'world chain', 'robinhood chain', 'plume mainnet',
  'mezo', 'pharos', 'noble', 'bsquared', 'core', 'babylon genesis', 'zircuit', 'sophon', 'bittensor', 'flare',
]);

/** The gas tier for a protocol's chains: its first recognised chain decides. */
function gasFor(chains: string[]): GasTier {
  const lower = chains.map((c) => c.toLowerCase());
  for (const chain of lower) {
    if (PRICEY_CHAINS.has(chain)) return GAS_HIGH;
    if (CHEAP_CHAINS.has(chain)) return GAS_LOW;
  }
  return GAS_MID;
}

/** The category's main farm action, in words a farmer can follow. Category, chain and capital are
 *  the only inputs besides the protocol's own name, which is data rather than a special case. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  const has = (...words: string[]): boolean => words.some((w) => c.includes(w));
  if (has('perpetual', 'derivative', 'basis trading', 'options', 'leveraged', 'synthetic')) {
    return `Deposit $${capital} of USDC as margin on ${name} and place one small, fully collateralised position.`;
  }
  if (has('lend', 'cdp', 'collateral', 'borrow')) {
    return `Supply $${capital} of USDC to ${name} on ${chain}, then borrow a little against it and repay before the snapshot.`;
  }
  if (has('curator', 'allocator', 'vault', 'strategy', 'governance')) {
    return `Deposit $${capital} of USDC into a ${name} vault on ${chain} and keep the vault shares in the same wallet.`;
  }
  if (has('bridge')) {
    return `Bridge $${capital} of USDC to ${chain} through ${name} and use the funds in one of its listed apps.`;
  }
  if (has('restak', 'staking', 'stake', 'lsd', 'lrt')) {
    return `Stake $${capital} of ${chain}'s native asset through ${name} and keep the liquid receipt token.`;
  }
  if (has('insurance', 'cover')) {
    return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy receipt.`;
  }
  if (has('rwa', 'real-world', 'treasury', 'tokenized')) {
    return `Mint $${capital} of ${name}'s yield-bearing asset on ${chain} and hold it in the same wallet.`;
  }
  if (has('payment', 'stable', 'card')) {
    return `Mint or deposit $${capital} of ${name}'s stable asset on ${chain} and hold a small balance.`;
  }
  if (has('dex', 'swap', 'yield', 'farm', 'liquidity', 'amm', 'index')) {
    return `Provide $${capital} of liquidity to ${name}'s deepest pool on ${chain}, paired with a stablecoin where the app allows.`;
  }
  if (has('prediction')) {
    return `Fund $${capital} and place one small position in a live market on ${name}.`;
  }
  if (has('chain', 'infra')) {
    return `Bridge $${capital} onto ${chain}, make one swap in a native app, and leave the balance in the ecosystem.`;
  }
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open for the season.`;
}

/** A protocol's eight-step farm plan, derived from category, chains, TVL and age. */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = farmChain(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = gasFor(p.chains);
  return [
    {
      text: 'Create a brand-new wallet for this farm alone; write the seed phrase on paper and never reuse the wallet for funds you plan to keep.',
      cost: 'free, and the wallet holds only the farm capital',
      time: '5 minutes',
    },
    {
      text: actionFor(p, capital, chain),
      cost: `$${capital} of capital plus ${gas.action} of gas on ${chain}`,
      time: '15-20 minutes',
    },
    {
      text: 'Make one small qualifying action every week: a swap, a top-up, a borrow-and-repay, or a live governance vote.',
      cost: `${gas.weekly} of gas on ${chain} each week`,
      time: '10 minutes a week',
    },
    {
      text: `Keep the position open for at least ${hold} days so your activity spans several snapshots, not just one.`,
      cost: `the $${capital} stays at work, with no extra spend`,
      time: `${hold} days`,
    },
    {
      text: "Once a month, open the protocol's own app and documentation to check for a points, season or rewards page; ignore links from anywhere else.",
      cost: 'free',
      time: '10 minutes a month',
    },
    {
      text: 'Claim only from the official page you navigated to yourself, and never pay a fee, approve a raw transaction or share a seed phrase to claim.',
      cost: 'no fee, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: 'When the season ends, withdraw, repay any borrow and swap reward tokens into a stablecoin you trust.',
      cost: `${gas.exit} of gas on ${chain} to unwind`,
      time: '20 minutes',
    },
    {
      text: 'Log the wallet address, every date, position and transaction hash in a farm journal you keep offline.',
      cost: 'free',
      time: '5 minutes',
    },
  ];
}

/** The pre-token rows the board ranks: every watchlist slug, then the largest early protocols. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const index = slugIndex(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => ({ p, s: impliedValue(p, snapshot.as_of, model) }));
  scored.sort((a, b) => b.s.implied - a.s.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));

  return scored.map(({ p, s }, i) => ({
    rank: i + 1,
    slug: p.slug,
    name: p.name,
    category: p.category,
    chains: p.chains,
    tvl_usd: p.tvl_usd,
    change_7d: p.change_7d,
    mcap_usd: p.mcap_usd,
    listed_at: p.listed_at,
    gecko_id: p.gecko_id,
    symbol: p.symbol,
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      sector_key: s.sector.key,
      sector_label: s.sector.label,
      sector_multiple: round4(s.sector.multiple),
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      window_multiplier: round4(s.windowMult),
      window_age_days: Math.round(s.windowAge),
      age_days: s.age,
    },
    farm_steps: farmSteps(p, s.age).map(stepText),
  }));
}

/** The live-token protocols, by market cap, for the dashboard's separate tab. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** The compact row written to data.js. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    sector_label: row.model.sector_label,
    sector_multiplier: row.model.sector_multiple,
    growth_multiplier: row.model.growth_multiplier,
    window_multiplier: row.model.window_multiplier,
  };
}

/** The board and the dashboard's dataset, from one scoring pass. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const watchlist = new Set(snapshot.watchlist);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: watchlist.size,
    board_size: board.length,
    early_size: board.filter((r) => !watchlist.has(r.slug)).length,
    live_size: live.length,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** A snapshot out of the file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols: SnapshotProtocol[] = o.protocols.map((value, i) => {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = value as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why the gate would refuse this board, or null when it passes every row the program can see. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i += 1) {
    if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  }
  for (let i = 1; i < board.length; i += 1) {
    if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  }
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}`;
  }
  for (const row of board) {
    if (row.farm_steps.length < 3 || row.farm_steps.length > 12) return `${row.slug} has ${row.farm_steps.length} farm steps`;
    for (const step of row.farm_steps) {
      if (step.length < 20 || step.length > 600) return `${row.slug} has a farm step of ${step.length} characters`;
    }
    if (!Number.isSafeInteger(row.implied_value_usd) || row.implied_value_usd <= 0) return `${row.slug} has implied value ${row.implied_value_usd}`;
  }
  return null;
}

/** data.js: the page's whole dataset as one script, with no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
