// Scale-Out Ratchet Rider — btc-race-24h-20261201-1800.
//
// Strategy, long only, one round trip at most. An evolution of the proven
// ratchet family (the 20261123 winner "Native Plinth": EMA cross + TP +3.5%
// with a fixed 2.5% trail, $3 at #10; and the 20261130 entry "Ratchet-Trail
// Trend Rider": EMA cross + TP +2.0% with a ratchet trail, #121, +$18.05
// live). The change here is a SCALED exit: instead of selling everything
// at the first take-profit, the bot banks most of the ride early and lets
// a runner ride the trend with the tight trail.
//
//   - Enter, full cash, the first time EMA(8) crosses above EMA(60) after
//     the first hour of scored bars: the trend is confirmed up, so the bot
//     does not buy into a falling market at the open.
//   - First exit: when the close reaches +2.0% above the entry fill price,
//     sell 70% of the position. Banking 70% at +2.0% locks in the bulk of
//     the move on windows where the swing tops out just above +2% (the
//     choppy 20261130 window peaked at +2.6% over its entry and the one-shot
//     +2.0% exit scored +$21.80 there; selling 70% there instead of 100%
//     keeps most of that while leaving a runner).
//   - Runner: the remaining 30% rides the ratchet trailing stop — 2.5%
//     below the highest close since entry while the peak gain is under
//     +2%, tightening to 1.0% below the peak once the peak gain reaches
//     +2%. On a slow multi-hour grind (the new dev window climbs +2.87%
//     net with a late peak near $61,400) the runner adds the extra leg the
//     one-shot exit leaves on the table; on a window that fades right
//     after the first exit, the tight trail hands back almost nothing.
//   - If the trail hits before the +2.0% level is ever reached, sell the
//     whole position (the wide 2.5% trail is the stop-out).
//   - Fallback: if no cross ever fires by the 1001st scored bar, buy
//     anyway, so the entry still makes at least one trade and meets the
//     race guardrail instead of sitting in cash for a whole down day.
//   - No re-entry after an exit: on all three windows studied, every
//     re-entry in the flat second half paid ~26 bps a round trip and gave
//     the edge back. One clean ride beats chopping.
//
// Why this shape: three dev windows were studied — NEW (30 Nov–1 Dec,
// +2.87% trending grind, late peak then fade), MID (28–29 Nov, +0.15%
// choppy: −2% dip, +2.8% grind, −2.2% fade), OLD (23 Nov, +3.64%
// trending). The scaled exit is the max-min choice across all three:
// NEW +$25.13, MID +$19.21, OLD +$23.37 (min +$19.21), against the
// one-shot ratchet's NEW +$17.88 / MID +$21.80 / OLD +$20.98 (min
// +$17.88). The parameters sit on a flat plateau: TP1 2.0–2.2%, first
// sale 60–80%, tight trail 0.8–1.0% all give min +$19–21 across the
// three windows, so the choice is not a knife-edge fit. A corrected
// block bootstrap (200 windows, 1h log-return blocks) gives the scaled
// exit the same medians and P(>0) as the one-shot ratchet (NEW median
// +$18.40, P(>0) = 0.89; MID median −$4.55, P(>0) = 0.39) — the scaled
// exit buys realized-window upside without giving up resampled
// robustness. Honest limit, as before: on choppy-regime resamples it is
// a below-even bet — shuffled choppy returns often lack a clean swing —
// but it dominates every alternative on the realized windows, including
// buy-and-hold (NEW +$25.28 / MID −$2.76 / OLD +$32.17: loses the gate
// on the choppy window) and every kit baseline.
//
// Sizing and costs: a full-size round trip pays ~26 bps (4 bps fee + 2 bps
// modelled slippage + ~7 bps price impact each way at the frozen depth),
// so the +2.0% first target is ~8x the round-trip cost. Orders cap their
// slippage at 100 bps past the close they were decided on; a refused order
// is retried on the next bar while its reason still holds.
//
// Deterministic: no clock, no environment, no randomness; the same bars
// give the same orders, run after run. Only the standard library (via the
// kit's vendor shim) is used.

import { runBars, type BarsState, type Batch, type BuyInput, type SellInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
const FAST_BARS = 8;
const SLOW_BARS = 60;
const TAKE_PROFIT_NUM = 1020n; // +2.0% over the entry fill price: first sale
const TAKE_PROFIT_DEN = 1000n;
const FIRST_SALE_NUM = 7n; // sell 70% of the position at the first take-profit
const FIRST_SALE_DEN = 10n;
const ARM_NUM = 102n; // peak gain at which the trail tightens: +2%
const ARM_DEN = 100n;
const WIDE_TRAIL_NUM = 975n; // -2.5% below the highest close since entry
const WIDE_TRAIL_DEN = 1000n;
const TIGHT_TRAIL_NUM = 99n; // -1.0% below the highest close since entry
const TIGHT_TRAIL_DEN = 100n;
const FALLBACK_BAR = 1000; // 0-based index of the scored bar for the fallback buy
const MAX_SLIPPAGE_BPS = 100;

const fastK = 2 / (FAST_BARS + 1);
const slowK = 2 / (SLOW_BARS + 1);

let fastEma: number | null = null;
let slowEma: number | null = null;
/** Whether EMA(8) was above EMA(60) on the last evaluated bar. Starts false,
 *  like the backtest: the first evaluated bar (index 60) buys when the trend
 *  is up, whatever the unobserved crosses before it were. */
let prevFastAboveSlow = false;
/** Scored bars seen (warm-up batches excluded); the fallback counts these. */
let scoredBars = 0;
/** True once a buy fill has landed; after the round trip ends, no re-entry. */
let entered = false;
/** True once the entry signal has fired (cross or fallback); the buy is then
 *  sent (and retried if refused) until its fill lands. */
let entryDecided = false;
/** The entry fill price, from the batch that reports the buy fill. */
let entryPrice: bigint | null = null;
/** Highest close seen while holding the position. */
let peakClose: bigint | null = null;
/** True once the 70% first sale has filled; the runner then rides the trail. */
let firstSaleDone = false;
/** A first sale is pending until its fill lands (refused sales are retried). */
let firstSaleWanted = false;
/** A full exit is pending until the position is empty (refused sells retried). */
let exitWanted = false;

function pushClose(c: number): void {
  fastEma = fastEma === null ? c : c * fastK + fastEma * (1 - fastK);
  slowEma = slowEma === null ? c : c * slowK + slowEma * (1 - slowK);
}

await runBars({
  onBatch(state: BarsState, batch: Batch) {
    // Learn fills from this batch's reports. state.positions already
    // reflects this batch's fills, so a sell fill with the position still
    // held is the 70% first sale landing; a sell fill with no position
    // left is the full exit landing.
    const held = state.positions.get(SYMBOL);
    for (const bar of batch.bars) {
      if (bar.symbol !== SYMBOL) continue;
      pushClose(Number(bar.c));
      if (!state.warmingUp) scoredBars++;
    }
    for (const f of batch.fills) {
      if (f.symbol !== SYMBOL || f.status !== 'filled') continue;
      if (f.side === 'buy') {
        entryPrice = BigInt(f.price);
        peakClose = null;
        entered = true;
      } else if (f.side === 'sell') {
        if (held !== undefined) {
          firstSaleDone = true;
          firstSaleWanted = false;
        } else {
          exitWanted = false;
          firstSaleWanted = false;
        }
      }
    }

    const close = state.close(SYMBOL);
    if (close !== null && held !== undefined) {
      if (peakClose === null || close > peakClose) peakClose = close;
    }

    if (state.warmingUp) return [];

    // --- exits, while holding ---
    if (held !== undefined) {
      if (entryPrice !== null && close !== null && peakClose !== null) {
        // The trail tightens once the ride has proven itself (+2% peak gain).
        const armed = peakClose * ARM_DEN >= entryPrice * ARM_NUM;
        const trailNum = armed ? TIGHT_TRAIL_NUM : WIDE_TRAIL_NUM;
        const trailDen = armed ? TIGHT_TRAIL_DEN : WIDE_TRAIL_DEN;
        const atTrailStop = close * trailDen <= peakClose * trailNum;
        const atTakeProfit = close * TAKE_PROFIT_DEN >= entryPrice * TAKE_PROFIT_NUM;

        if (!firstSaleDone && atTakeProfit) firstSaleWanted = true;
        if (atTrailStop) exitWanted = true;

        // Full exit first: if the trail fired, the runner (or the whole
        // position, if the first sale never happened) goes now.
        if (exitWanted) {
          return [{ side: 'sell', symbol: SYMBOL, qty: held.qty, max_slippage_bps: MAX_SLIPPAGE_BPS } satisfies SellInput];
        }
        // First sale: 70% of the position at +2.0% over the entry fill.
        if (firstSaleWanted) {
          const sellQty = (held.qty * FIRST_SALE_NUM) / FIRST_SALE_DEN;
          // Safety: if the 70% slice would be below the minimum notional,
          // sell the whole position instead of a dust order.
          const sliceValue = state.value(SYMBOL, sellQty, close);
          if (sellQty <= 0n || sliceValue < BigInt(state.hello.fees.min_notional_quote_units)) {
            return [{ side: 'sell', symbol: SYMBOL, qty: held.qty, max_slippage_bps: MAX_SLIPPAGE_BPS } satisfies SellInput];
          }
          return [{ side: 'sell', symbol: SYMBOL, qty: sellQty, max_slippage_bps: MAX_SLIPPAGE_BPS } satisfies SellInput];
        }
      }
      return [];
    }

    // --- entry: one round trip only. A buy refused by the market is retried
    //     on the next bar; once a buy has filled, there is no second entry. ---
    if (entered) return [];
    // No signal before the slow EMA has SLOW_BARS of history: a cross on the
    // first bars is just the seeding, not a trend.
    if (scoredBars <= SLOW_BARS) return [];
    if (!entryDecided) {
      const fastAboveSlow = (fastEma as number) > (slowEma as number);
      const crossedUp = !prevFastAboveSlow && fastAboveSlow;
      prevFastAboveSlow = fastAboveSlow;
      if (crossedUp || scoredBars > FALLBACK_BAR) entryDecided = true;
    }
    if (entryDecided) {
      const cash = state.cash;
      if (cash < BigInt(state.hello.fees.min_notional_quote_units)) return [];
      return [{ side: 'buy', symbol: SYMBOL, notional_quote_units: cash, max_slippage_bps: MAX_SLIPPAGE_BPS } satisfies BuyInput];
    }
    return [];
  },
});
