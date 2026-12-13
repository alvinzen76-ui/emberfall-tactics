# Emberfall Tactics

[![Competition](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)
![Rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/alvinzen76-ui/emberfall-tactics/rank.svg)
![Reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/alvinzen76-ui/emberfall-tactics/reward.svg)

## About

**Emberfall Tactics** is a zero-dependency browser turn-based tactical RPG rendered on a `1280×720` HTML5 Canvas with procedural Web Audio sound effects and deterministic seeded combat. Lead four Vanguard heroes across a 12×9 volcanic valley grid to push back the **Ashen Host** across a three-act campaign:

- **Act I — Ashen Crossing**: Cross the Cinder River bridges and rout the Ashen Host vanguard.
- **Act II — Shattered Watchtower**: Storm the basalt ramparts and break the heavy garrison.
- **Act III — Caldera Sanctum**: Confront and slay the **Ember Warden** boss.

### Vanguard Squad
- **Vael (Emberblade)** — Frontline vanguard (`Dash Strike`: lunge up to 2 tiles onto a foe for a heavy cleave).
- **Lyra (Ashbow)** — Long-range marksman (`Cinder Volley`: rain ember arrows on a target tile and adjacent foes).
- **Orin (Pyre Mage)** — High-damage arcanist (`Ember Blast`: cross-shaped AoE blast piercing `2 DEF`).
- **Sera (Dawn Cleric)** — Battlefield healer (`Sun Mend`: guaranteed heal within range 2, boosted on high ground).

### Tactical Mechanics
- **Elevation & Terrain**: **Basalt Ridge** grants `+2 DMG` and `+10% Hit` against lower ground, `+1` ranged reach, and `+1 DEF`; **Charred Thicket** grants `+2 DEF` and `+10% Avoid` at `2` move cost; **Cinder River** and **Obsidian Ruins** shape chokepoints around bridges.
- **Flanking & Pincer**: Having an ally adjacent to your target grants `+2 DMG`, `+10% Hit`, and `+10% Crit` (`+3 DMG` for an opposite-side pincer).
- **Campaign Progression**: Carry hero HP and cumulative upgrades (**Ember Hearth**, **Forged Steel**, or **Cinder Stride**) between stages.

## How to Play

### Mouse Controls
- **Left Click**: Select a Vanguard hero, move to a highlighted blue tile, cast a skill on a gold/emerald tile, or click a red-range enemy once to lock the combat forecast and click again to strike.
- **Right Click**: Cancel attack confirmation, exit skill targeting, or close an open overlay.

### Keyboard Shortcuts
| Key | Action |
| --- | --- |
| `Tab` | Cycle to the next ready Vanguard hero |
| `A` | Toggle full attack range preview |
| `S` or `1`–`4` | Toggle selected hero skill (or jump to hero slot `1`–`4` skill) |
| `W` | Wait — hold position and end the selected hero's turn |
| `Space` | Wait with the selected hero (or end Player Phase once all heroes have acted) |
| `E` | End Player Phase immediately |
| `Z` | Undo the last movement before attacking or waiting |
| `1`–`3` | Quick-select a campaign upgrade card between battles |
| `M` | Toggle Web Audio SFX mute |
| `H` / `?` | Open or close the Tactical Field Guide overlay |
| `Esc` | Cancel targeting/confirmation or close overlays |

## Screenshots

| Cover — Ashen Crossing (`?shot=cover&seed=7`) | Skill AoE — Ember Blast (`?shot=skill&seed=7`) |
| --- | --- |
| ![Emberfall Tactics Cover](screenshots/1-cover.jpg) | ![Ember Blast AoE Skill](screenshots/2-skill.jpg) |
| **Campaign Route (`?shot=campaign&seed=7`)** | **Victory & Upgrades (`?shot=victory&seed=7`)** |
| ![Campaign Map Route](screenshots/3-campaign.jpg) | ![Victory and Upgrade Cards](screenshots/4-victory.jpg) |

## Run

### Play Locally
Serve the static `game/` directory with any local HTTP server (or open `game/index.html` directly in a desktop browser):

```bash
python3 -m http.server 8000 --directory game
```

Then open `http://localhost:8000/` in your browser. You can also inspect deterministic showcase scenes via query parameters (`?shot=cover&seed=7`, `?shot=skill&seed=7`, `?shot=campaign&seed=7`, `?shot=victory&seed=7`).

### Build Entry Output & Dossier (Node 22+)
`main.ts` uses only the Node 22 standard library and erasable TypeScript (no install or build step). It copies `game/` and `screenshots/` in deterministic code-unit order to `MAKEFUN_OUTPUT_DIR` (default `/output`) and writes `dossier.json` via `vendor/makefun-game.ts`:

```bash
node main.ts
```

To stage into a custom local folder instead of `/output`:

```bash
MAKEFUN_OUTPUT_DIR=./out node main.ts
```
