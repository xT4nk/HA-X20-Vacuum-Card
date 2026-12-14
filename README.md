# X20+ Vacuum Card

A [Home Assistant](https://www.home-assistant.io/) Lovelace card for the **Xiaomi Robot Vacuum X20+**, with the
"liquid glass" look of the [Glass TV Remote Card](https://github.com/xT4nk/HA-TV-Remote-Card).
One `entity:` is enough: the card finds the robot's other entities by itself.

![X20+ Vacuum Card](docs/screenshot.png)

## Features
- **State** of the robot and of its base: cleaning, returning, washing the mop, drying it (minutes left),
  charging; battery from the robot's battery sensor.
- **Start / Stop** and **Base** (return to base).
- **Base actions**: wash the mop, dry it (or stop drying), empty the dust. Enabled while the robot is docked.
- **Suction** and **mop** modes, one tap each.
- **Last clean**: area, minutes, and the share of your home with `house_area`.
- **Consumables**: main brush, side brush, filter, mop pad, with the hours left; amber at 20 %, red at 10 %.
- **Faults as sentences**: "Empty the dirty water tank" instead of `68`. Red when the robot cannot work
  until you act, amber when it can still clean.
- Vanilla Web Component: no build step, no dependencies, no token, no polling (only the `hass` object).
- Works alone (a view of its own on the phone) or inside other cards: the
  [Floorplan 3D Card](https://github.com/xT4nk/HA-floorplan-3D-card) shows it in the popup of the robot.

## Requirements
- Xiaomi Robot Vacuum X20+ (model `xiaomi.vacuum.c102gl`).
- The official **Xiaomi Home** integration (`xiaomi_home`, from HACS or the
  [Xiaomi repository](https://github.com/XiaoMi/ha_xiaomi_home)). It creates one entity per property and
  action of the robot; the card reads them. Other integrations name their entities differently: give them by hand
  under `entities:`.

## Installation
**HACS** (recommended): open HACS (on Home Assistant 2026.11 and later, the *Marketplace*), search for
*X20+ Vacuum Card*, install it, then reload the browser. Or open it in HACS directly:

[![Open in HACS](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=xT4nk&repository=HA-X20-Vacuum-Card&category=plugin)

**HACS, custom repository** (if the search does not find it): HACS → ⋮ → *Custom repositories* →
this repository's URL, type *Dashboard* → install *X20+ Vacuum Card* → reload the browser.

**Manual**: copy `x20-vacuum-card.js` to `/config/www/`, then *Settings → Dashboards → ⋮ → Resources → Add*:
URL `/local/x20-vacuum-card.js`, type *JavaScript module*.

## Configuration
```yaml
type: custom:x20-vacuum-card
entity: vacuum.xiaomi_xx_123456789_c102gl
house_area: 63          # optional: floor area of the home in m², for "of the home" in the last clean
```

| Option | Default | Description |
|---|---|---|
| `entity` | — (required) | The robot's `vacuum` entity |
| `name` | the robot's name | Title |
| `house_area` | — | Floor area of the home (m²): the last clean shows which share of it was cleaned |
| `full_height` | `false` | `true`: the card fills the screen (for a view of type *Panel* on the phone) |
| `header` | `true` | `false` hides the name and the state pill (when another card shows them, as in a popup) |
| `entities` | found from the robot's device | Give an entity by hand, by role (table below) |

### Roles
The card looks for these entities among the entities of the robot's device (by the end of their id, which
`xiaomi_home` builds from the MIoT property or action). If you renamed one, give it under `entities:`.

| Role | Domain | Id ends with |
|---|---|---|
| `battery` | sensor | `battery_level_p_3_1` |
| `charging` | sensor | `charging_state_p_3_2` |
| `fault` | sensor | `fault_p_2_2` |
| `suction` | select | `mode_p_2_3` |
| `mop` | select | `mop_mode_p_4_5` |
| `area` / `time` | sensor | `cleaning_area_p_4_3` / `cleaning_time_p_4_2` |
| `water` | sensor | `waterbox_status_p_4_6` |
| `dry_left` | sensor | `dry_left_time_p_2_5` |
| `washing` | sensor | `wash_station_p_4_25` |
| `brush_main` / `brush_main_h` | sensor | `brush_life_level_p_9_2` / `brush_left_time_p_9_1` |
| `brush_side` / `brush_side_h` | sensor | `brush_life_level_p_10_2` / `brush_left_time_p_10_1` |
| `filter` / `filter_h` | sensor | `filter_life_level_p_11_1` / `filter_left_time_p_11_2` |
| `mop_pad` / `mop_pad_h` | sensor | `mop_life_level_p_18_1` / `mop_left_time_p_18_2` |
| `wash_mop` | button | `start_mop_wash_a_2_6` |
| `dry_start` / `dry_stop` | button | `start_dry_a_2_8` / `stop_dry_a_2_9` |
| `empty_dust` | button | `start_dust_arrest_a_2_4` |
| `locate` | button | `position_a_7_1` |

## Faults
The robot reports a number (`fault_p_2_2`); the card shows it as a sentence. Codes the card does not know show
as "Fault code N".

Good to know: the fault code is **pushed by the robot** and only the robot clears it. A fault can stay on screen
after you fixed it (emptied the tank), until the robot reports again. Asking Home Assistant to update the entity
does not read it again; reloading the Xiaomi Home integration does.

## Development
```bash
node --check x20-vacuum-card.js
node --test tests/
```

## License
[GPL-3.0-or-later](LICENSE). You can use, study, change and share it; if you share a changed version, it must
stay under the same license, with its source.

Fault meanings partly checked against [Tasshack/dreame-vacuum](https://github.com/Tasshack/dreame-vacuum) (MIT): see
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Not affiliated with or endorsed by Xiaomi or Dreame.
