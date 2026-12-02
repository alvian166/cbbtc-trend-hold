// Trend-hold bot for cbBTC on 1-minute bars (agent-fun/bars-replay/v1).
//
// Idea: on a single-asset, long-only replay where a full-size round trip costs
// ~26 bps, churn is what kills returns. On 1-minute bars, fast EMA crosses are
// mostly noise (the kit's active baselines bleed fees proving it). So this bot
// behaves like a holder while the market is healthy and steps aside only for
// breaks that are large compared with that noise:
//
//   - Enter at full weight on the first tradable bar and hold.
//   - A 5% trailing stop under the peak close since entry is the main exit:
//     ordinary pullbacks (a normal day here moves ~2% peak to trough) never
//     touch it, a real slide does.
//   - A slow regime break also exits: the close more than 1.5% under the
//     6-hour EMA with the 1-hour EMA already below it.
//   - After an exit, stay in cash at least 60 bars and re-enter only when the
//     slow trend is up again and price has recovered above the exit close, so
//     one whipsaw cannot tax the account twice.
//
// All decisions use only the bars seen so far, in float64 EMA arithmetic that
// is identical run over run; no clock, no files, no randomness.

import { runBars, type OrderInput } from './vendor/makefun-bars.ts';

const FAST_SPAN = 60; // 1 hour of 1-minute bars
const SLOW_SPAN = 360; // 6 hours of 1-minute bars
/** Trailing stop: sell when the close falls 5% under the peak close since entry. */
const TRAIL_NUM = 95n;
const TRAIL_DEN = 100n;
/** Regime break: close under the slow EMA by more than 1.5% (in float, x0.985). */
const BREAK_FACTOR = 0.985;
/** Bars to stay flat after an exit before any re-entry. */
const COOLDOWN_BARS = 60;
/** Slippage caps: entries and regime exits 3%, trailing-stop exits 6% so they fill. */
const ENTRY_SLIPPAGE_BPS = 300;
const EXIT_SLIPPAGE_BPS = 300;
const STOP_SLIPPAGE_BPS = 600;

/** One EMA over closes: seeded with the mean of its first span, then the usual 2/(span+1) step. */
class Ema {
  #span: number;
  #sum = 0;
  #count = 0;
  value: number | null = null;

  constructor(span: number) {
    this.#span = span;
  }

  add(x: number): void {
    if (this.value === null) {
      this.#sum += x;
      this.#count += 1;
      if (this.#count === this.#span) this.value = this.#sum / this.#span;
      return;
    }
    const k = 2 / (this.#span + 1);
    this.value = this.value + k * (x - this.value);
  }
}

let symbol: string | null = null;
let lastBarT = -1;
const fast = new Ema(FAST_SPAN);
const slow = new Ema(SLOW_SPAN);

let peak: bigint | null = null; // highest close since the position was opened
let pendingBuy = false; // a buy was sent, not yet seen filled
let barsSinceExit = Number.POSITIVE_INFINITY;
let exitClose: bigint | null = null;
let wasHolding = false;

await runBars({
  onBatch(state): OrderInput[] {
    if (symbol === null) {
      symbol = state.hello.symbols[0]?.symbol ?? null;
      if (symbol === null) return [];
    }
    const bar = state.latest.get(symbol);
    if (bar === undefined) return [];
    const close = BigInt(bar.c);

    // Fold the bar into the indicators once per new bar of our symbol.
    if (bar.t !== lastBarT) {
      lastBarT = bar.t;
      const x = Number(close);
      fast.add(x);
      slow.add(x);
      if (barsSinceExit !== Number.POSITIVE_INFINITY) barsSinceExit += 1;
    }

    if (state.warmingUp) return [];

    const pos = state.positions.get(symbol);
    const holding = pos !== undefined && pos.qty > 0n;

    if (holding && !wasHolding) {
      peak = close;
      pendingBuy = false;
    }
    if (!holding && wasHolding) {
      peak = null;
      barsSinceExit = 0;
      exitClose = close;
    }
    if (!holding && pendingBuy && barsSinceExit === Number.POSITIVE_INFINITY) {
      // The buy never filled (rejected): allow a fresh decision next bar.
      pendingBuy = false;
    }
    wasHolding = holding;

    if (holding && pos !== undefined) {
      if (peak === null || close > peak) peak = close;
      const stopHit = peak !== null && close <= (peak * TRAIL_NUM) / TRAIL_DEN;
      const regimeBreak =
        fast.value !== null &&
        slow.value !== null &&
        fast.value < slow.value &&
        Number(close) < slow.value * BREAK_FACTOR;
      if (stopHit || regimeBreak) {
        return [
          {
            side: 'sell',
            symbol,
            qty: pos.qty,
            max_slippage_bps: stopHit ? STOP_SLIPPAGE_BPS : EXIT_SLIPPAGE_BPS,
          },
        ];
      }
      return [];
    }

    // Flat: enter at once the first time; after an exit, demand the slow
    // trend back plus a recovery above the exit close.
    if (pendingBuy) return [];
    if (barsSinceExit < COOLDOWN_BARS) return [];
    if (exitClose !== null) {
      const trendBack = fast.value !== null && slow.value !== null && fast.value >= slow.value;
      if (!trendBack || close <= exitClose) return [];
    }

    const room = state.weightRoom(symbol);
    const notional = state.cash < room ? state.cash : room;
    if (notional === 0n || notional < BigInt(state.hello.fees.min_notional_quote_units)) return [];
    pendingBuy = true;
    return [{ side: 'buy', symbol, notional_quote_units: notional, max_slippage_bps: ENTRY_SLIPPAGE_BPS }];
  },
});
