# BUILD-TRANSCRIPT.md — btc-race-24h-20261201-1800

Build session for the make.fun bounty "Race a BTC trading bot live for 24 hours"
(slug `btc-race-24h-20261201-1800`, $100 total, 1st $20, 50 places paid).
Built 2 Dec 2026, ~07:15–08:30 WIB, by the Muse agent under the user's standing
auto-submit mandate (free bounties only). Competition page verified live via
browser 2 Dec 07:13 WIB: $100 pool, no entry fee listed (the other live BTC
24h run charges $0.50 — NOT this one), ends Wed 2 Dec 2026 18:00 UTC
(Thu 3 Dec 01:00 WIB). Escrow $100 USDC funded 1 Dec 18:01:38 UTC.
No secrets, keys, seeds, or credentials were used or recorded anywhere in
this build. No money spent.

## 1. Kit (competition's own, never a sibling's)

- Downloaded `https://make.fun/c/btc-race-24h-20261201-1800/kit` → 18.8 MB tarball,
  `~/workspace/make-fun/kits/btc-race-24h-20261201-1800/` (downloaded file
  sha256 `5718167593f72f7e169eca4845561fd5761c345bddf69d9f00e66c18d199b68f`;
  kit.json lists bundle_sha256 `1a7a4de7...` — the two differ, cause unknown,
  but `grade-local` verified all 29 kit files against kit.json's per-file
  hashes, so the kit contents are authentic).
- Kit: `agent-fun/bars-replay/v1`, 1,440 one-minute bars of cbBTC/USDC (Orca
  Whirlpool), dev window 30 Nov 18:00 UTC → 1 Dec 18:00 UTC; fee 4 bps,
  slippage 2 bps, price impact vs open depth.

## 2. Dev-window analysis

- 1,440 bars: $58,777.82 → $60,463.23 (+2.87%), trending grind: flat first
  4h, +0.71% (h04–08), +1.74% (h08–12), +0.87% (h12–16), peak $61,400.72,
  then −0.54% / −0.13% fade into the close. 1-min return sd 7.2 bps.
- Baselines graded locally (`grade-local --driver process`):
  buy-and-hold +$25.26, momentum +$29.67, hold-cash $0.00,
  ema-cross −$107.37 (72 trades), rsi-bollinger −$14.90,
  adx-momentum −$40.00. This window trends, so holding wins on it — the
  bar is cross-regime robustness, not this window alone.

## 3. Strategy search (analysis/ — Python simulator replicating the engine's integer fill math)

- Simulator inherited from the 20261130 build (validated against the grader
  twice there); re-validated here: it predicts NEW +$25.13 for the chosen
  bot and the grader returns +$25.133369 exactly. A scaled-exit replay loop
  was added (sweep_scale.py); its f=1.0 case reproduces the one-shot
  ratchet numbers exactly (NEW +$17.88 / MID +$21.80 / OLD +$20.98).
- Families swept on THREE windows (NEW +2.87% trending, MID +0.15% choppy,
  OLD +3.64% trending): one-shot ratchet grid, scaled exit grid, ratchet
  with re-entry, trend1 variants, two-ride, dip/band. Re-entry never fires
  (identical numbers — dropped). Two-ride is positive on all three but
  weaker (min +$8.14).
- Chosen: EMA(8)/EMA(60) cross entry after the first hour, full cash, one
  round trip; sell 70% at +2.0% over the entry fill; remaining 30% rides
  the ratchet trail (2.5% below peak while peak gain < +2%, tightening to
  1.0% once peak gain ≥ +2%); fallback buy at bar 1000 if no cross fires.
- Results (sim = grader on NEW): NEW +$25.13, MID +$19.21, OLD +$23.37,
  min +$19.21, mean +$22.57 — best min AND best mean of every candidate.
  One-shot ratchet TP 2.0%: min +$17.88, mean +$20.22. Plain trend1 TP 3.5%
  (the 20261123 winner): NEW +$33.30 but MID −$4.23 (fails the gate on a
  choppy day). Momentum baseline: NEW +$29.67 but MID −$3.26.
- Plateau check: TP1 2.0–2.2%, first sale 60–80%, tight trail 0.8–1.0%
  all give min +$19–21; wider tight trails (1.5–2.0%) are worse on every
  window. Not a knife-edge fit.
- Corrected block bootstrap (200 windows, 1h blocks of log returns,
  continuous rebuilt paths): scaled exit NEW median +$18.40, P(>0) = 0.89,
  p90 +$22.24; MID median −$4.55, P(>0) = 0.39 — same medians and P(>0)
  as the one-shot ratchet, so the scaled exit buys realized-window upside
  without giving up resampled robustness. Honest limit: on choppy-regime
  resamples it is a below-even bet — shuffled choppy returns often lack a
  clean swing — but it dominates every alternative on the realized windows.

## 4. Implementation and local grading

- `main.ts` written from scratch with the file-write tool (TypeScript,
  erasable syntax, Node 22 type stripping), using the kit SDK shim copied
  byte-identical to `vendor/makefun-bars.ts` (sha256
  `9677370b0ab7e759c486a929afc95a11fb0fb32c7ec37053d3ebabd426aec5c8`,
  matches kit.json). One bug caught before grading: the first draft never
  set `firstSaleDone` on the partial-sale fill; the fills loop now detects
  a sell fill with the position still held as the first sale landing.
- Final grade (`makefun grade-local --kit <kit> --bot . --driver process`,
  run twice):
  **net PnL +$25.133369, max drawdown 0.81%, 3 trades, win rate 100%,
  net PnL at 2x fees +$24.31, constraints compliant (min 1 trade, DD ≤ 25%)**.
- Action log: buy bar 159 (fill $58,278.03), sell 70% bar 305 (fill
  $59,391.04, TP1 +2.06% over entry), sell rest bar 1175 (fill $60,722.84,
  tight trail off peak $61,400.72).
- Determinism: two independent grade runs produced the identical action log
  (`action_log_sha256 5a913301d791a069ae68c8f9a55d419be20bacb4798149abee0c38abadd63d4a`).
- No clock, no environment, no randomness, no network, no file access in
  `main.ts` (grep-verified); only the standard library via the kit's vendor shim.

## 5. Repo contents (NOT pushed — parent publishes + submits after independent re-check)

- `main.ts`, `vendor/makefun-bars.ts`, `LICENSE` (MIT), `README.md` (3 live
  make.fun badges + bounty link), `BUILD-TRANSCRIPT.md` (this file),
  `analysis/` (simulator + sweeps + corrected bootstrap).
- Local git repo initialized with two commits; no remote, no push by this session.

## 6. Pre-submit check

- `makefun check`, `makefun bundle`, `makefun submit` NOT run in this session —
  the kit/submit step needs one user approval tap and is handled separately.
- Expected-only failure at check time: `transcripts_present` (the parent bundles
  the transcripts at submit time). Grade output notes `authored 0.0 of 964
  counted lines` even AFTER the local git commits — authorship is measured
  against the bundled session transcripts, not git history, so it stays 0
  until the parent bundles this session's transcripts at submit time (the
  entry file itself was written with the file-write tool, so its content is
  in the transcript).
