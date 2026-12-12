/**
 * Chart indicators worked out one day at a time. `step` takes a stock's running state and one
 * finished day, so the server keeps a few numbers per stock, not months of prices, and each
 * minute only has to add the live price on top (`peek`). Plain arithmetic, no imports.
 *
 * Only the indicators the verdict uses are here. MACD, ADX, Stochastic, Bollinger and Donchian
 * signals were tried on 14 months of NSE prices (Oct 2025 to Dec 2026) and added nothing to them.
 */

export type Bar = { o: number; h: number; l: number; c: number; v: number };

/** A stock's running state after its last finished day. */
export type Tech = {
  /** Finished days counted. */
  n: number;
  c: number;
  e20: number;
  e50: number;
  /** RSI over 14 days, and over 2, which shows a short dip or jump: average gain and loss. */
  gain: number;
  loss: number;
  gain2: number;
  loss2: number;
  /** One average day's move, over 14 days (ATR). */
  atr: number;
  /** Supertrend (10, 3): its own average move, the two bands and which side the price is on. */
  atr10: number;
  up: number;
  dn: number;
  dir: 1 | -1;
  /** The last 20 days' volumes, oldest first. */
  vs: number[];
};

const ema = (prev: number, x: number, n: number) => prev + (x - prev) * (2 / (n + 1));
/** Wilder's average: a plain running average until there are `n` values. */
const wilder = (prev: number, x: number, n: number, seen: number) => prev + (x - prev) / Math.min(n, seen);

export function start(b: Bar): Tech {
  return { n: 1, c: b.c, e20: b.c, e50: b.c, gain: 0, loss: 0, gain2: 0, loss2: 0, atr: b.h - b.l, atr10: b.h - b.l, up: 0, dn: 1e12, dir: 1, vs: [b.v] };
}

export function step(s: Tech, b: Bar): Tech {
  const tr = Math.max(b.h - b.l, Math.abs(b.h - s.c), Math.abs(b.l - s.c));
  const rose = Math.max(0, b.c - s.c);
  const fell = Math.max(0, s.c - b.c);
  const atr10 = wilder(s.atr10, tr, 10, s.n);
  const mid = (b.h + b.l) / 2;
  return {
    n: s.n + 1,
    c: b.c,
    e20: ema(s.e20, b.c, 20),
    e50: ema(s.e50, b.c, 50),
    gain: wilder(s.gain, rose, 14, s.n),
    loss: wilder(s.loss, fell, 14, s.n),
    gain2: wilder(s.gain2, rose, 2, s.n),
    loss2: wilder(s.loss2, fell, 2, s.n),
    atr: wilder(s.atr, tr, 14, s.n),
    atr10,
    // The band under the price only rises while the price stays above it, and the other way round.
    up: s.c > s.up ? Math.max(mid - 3 * atr10, s.up) : mid - 3 * atr10,
    dn: s.c < s.dn ? Math.min(mid + 3 * atr10, s.dn) : mid + 3 * atr10,
    dir: b.c > s.dn ? 1 : b.c < s.up ? -1 : s.dir,
    vs: [...s.vs.slice(-19), b.v],
  };
}

/** The same state with every price multiplied by `f`, for a split or bonus. Share counts go the other way. */
export function rescale(s: Tech, f: number): Tech {
  const out = { ...s, vs: s.vs.map((x) => x / f) };
  for (const k of ["c", "e20", "e50", "gain", "loss", "gain2", "loss2", "atr", "atr10", "up", "dn"] as const) out[k] = s[k] * f;
  return out;
}

/** What `peek` needs of a state: the volumes as one average, so the whole market stays small. */
export type Compact = Omit<Tech, "vs"> & { vol: number };
export const compact = ({ vs, ...s }: Tech): Compact => ({ ...s, vol: vs.reduce((a, b) => a + b, 0) / vs.length });

export type Signals = {
  /** 1 when the 20-day average is above the 50-day and Supertrend is green, -1 when neither, else 0. */
  direction: 1 | 0 | -1;
  rsi: number;
  rsi2: number;
  /** Today's volume against the 20-day average. */
  volume: number;
};

/**
 * The indicators with the price at `last`, on top of the last finished day. `share` is how much
 * of a normal day's trading is usually done by now (1 after the close).
 */
export function peek(s: Compact, last: number, volume: number, share = 1): Signals {
  const rsi = (gain: number, loss: number, n: number) => {
    const g = wilder(gain, Math.max(0, last - s.c), n, s.n);
    const l = wilder(loss, Math.max(0, s.c - last), n, s.n);
    return g + l > 0 ? (100 * g) / (g + l) : 50;
  };
  const emaUp = ema(s.e20, last, 20) > ema(s.e50, last, 50);
  const superUp = last > s.dn ? true : last < s.up ? false : s.dir === 1;
  return {
    direction: emaUp && superUp ? 1 : !emaUp && !superUp ? -1 : 0,
    rsi: rsi(s.gain, s.loss, 14),
    rsi2: rsi(s.gain2, s.loss2, 2),
    volume: s.vol > 0 ? volume / (s.vol * share) : 0,
  };
}
