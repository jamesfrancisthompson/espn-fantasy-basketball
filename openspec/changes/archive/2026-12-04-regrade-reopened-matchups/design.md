## Context

Both graders currently filter the schedule to completed matchups before reading archived forecasts. The filter discards an explicit reopening along with missing data.

## Decisions

Match the schedule entry by matchup ID and both team IDs. After the forecast period ends, treat an explicit UNDECIDED status as a withdrawal, a complete final as a grade, and insufficient evidence as a reason to retain the previous grade. Update only the result column inside the existing collector transaction. Both reports already exclude pending results from their metrics.
