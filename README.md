[![make.fun](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/Tiannuryadins/makefun-btc-race-24h-20261201-1800/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/Tiannuryadins/makefun-btc-race-24h-20261201-1800/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800)

# Scale-Out Ratchet Rider — Race a BTC trading bot live for 24 hours

A deterministic trading bot for the [make.fun bounty](https://make.fun/bounty/btc-race-24h-20261201-1800): it trades Coinbase Wrapped BTC (cbBTC) against USDC on 1-minute on-chain prices, with $1,000 of paper money. Long only, one round trip at most.

## Strategy

- **Enter** with the full cash balance the first time EMA(8) closes above EMA(60) after the first hour — the trend is confirmed up, so the bot does not buy into a falling market at the open.
- **First exit:** at **+2.0%** above the entry fill price, sell **70%** of the position, banking the bulk of the move.
- **Runner:** the remaining 30% rides a **ratchet trailing stop** — 2.5% below the highest close since entry while the peak gain is under +2%, tightening to 1.0% below the peak once the peak gain reaches +2%. On a slow grind the runner adds the extra leg the one-shot exit leaves on the table; on a window that fades right after the first exit, the tight trail hands back almost nothing.
- **Stop-out:** if the trail hits before +2.0% is ever reached, sell the whole position.
- **Fallback:** if no cross ever fires by the 1001st bar, buy anyway, so the entry still makes at least one trade and meets the race guardrail instead of sitting in cash for a whole down day.
- **No re-entry** after an exit: on all three windows studied, every re-entry in the flat second half paid ~26 bps a round trip and gave the edge back. One clean ride beats chopping.

A full-size round trip pays ~26 bps (4 bps fee + 2 bps modelled slippage + ~7 bps price impact each way at the frozen depth), so the +2.0% first target is ~8x the round-trip cost. Orders cap slippage at 100 bps past the close they were decided on; a refused order is retried on the next bar.

## Why this shape

Three dev windows were studied — NEW (30 Nov–1 Dec, +2.87% trending grind, late peak then fade), MID (28–29 Nov, +0.15% choppy: −2% dip, +2.8% grind, −2.2% fade), OLD (23 Nov, +3.64% trending). The scaled exit is the max-min choice across all three: NEW +$25.13, MID +$19.21, OLD +$23.37 (min +$19.21, mean +$22.57), against the one-shot ratchet's NEW +$17.88 / MID +$21.80 / OLD +$20.98 (min +$17.88, mean +$20.22). The parameters sit on a flat plateau (TP1 2.0–2.2%, first sale 60–80%, tight trail 0.8–1.0% all give min +$19–21), so the choice is not a knife-edge fit. Wider tight trails (1.5–2.0%) were tested and are worse on every window.

Honest note: on the NEW window alone, the kit's momentum baseline scores higher (+$29.67) and buy-and-hold matches us (+$25.26) — this window trends, so holding wins. Our edge is cross-regime robustness: momentum and buy-and-hold both LOSE on the choppy MID window (−$3.26 and −$2.76, failing the dev gate there), while this bot makes +$19.21. The race window is unseen; the bot that survives every regime is the one that races and places.

## Dev-window result (kit's `grade-local`, process driver, run twice)

| Metric | Value |
|---|---|
| Net PnL | **+$25.13** (dev gate: > $0 — passed) |
| Net PnL at 2x fees | +$24.31 |
| Max drawdown | 0.81% (bar: ≤ 25%) |
| Trades | 3 (buy bar 159 @ $58,278.03; sell 70% bar 305 @ $59,391.04; sell rest bar 1175 @ $60,722.84) |
| Win rate | 100% |
| Determinism | Two independent grades, identical action log (`5a913301…`) |

Baselines on the same window for reference: buy-and-hold +$25.26, momentum +$29.67, hold-cash $0.00, ema-cross −$107.37, rsi-bollinger −$14.90, adx-momentum −$40.00.

## Files

- `main.ts` — the bot (Node 22, `agent-fun/bars-replay/v1`, standard library only)
- `vendor/makefun-bars.ts` — byte-identical copy of the kit's SDK shim
- `analysis/` — backtest simulator and parameter sweeps used to pick the strategy (not run by the grader)
- `LICENSE` — MIT

## Run it

The grader runs `node /bot/main.ts` against the replay harness. Locally, with the competition kit:

```sh
node cli/makefun.mjs grade-local --kit <kit-dir> --bot . --driver process
```
