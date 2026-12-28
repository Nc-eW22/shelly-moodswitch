# MoodSwitch

A Shelly script for a quick pick-me-up: jokes, facts and a daily boost, shown in its own room in the Shelly app.

> **Status: preview (v1.1.0).** Tested on one Pro 4PM (firmware 2.2.2) and in a PC mock (`tools/test_harness.js`).
> What is and is not tested is listed in `TESTS.md`. Not yet checked: a 24 h run, and how long or accented text looks in every app.

![MoodSwitch room picture (artwork)](docs/moodswitch-room.jpg)

## What you get
Nine virtual components in one group called **MoodSwitch**:

| Component | Type | What it does |
|---|---|---|
| Punchline | text | The current joke |
| Make Me Laugh | button | New joke now |
| Joke Style | dropdown | Everyone, Kids, Christmas, Grown-ups |
| Did You Know? | text | The current fact |
| Surprise Me | button | New fact now |
| World or Local | dropdown | World facts, or facts about places near the device |
| Daily Boost | text | A quote, a piece of advice or an affirmation |
| Inspire Me | button | New boost now |
| MoodSwitch | group | Holds the eight above |

Schedule: a new joke every hour, a new fact and boost each morning (from `MORNING_HOUR`), and any of them on demand.

## Needs
- A Shelly with scripting and virtual components, with **9 free component slots** (the device maximum is 10)
- Firmware **2.0.0 or later** (managed `@meta` components)
- Firmware **2.2.0 or later** for the group to fill itself; otherwise add the members to the group by hand
- Internet access, the correct time, and a saved device location (for local facts)

## Install
1. On the device, open **Scripts** and create a new script.
2. Paste all of `scripts/moodswitch.js`. The `@meta` comment must stay the first thing in the file.
3. Set `ADULT` (see below), save and start. Enable "run on startup".
4. In the Shelly app make a room called MoodSwitch, add the group. The icons set themselves; upload the room picture by hand.

## Known issues (v1.1.0)
- On the one device tried so far (Pro 4PM, firmware 2.2.2) the firmware **ignores the group declared in @meta**, so the script creates the group itself at start (and refreshes its members every start). If a firmware does create it from @meta, the script finds it by name and only sets its members. The group is not owned by the script: deleting the script leaves an empty MoodSwitch group to delete by hand.
- The first start takes a few seconds while the app creates the components; the script waits for them (the log says "Waiting for components").
- Keep the `@meta` comment under about 1 KB: the device silently ignores roles past about 1100 bytes (the Santa tracker found the same). That is why the icon links are set by the script and not in `@meta`.
- The device lists components 8 at a time, so the script reads every page when it looks for its group.
- mJS has no `Array.concat` and some other methods; `tools/test_harness.js` checks the script does not use them.

## Settings (top of the code)
| Setting | Default | Meaning |
|---|---|---|
| `ADULT` | `true` | `false`: grown-up sources are never called. The menu option stays, but choosing Grown-ups gives Everyone jokes instead |
| `MORNING_HOUR` | `7` | Hour from which the daily fact and boost refresh |
| `MAX_LEN` | `240` | Longer replies are trimmed (a text component holds 255 bytes) |

With children using the app, set `ADULT = false`.

## Icons
The script sets each component's icon at start from `ICON_URL` (top of the code), which points at the files below in this repo, so the device needs internet access to GitHub and the app loads them from there. Set `ICONS = false` to leave icons alone, or change `ICON_URL` to host your own copies. The icons are about 50 KB each at 256 px; if they are slow in the app they can be shrunk.

| File | Component |
|---|---|
| `icons/00-moodswitch-group.png` | MoodSwitch group |
| `icons/01-punchline.png` | Punchline |
| `icons/02-make-me-laugh.png` | Make Me Laugh |
| `icons/03-joke-style.png` | Joke Style |
| `icons/04-did-you-know.png` | Did You Know? |
| `icons/05-surprise-me.png` | Surprise Me |
| `icons/06-world-or-local.png` | World or Local |
| `icons/07-daily-boost.png` | Daily Boost |
| `icons/08-inspire-me.png` | Inspire Me |

`docs/moodswitch-room.jpg` is the room picture. It is artwork, not a screenshot.

## Data sources
When an option has several sources they are used in turn, and the next one is tried if one fails or answers in an unexpected shape.

| Option | Sources |
|---|---|
| Everyone | icanhazdadjoke, Official Joke API, Chuck Norris (dev category) |
| Kids | icanhazdadjoke, JokeAPI Pun (safe mode) |
| Christmas | JokeAPI Christmas (safe mode), icanhazdadjoke search |
| Grown-ups | JokeAPI Misc and Dark (racist and sexist jokes blocked) |
| World | Useless Facts, Cat Facts |
| Local | Wikipedia geosearch, 10 km around the device location |
| Boost | ZenQuotes, Advice Slip, Affirmations.dev |

These are free public services that can change or go away. Joke and fact content comes from them and is not reviewed by this project.
ZenQuotes allows only a few requests per half minute; the script asks rarely and falls back to the other sources when it is limited.
Check each service's terms before you rely on it for anything public.

## Privacy
- **Local facts send the device's saved coordinates to Wikipedia** (the geosearch query). Pick "World" if you do not want that.
- Every request also reaches the service's server from your internet connection, as with any web request.
- Nothing is stored outside the device, and the script sends no personal data apart from the above.

## Testing
`node tools/test_harness.js` runs the script against a mock of the Shelly script API (no device needed).
`node tools/test_harness.js --live` also calls each source once and checks the reader against the real reply.
The mock cannot prove memory use, TLS, event limits or how the Shelly app displays the text: those need a real device.

## Licence
MIT, see `LICENSE`.
