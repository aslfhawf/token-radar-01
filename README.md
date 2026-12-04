# Token Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/aslfhawf/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/aslfhawf/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A dashboard that ranks pre-token DeFi protocols by implied value — what each protocol's token would be worth if it issued one today — built for the make.fun [**"Build the best token launch radar"**](https://make.fun/bounty/token-radar-01) bounty.

It reads a sealed DefiLlama snapshot (758 protocols, 40 on the watchlist) and scores every protocol that has not issued a token yet using a sector-aware model over three signals: **TVL**, **seven-day growth**, and **how long it has run with no token**. Each row carries a concrete farm plan with cost and time.

## The model

```
implied = round( TVL × SECTOR × GROWTH × WINDOW )
```

- **SECTOR** — a category multiple (RWA and infrastructure trade at a premium; bridges and liquid staking at a discount).
- **GROWTH** — asymmetric: positive 7-day growth is rewarded more than negative growth is punished, because growth is scarce in the snapshot.
- **WINDOW** — a non-monotonic issuance window: very young protocols are unproven and very old ones will likely never issue, so implied value peaks in the middle.

The same function scores every protocol — no name is hardcoded. Protocols whose token already trades are kept in a separate "Live token" view with their real market caps.

## Run

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input snapshot.json
```

Requires Node.js 22.18 or later. Standard library only, no network, no install step.
