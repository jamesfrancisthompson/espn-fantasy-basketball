## ADDED Requirements

### Requirement: Recommend transaction-eligible swaps
Courtview SHALL check each named replacement against transaction-period ownership, availability, acquisition or trade restrictions and eligible roster slots. A restriction reported by either the roster or the player pool SHALL apply to that action. Each qualifying trade SHALL improve both rosters' category fit, meet the comparable-value threshold and show the partner's category benefit in Moves.

#### Scenario: Rank a replacement
- WHEN a free agent improves multiple eligible roster spots
- THEN compare the legal replacements by simulated team improvement, using category fit when odds are unavailable, and exclude players on waivers, locked drops and protected drops.

#### Scenario: Preserve a locked slot
- WHEN a swap on either roster requires moving a lineup-locked incumbent
- THEN exclude that swap while permitting legal alternatives that leave the incumbent in place.

#### Scenario: Explain a trade
- WHEN the manager browses a scheduled or recalculated trade
- THEN each proposed pair names the other team and shows the category benefit that team would receive.
