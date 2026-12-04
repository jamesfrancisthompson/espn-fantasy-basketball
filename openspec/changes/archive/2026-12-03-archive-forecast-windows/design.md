## Context

Every league matchup gets a 30-day forecast. Only the manager’s matchup gets five additional forecasts. Each half-life may select different starters and therefore has its own replay inputs and recent-average baseline.

## Decisions

- Write the alternate forecasts to a private table keyed by half-life and matchup. Insert them in the existing collection transaction only when the first default forecast is inserted. Join them to that matchup’s official result so corrections apply across windows.
- Keep the default report fields and replay counts compatible with older clients. Expose alternate samples by half-life. Label the different matchup populations in the app.
- A read-only replay can open an older archive without migrating it. Future runs never reconstruct a missing historical forecast from newer league data.

## Trade-offs

Keeping inputs for the five manager forecasts increases private archive size. Other league matchups use their existing 30-day forecast only. Reverting the source leaves the additive table available for a later reinstall.
