# Choosing a free-agent forecast

Courtview defaults to a **30-day half-life** for per-game production. Each season appearance receives weight `2 ** (-ageInDays / halfLifeDays)`. Counting averages divide weighted totals by the sum of the weights. Shooting percentages divide weighted makes by weighted attempts. The forecast is conditional on playing.

## Forecast test

We tuned on 2022–23 through 2024–25. Starting after three weeks of each season, we used only logs available at each weekly cutoff to predict the next seven days. Each player needed five recorded season appearances, at least one in the 15-day window and a subsequent appearance to score. We tested seven full-season half-lives from 7 to 90 days and 20 combinations of shorter-window decay with a season-average anchor. We selected by mean weekly nine-category Spearman rank correlation, averaging the three tuning seasons equally. The 30- and 45-day half-lives were essentially tied (0.68723 and 0.68727). [Rolling-origin forecast evaluation](https://otexts.com/fpp3/toolbox.html) · [Exponential smoothing](https://otexts.com/fpp3/exponential-smoothing.html)

The following results use a separate season, 2025–26, covering 21 weekly cutoffs and 7,581 scored player-weeks. Higher correlation means a closer match to the following week’s ordering. [Historical ESPN box scores published by hoopR](https://github.com/sportsdataverse/sportsdataverse-data/releases/tag/espn_nba_player_boxscores)

| Rating used at cutoff | Nine categories | Blocks |
|---|---:|---:|
| Previous 15-day totals | 0.580 | 0.421 |
| Previous 15-day per-game average | 0.609 | 0.425 |
| Season per-game average | 0.660 | 0.519 |
| 14-day decay within window plus season anchor | 0.667 | 0.517 |
| Full-season 30-day decay | 0.667 | 0.516 |
| Full-season 45-day decay | 0.667 | 0.519 |

Most of the improvement came from retaining season history. Recency added a modest overall gain and performed about as well as the season average on Blocks. These scores measure player ordering conditional on an appearance. Future games played and fantasy matchup wins would require a different evaluation.

## Protecting valuable drops

At five non-overlapping 28-day cutoffs in the held-out season, we treated the top 24 players in season per-game nine-category value as possible star drops. Players ranked 145–250 represented a hypothetical waiver pool. We applied the old 15-day Blocks-only rule and evaluated each proposed swap on nine-category value per appearance over the following 28 days. Of 440 assessable swaps, **408 (93%)** gave up overall value. Another 26 pairs had fewer than three subsequent appearances on at least one side. These alternatives share players and are not independent transactions. Historical league ownership and transaction legality were unavailable for this exercise.

Courtview therefore reserves two rounds of overall players and widely held players from drops. The two-round, 95% rostered and five-game thresholds are product choices. The manager chose the 30-day default.

## Reproduce

Run the following on each regular-season hoopR player-box CSV for seasons ending 2023, 2024 and 2025, then use `test` on the file ending 2026. The script also accepts a Courtview season JSON. All evaluation runs are read-only. [2022–23 archived CSV](https://github.com/sportsdataverse/hoopR-data/blob/main/nba/player_box/csv/player_box_2023.csv.gz)

```sh
node scripts/evaluate-free-agents.mjs player_box_2025.csv tune
node scripts/evaluate-free-agents.mjs player_box_2026.csv test
```
