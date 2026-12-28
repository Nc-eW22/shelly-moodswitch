# MoodSwitch: TESTS

First device run 2026-12-27 on a Pro 4PM (FW 2.2.2), script v1.0.4. Test one function at a time, then one combined run.
"PC" = `tools/test_harness.js` (mock of the Shelly script API, run 2026-12-27 on script v1.1.0: 65 passed, 0 failed offline).
A mock cannot prove memory, TLS, event limits or how the app shows text. Those stay NOT TESTED until a device run.

| # | Test | Result |
|---|---|---|
| 1 | Each API: one live call, reply matches its reader | **PC, 2026-12-27:** 12 of 13 sources answered 200 and their reader returned text (icanhazdadjoke x2, Chuck Norris, JokeAPI x3, Useless Facts, Cat Facts, Wikipedia, ZenQuotes, Advice Slip, Affirmations). **Official Joke API: HTTP 503 on 4 tries in 15 min, shape never seen**: the reader follows the documented shape (`setup`, `punchline`) but is UNVERIFIED; fallback to the next source covers it. Wikipedia tested with a generic coordinate (London), not the device's. |
| 2 | Script starts, creates 9 components, group is filled | PC: asks for the 8 handles, `@meta` first and declares 9 (8 + group), no emoji in names. **Device: PARTLY.** 8 of 9 components created and the script runs. **FW 2.2.2 ignores the group in `@meta`** (also on a clean delete-and-reinstall), so v1.0.4 creates it by RPC at start (`Virtual.Add` + `Group.Set`, the pattern from the WC2026 tracker): group:200 "MoodSwitch" with all 8 members in order; a restart reuses it, no duplicate. 9 of 10 slots used. Two faults found on the device and fixed: (a) the first start crashed because the components appear one by one over about 2 s, so `Script.getVcHandle` was still empty (v1.0.3 waits and retries); (b) a 1344-byte `@meta` lost its last roles (7 of 8 created), a 1145-byte one lost the group only; at 1055 bytes still 8. Keep `@meta` under 1090 bytes (guarded in the harness). |
| 3 | Each button and menu option returns text | PC: all 3 buttons, 4 styles, 2 scopes return text (mock replies). **Device: all 3 buttons, all 4 styles and both scopes returned text (Make Me Laugh, Surprise Me, Inspire Me, Kids, Christmas, Grown-ups, Everyone, World, Local with Wikipedia).** Triggered by RPC, not by tapping in the app. |
| 4 | `ADULT = false` + Grown-ups: no request in the log | PC: no HTTP call made. Device 2026-12-28 (test build, ADULT=false): log "ADULT is false, using Everyone", only Everyone sources were called, no JokeAPI grown-up URL. |
| 5 | Unreachable source falls back to the next | PC: error code, HTTP 503, HTTP 429 and an unexpected reply shape all fall through to the next source; all sources down keeps the old text and the queue does not stick. Device 2026-12-28: a dead host (Host not found, and a 10 s timeout) and the Official Joke API HTTP 503 both fell through to the next source and a joke arrived. |
| 6 | Local facts with and without a saved location | PC: with location (request carries the coordinates), without (hint, no request), no pages nearby (friendly line). Device 2026-12-28: no location gives "Set the device location to get local facts." with no request; a real lookup that found no pages gave "No local facts found nearby." (that test used French Wikipedia, which answered "too busy" from the PC at the time, so it is not proof of the English path, which worked on 2026-12-27). |
| 7 | Long and non-English replies display correctly | PC (byte-string mock): 600 letters, no spaces, accents, CJK and emoji all end at most 255 bytes, valid UTF-8, never just "...". v1.0.0 failed this (no spaces gave "..."). Device 2026-12-28 (French Wikipedia random page): accents came back correct from the device and the long one ended with "..." at 240 bytes. **How the Shelly app displays them: NOT TESTED** |
| 8 | Kids and Christmas options checked for suitability | NOT TESTED beyond one sample reply each (safe-mode on both JokeAPI URLs; the dad-joke sources have no filter). Needs a read-through of many replies by Nick before kids use it. |
| 9 | Memory (`Script.GetStatus`) stable over 24 h | Started: used 6.5-7.0 KB of 25.2 KB, peak 15.8 KB (after a Wikipedia local reply). **24 h: NOT TESTED** |

## Other checks
- **ZenQuotes limit:** after 5 quick calls the 6th and 7th returned **HTTP 429** (so the script falls back). The old behaviour of a 200 reply with a "Too many requests" text as the quote is handled in the reader but was not seen: UNVERIFIED.
- **5 `.on()` handlers vs the documented limit of 5 subscriptions:** the script uses exactly 5. Whether `.on()` on virtual components counts is UNVERIFIED. Do not add more. Device test.

- **Device log:** HTTPS to all tried hosts works from the Pro 4PM. The log shows a start line and one Fetching line per request. No reboot or offline happened when the script started (uptime unbroken).
- **Not tested on device:** the app view of long and non-English text, tapping the buttons in the Shelly app, the room and icons.

## v1.1.0 (2026-12-28): icons set by the script
- PC: icon link per component with view and titles kept, group icon, ICONS = false, failing config call, group check reads all pages, no mJS-missing methods (65 passed).
- Device (Pro 4PM, FW 2.2.2): all 8 components and the group show the icon link in their config after start; group has 8 members; script memory about 8.3 KB of 25.2 KB. A first deploy crashed (Array concat does not exist in mJS) and another showed the group check missed the 9th component because the device lists 8 per page; both fixed and covered by tests.
- **Not tested:** whether the Shelly app shows the icons (256 px, about 50 KB each).
