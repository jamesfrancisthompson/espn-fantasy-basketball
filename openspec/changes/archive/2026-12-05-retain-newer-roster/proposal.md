## Why

A delayed refresh can undo a trade or add/drop on screen because two different rosters can share the same NBA data dates. [Issue #27](https://github.com/jamesfrancisthompson/espn-fantasy-basketball/issues/27)

## What Changes

Check the roster observation time before accepting a refresh from the current league feed.

## Capabilities

### Modified Capabilities

- `ios-app` — preserve the latest dated roster during web and packaged-app refreshes.

## Impact

The shared feed validator runs before the web view updates or the packaged app saves its offline copy.
