# Courtview

Courtview pairs free agents and trade targets with a specific player to replace, shows league category standings, and simulates the current matchup. Scheduled scripts on the Mac collect game logs and update the iOS feed, proposals and forecast backtests.

For Safari on iPhone, use the [private Tailscale site](COURTVIEW.md#open-on-iphone-with-tailscale).

The native app runs offline on iPhone and iPad with iOS 17 or later. Open `ios/Courtview.xcodeproj` to build the Courtview target. [Build, private league setup and scheduled updates](COURTVIEW.md)

## Project Progress

- **Environment & Config**:  
  - Reads ESPN league credentials from environment variables ([`src/config.py`](src/config.py)).
- **API Integration**:  
  - Connects to ESPN fantasy basketball using [`espn_api`](https://github.com/cwendt94/espn-api).
  - Provides functions to create a league instance and summarize teams ([`src/api/espn_client.py`](src/api/espn_client.py)).
- **Stat Processing**:  
  - Computes expected weekly stats for players and aggregates team totals ([`src/features/stats_processing.py`](src/features/stats_processing.py)).
- **Matchup Comparison**:  
  - Compares two teams' expected stats and determines category winners ([`src/features/matchup.py`](src/features/matchup.py)).
- **Simulation**:  
  - Monte Carlo simulation for weekly category outcomes and win probabilities ([`src/simulation/monte_carlo.py`](src/simulation/monte_carlo.py)).
- **Visualization**:  
  - Generates grouped bar plots for matchup comparisons ([`src/viz/plots.py`](src/viz/plots.py)).
- **Testing**:  
  - Unit tests for config, API, stat processing, matchup logic, and plotting ([`tests/`](tests/)).

## Repository checks

Follow [CODE_WORKFLOW.md](CODE_WORKFLOW.md) to install the commit checks. Run `sh scripts/verify.sh` from the repository root.
