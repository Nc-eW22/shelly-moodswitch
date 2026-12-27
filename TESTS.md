# MoodSwitch: TESTS

Nothing has run on a Shelly yet. Test one function at a time, then one combined run.
"PC" = `tools/test_harness.js` (mock of the Shelly script API, run 2026-12-27 on script v1.0.1: 45 passed, 0 failed offline).
A mock cannot prove memory, TLS, event limits or how the app shows text. Those stay NOT TESTED until a device run.

| # | Test | Result |
|---|---|---|
| 1 | Each API: one live call, reply matches its reader | **PC, 2026-12-27:** 12 of 13 sources answered 200 and their reader returned text (icanhazdadjoke x2, Chuck Norris, JokeAPI x3, Useless Facts, Cat Facts, Wikipedia, ZenQuotes, Advice Slip, Affirmations). **Official Joke API: HTTP 503 on 4 tries in 15 min, shape never seen**: the reader follows the documented shape (`setup`, `punchline`) but is UNVERIFIED; fallback to the next source covers it. Wikipedia tested with a generic coordinate (London), not the device's. |
| 2 | Script starts, creates 9 components, group is filled | PC: asks for the 8 handles, `@meta` first and declares 9 (8 + group), no emoji in names. **Device: NOT TESTED** (creation of components, group fill on FW 2.2.0+) |
| 3 | Each button and menu option returns text | PC: all 3 buttons, 4 styles, 2 scopes return text (mock replies). **Device: NOT TESTED** |
| 4 | `ADULT = false` + Grown-ups: no request in the log | PC: no HTTP call made. Device: NOT TESTED |
| 5 | Unreachable source falls back to the next | PC: error code, HTTP 503, HTTP 429 and an unexpected reply shape all fall through to the next source; all sources down keeps the old text and the queue does not stick. Device: NOT TESTED |
| 6 | Local facts with and without a saved location | PC: with location (request carries the coordinates), without (hint, no request), no pages nearby (friendly line). Device: NOT TESTED |
| 7 | Long and non-English replies display correctly | PC (byte-string mock): 600 letters, no spaces, accents, CJK and emoji all end at most 255 bytes, valid UTF-8, never just "...". v1.0.0 failed this (no spaces gave "..."). **How the app displays them: NOT TESTED** |
| 8 | Kids and Christmas options checked for suitability | NOT TESTED beyond one sample reply each (safe-mode on both JokeAPI URLs; the dad-joke sources have no filter). Needs a read-through of many replies by Nick before kids use it. |
| 9 | Memory (`Script.GetStatus`) stable over 24 h | NOT TESTED (device only) |

## Other checks
- **ZenQuotes limit:** after 5 quick calls the 6th and 7th returned **HTTP 429** (so the script falls back). The old behaviour of a 200 reply with a "Too many requests" text as the quote is handled in the reader but was not seen: UNVERIFIED.
- **5 `.on()` handlers vs the documented limit of 5 subscriptions:** the script uses exactly 5. Whether `.on()` on virtual components counts is UNVERIFIED. Do not add more. Device test.
