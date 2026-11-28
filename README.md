# Token Radar

[![make.fun](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![Rank](https://make.fun/badge/token-radar-01/rdev3/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01)
[![Reward](https://make.fun/badge/token-radar-01/rdev3/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01)

A token launch radar: pre-token protocols ranked by implied value, with a farm plan for each, built for the make.fun bounty "Build the best token launch radar".

## Quickstart

```sh
node main.ts --input ../kit/unpacked/token-radar-01-kit/input/snapshot.json
node serve.ts
```

Open http://localhost:8080

## What it does

- Ranks 226 pre-token protocols from the DefiLlama snapshot of 14 November 2026: all 40 watchlist protocols plus all 186 rankable early finds below the $50M floor.
- Model radar-2: implied value = TVL × category multiple × momentum × freshness × chain reach. Dexs, Lending and Perpetuals at 0.30 of TVL, down to Bridges at 0.12. Momentum is the 7-day TVL change clamped to −40%…+100%. Freshness rewards young protocols (1.25 under 180 days) and discounts old ones (0.85 over two years), because a protocol that has run for years with no token is less likely to launch one soon.
- Every row has a six-step farm plan derived from its own category, chains, TVL and age, plus risk notes.
- Live tokens are set aside and shown at market value, never ranked.
- Model sandbox: change the growth weight, the young freshness and the base multiple, and the board re-ranks from the snapshot figures.

## Entry

This is an entry for https://make.fun/bounty/token-radar-01
