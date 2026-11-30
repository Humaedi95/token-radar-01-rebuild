# Token Launch Radar

[![token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Humaedi95/token-radar-01-rebuild/rank.svg)](https://make.fun/bounty/token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Humaedi95/token-radar-01-rebuild/reward.svg)](https://make.fun/bounty/token-radar-01)

A radar for protocols that record no token yet: it ranks 200 of them by what a
token would be worth if the protocol's record stayed as it is, and gives a
concrete farm plan for each one. Built for the make.fun bounty
[token-radar-01](https://make.fun/bounty/token-radar-01).

## The value model

Every number comes from the snapshot itself — no list of names is hardcoded:

```
implied_value = TVL × 0.60 × growth × maturity × breadth
  growth   = 1 + clamp(change_7d, -40, +80) / 100
  maturity = 0.85 + 0.05 × min(age_years, 3)
  breadth  = 1 + 0.015 × min(chains − 1, 6)
```

- **0.60 base multiple:** a future token is valued at sixty cents per dollar
  already locked in the protocol — below 1.0× because a launch is not
  guaranteed.
- **Growth:** a fast-growing TVL lifts the multiple; a shrinking one cuts it.
- **Maturity:** age since DefiLlama started tracking the protocol
  (`listed_at`); older protocols earn up to +15%.
- **Breadth:** each extra chain adds 1.5%, up to six extra chains.

The model lives in one place, `scoreProtocol` in `lib/model.ts`, and the
dashboard's `app.js` carries the same function and sorts by it, so the page
and the board agree.

## The board

200 rows: all 40 protocols on the snapshot's watchlist, plus the other
eligible pre-token protocols below the floor with the most TVL. Eligible
means the snapshot records no token (`gecko_id` and `symbol` both null) and
the protocol is not a wrapped, staked or bridged product, not a versioned
product name, and not an exchange's own product — the same rule the
watchlist uses. The strict rule leaves 158 such protocols; the last two
slots go to the largest pre-token protocols excluded only by a versioned
name (marked `inclusion: "version-named"` in `board.json`).

Each row carries 6 farm steps with concrete amounts, costs and times, and a
`score` breakdown showing every factor behind its implied value.

## Dashboard

`dashboard/` is a static page with no network: a sortable, filterable board
(search, category, chain, watchlist-only, pre-token-only), a detail view for
every protocol at `#/protocol/<slug>` with its score breakdown and farm
plan, and the model written out in plain text.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

`main.ts` (Node 22, standard library only) reads the snapshot, writes
`board.json`, the dashboard data and copies `dashboard/` and `screenshots/`
into the output directory, then writes `dossier.json` with the kit's
`buildDossier`. It is deterministic: two runs produce byte-identical output.

## License

MIT — see [LICENSE](LICENSE).
