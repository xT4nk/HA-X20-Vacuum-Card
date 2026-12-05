# Changelog

## 0.1.0 — 2026-12-05
First release.
- State of the robot and of its base (mop washing, drying with time left, charging), battery.
- Start / pause, return to base; base actions: wash the mop, dry it (start / stop), empty the dust.
- Suction and mop modes, last clean (area, time, share of the house with `house_area`), consumables.
- Fault codes as sentences: red when the robot cannot work, amber when it can still clean.
- Entities found from the vacuum's device; any of them can be set by hand under `entities:`.
