# Match options: stipulations, production notes and match plans (MTCH7)

This page is started by MTCH7-02. MTCH7-01 (the catalogs) and MTCH7-03/04 (the
modifiers and the editor) add their own sections.

## Where options live

A match's options have one shape, whether they sit in the save, in the Match
lab's draft or on a show night:

| Field            | Type                | Rules                                                                 |
| ---------------- | ------------------- | --------------------------------------------------------------------- |
| `stipulationKeys` | `ContentKey[]`      | unique; the first is the main stipulation                             |
| `noteKeys`        | `ContentKey[]`      | unique; at most 6 (`MAX_NOTES_PER_MATCH`, a schema ceiling)           |
| `spotPersonIds`   | `PersonId[]`        | unique; at most 4 (`MAX_SPOT_WORKERS`); each competes in the match; none without a note |
| `planKey`         | `ContentKey \| null` | the match plan, or none                                               |

**In the save.** They are fields of `segments.match`
(`MatchDetailsSchema`). `noteKeys`, `spotPersonIds` and `planKey` default to
`[]`, `[]` and `null`, so a save written before MTCH7-02 loads with no options.
`spotPersonIds` is a ref to `people`, and the `spotWorkersCompete` invariant
reports `segments.spotWorkerNotCompeting` (a spot worker who is not a
`competitor` participant of the segment) and `segments.spotWorkersWithoutNote`.
The playable limits (how many notes a booker may give) are tunables in
MTCH7-03/04; the schema numbers are only ceilings.

**In the draft.** `match.preview`, `match.previewBatch` and `match.simulate` take
an optional `options` with the same four fields (each defaulting to empty or
`null`), so every existing lab call rates as it did. `SegmentRatingInput.options`
carries the same shape into the rater; `ratingInputFromSegment` fills it from the
stored `segment.match`. A stored segment and a lab draft therefore reach the
modifiers identically.

**Reading them.** Every MTCH7 modifier calls
`segmentOptionsOf(segmentMatch, catalogs, policy)`
(`systems/match/options/segmentOptions.ts`) and never reads the keys itself. It
resolves keys in the segment's order, skips unknown keys and lists them in
`unknownKeys` (a mod may remove an entry under an existing save, so this never
throws), and returns the spot workers as stored.

**Simple inputs.** When `policy.simpleInputs` is on (a rival under
`ai.simpleBookingInputs`, D-01), `segmentOptionsOf` returns no notes and no plan
and sets `dropped.notes` / `dropped.plan`. Stipulations still count: they are
part of the match, not a booking nicety. A modifier that sees something dropped
calls `simpleInputsNote(calc, dropped)` (`options/policyLine.ts`), which adds
"Rival rules: production notes and match plans are ignored (simple booking
inputs)" once per stage trace, so the Why? panel says why a rival's notes did
nothing. MTCH7 never branches on "is AI".
