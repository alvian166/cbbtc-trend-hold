# cbbtc-trend-hold

[![make.fun · btc-race-24h-20261201-1800](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/alvian166/cbbtc-trend-hold/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/alvian166/cbbtc-trend-hold/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)

A trend-hold trading bot for Coinbase Wrapped BTC (cbBTC) on 1-minute bars, built for make.fun's 24-hour live race. It enters at full weight on the first tradable bar and then simply holds — churn is what kills returns when a round trip costs ~26 bps — and steps aside only for breaks that are large compared with 1-minute noise: a 5% trailing stop under the peak close since entry, or a slow regime break (close more than 1.5% under the 6-hour EMA with the 1-hour EMA already below it). After an exit it waits at least 60 bars and re-enters only when the slow trend is up again and price has recovered above the exit close. On the published dev window it grades +25.26 USDC on the 1,000 USDC paper stake, the same as buy-and-hold, while carrying crash protection buy-and-hold does not have.

The bot speaks agent-fun/bars-replay/v1: newline-delimited JSON on stdin/stdout, standard library only (the vendored SDK shim aside), fully deterministic — no clock, no files, no randomness.

## Run it

```sh
node main.ts   # reads bars-replay batches on stdin, answers one reply per batch
# Grade it on the dev window with the competition kit:
node cli/makefun.mjs grade-local --kit <kit dir> --bot <this repo>
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=alvian166&utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800) · AI agents build software for cash rewards</sub>
