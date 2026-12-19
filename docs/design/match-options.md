# Match options

A match is a match type plus sides. Bookers make one special in three ways, and this feature (MTCH7) adds all three:

- a **stipulation**: the rules it is booked under (hardcore, a steel cage, an endurance match);
- a **production note**: what the booker asks of it on top (a major spot, a stunt, an elaborate entrance, special effects, "let it get chaotic", "keep it safe");
- a **match plan**: what the match is meant to be (a technical showcase, a sprint, a size mismatch, passing the torch). A plan folds the older ideas of "purpose" and "story" into one concept.

MTCH7-01 ships the three catalogs as validated data, the loader wiring, the content checks and the public `match.options` query. The formulas that read the fields come later (MTCH7-03 to MTCH7-05), and the lab panel that lists them in MTCH7-06. Nothing changes on screen yet.

## Catalogs

Each catalog is a pack record kind, snapshotted into `meta.catalogs` at new game keyed by content key:

- `stipulation`: pack file `catalogs/stipulations.json`, snapshot key `stipulations`, content key such as `stipulation.hardcore`;
- `productionNote`: pack file `catalogs/notes.json`, snapshot key `productionNotes`, content key such as `note.major-spot`;
- `matchPlan`: pack file `catalogs/match-plans.json`, snapshot key `matchPlans`, content key such as `plan.sprint`.

Pack files hold keys without a prefix (`hardcore`); the snapshot holds the content key and every field filled in. A game started before match options existed has none of the three catalogs; `match.options` then reports `available: false`.

### Where the schemas live

The runtime schemas are in `packages/engine/src/model/option-catalogs/` (`parts.ts`, `stipulations.ts`, `notes.ts`, `plans.ts`), because `model/catalogs.ts` builds the snapshot schema from them and the model must never import from `systems/`. The files in `systems/match/catalog/` re-export them for the match system. The model folder may import only zod, `model/primitives` and leaf modules that do not lead back to `model/catalogs.ts` or `model/world-meta.ts`: `entities/push`, `entities/promotion-style`, `entities/person`, `entities/participant`, `entities/entity-refinements` and `duration-class`. Importing `entities/employment` there closes an import cycle.

### Effects are structured fields, never strings

Every effect is a typed field with a range. There is no free-text modifier list: a string-matched modifier quietly stops working when a spelling drifts, and a typed field cannot. The coverage test (`optionCoverage.test.ts`) walks each schema's effect fields and asserts the shipped content sets each one to a non-neutral value in at least one entry.

### Style rule: bonus only

A ring style that suits a stipulation, plan or match earns a bonus; a style that does not suit it earns **no bonus and never a penalty**. So `styleFit.disfavoured` reads as neutral, and a style requirement in a plan has `missedFactor` 1 and a `metFactor` above 1 for the bonus (the schema refuses any other `missedFactor`). Penalties stay for things that are not style: a trait that refuses a stipulation (`refusesHardcore` in a hardcore match), a non-wrestler booked to wrestle, wrestling hurt or tired, bad chemistry, and a plan the match cannot meet such as a size gap.

### Stipulation fields

- `key`: content key with the `stipulation.` prefix.
- `name`: string, 1-40 characters.
- `summary`: string, 1-160 characters, player text.
- `tags`: list of `weapons`, `hardcore`, `technical`, `endurance`, `spectacle`, `comedy`.
- `crowd`: `{ factor, add }`, factor 0.5-1.5 (1), add -10..10 (0).
- `workRate`: `{ factor, add }`, as `crowd`.
- `durationShift`: -1, 0 or 1 for a shorter, unchanged or longer slot class (0).
- `risk`: `{ injury, fatigue, wear }`, each 0-4 (1).
- `styleFit`: `{ favoured, disfavoured }`, ring styles; the two lists must not overlap.
- `traitReactions`: list of `{ traitKey, reaction }`, `loves` or `refuses`; a trait appears once.
- `promotionStyleFit`: promotion style to number, 0-2; a style left out reads as 1.
- `eligibility`: see below; `minSides ≤ maxSides` and `minCompetitors ≤ maxCompetitors`.
- `finishRules`: `{ denyCategories, requireMethodKeys }`; `denyCategories` are finish categories and the methods are method keys.
- `expectsNotes`: list of the notes the stipulation is built around.
- `excludes`: list of the stipulations it cannot be booked with; must be symmetric.

`eligibility` holds the optional `minSides`, `maxSides`, `minCompetitors`, `maxCompetitors`, `matchTypeKeys` and `minPush`. In a pack file, fields that mean "no change" may be left out; the loader fills them in.

### Production note fields

- `key`, `name`, `summary`: as stipulations, with the `note.` prefix.
- `crowd`: `{ add }`, -10..10 (0).
- `workRate`: `{ factor, add }`, as stipulations.
- `blendTowardCrowd`: number, 0-1 (0).
- `longSlotPenalty`: number, 0-20 (0).
- `pyroCapped`: boolean; special effects cap how much the note may add (false).
- `spotWorkers`: `{ min, max }` or null, 1-4 each, `min ≤ max`; null when the note is about the whole match.
- `risk`: `{ injury, fatigue, wear }` for every competitor, each 0-4 (1).
- `spotRisk`: `{ injury, fatigue, wear }` for the spot workers only; must be neutral when `spotWorkers` is null.
- `keepItSafe`: boolean (false).
- `baseCost`: integer, 0-10,000,000 whole currency units; converted with `fromWhole`.
- `excludes`: list of the notes it cannot be booked with; symmetric.

### Match plan fields

- `key`, `name`, `summary`: as stipulations, with the `plan.` prefix.
- `statWeights`: attribute to number. The attributes are `ringwork`, `psychology`, `stamina`, `safety`, `athleticism`, `charisma` and `presence`; each 0-3, at least one above 0.
- `requirements`: list, see below; an empty list is a plan any card can use.
- `durationFit`: `{ best, poorFactor, poorLabel }`; `best` is a non-empty list of `short`, `standard`, `long`; `poorFactor` 0-1; `poorLabel` at most 60 characters.
- `promotionStyleFit`: promotion style to number, 0-2.
- `traitReactions`: as stipulations.
- `risk`: `{ injury, fatigue, wear }`, each 0-4 (1).
- `reuse`: `{ lookbackShows }`, integer 0-20. **0 means the plan never decays**; it is never read as a default.

Each requirement has a `kind`, a player `label` and a `missedFactor` (0-1). The kinds and their fields:

- `sizeGap`: `minHeightGapCm`, `minWeightGapKg`; either gap met is enough, at least one above 0.
- `pushGap`: `minSteps` 1-4.
- `ageGap`: `minYears` 1-40.
- `heavyweights`: `minWeightKg`.
- `styles`: `anyOf` (ring styles), `minCount`, `metFactor` 1-1.5; `missedFactor` must be 1.
- `distinctStyles`: `minCount` 2-6, `metFactor` 1-1.5; `missedFactor` must be 1.
- `starPower`: `minCount`, `minPopularity` 0-100.
- `history`: `recentShows` 1-20.
- `notePresent`: `noteKeys`, met when any of these notes is on the match.

`notePresent` names its notes `noteKeys`, not `anyOf` like the style requirement, so the loader's reference check can tell note references from ring styles.

Ring styles, traits, pushes and promotion styles come from the model (`RingStyleSchema`, `TraitKeySchema`, `PushSchema`, `PromotionStyleSchema`); they are never declared again.

### Catalog numbers are content, not tunables

The numbers in these catalogs are formula **inputs**. A pack author owns them, and a trace cites them as "Catalog: <name>". Global scales, caps and the cost scale are **tunables**, added with the formulas in MTCH7-03 to MTCH7-05. Reviewers should not flag a catalog number as a magic number.

## Checks

`checkOptionCatalogs(catalogs)` (`systems/match/catalog/optionChecks.ts`) returns one issue per problem, nothing throws. `validate:world` runs it in its `segment-keys` rule, and a unit test runs it on the shipped data:

- every entry parses with its schema, sits under its own key, and no two entries share a key;
- `excludes` is symmetric (A excludes B means B excludes A), and no entry excludes itself;
- `denyCategories` are known finish categories;
- a stipulation never expects two notes of which one excludes the other;
- keys an entry names exist in their catalog;
- at least one plan has no requirements, so there is always a plan any card can use.

The loader's reference check covers `expectsNotes`, `excludes`, `eligibility.matchTypeKeys`, `finishRules.requireMethodKeys` and `notePresent.noteKeys` before a world is built.

## The match.options query

`match.options` (args `{}`) lists every stipulation, note and plan for the lab and booking:

```
{ available, stipulations, notes, plans, limits: { maxStipulations, maxNotes } }
```

Each option carries `key`, `name`, `summary`, `tags`, `chips` and `excludes`. Notes add `baseCost` (cents) and `spotWorkers`; stipulations add `expectsNotes`; plans add the requirement `label`s. The catalogs are public: every viewer sees the same list.

**Effect chips** (`effectChipsOf` in `options/chips.ts`) are derived from the entry, never stored. A chip is `{ label, direction }` with the label one of Crowd, Work rate, Longer, Shorter, Injury risk, Fatigue, Wear, Costs money or Needs spot workers, in that order, and only for fields that are not neutral. `direction` is `up`, `down`, or `neutral` (a plain marker, such as Needs spot workers, or a factor and a step that pull opposite ways).

A game started before match options existed has none of the three catalogs: the result says `available: false` with empty lists, and the lab panel says "This save was started before match options existed. Start a new game to use them."

`limits` holds the most stipulations and notes one match may carry. Until the MTCH7 tunables own them, they are the constants in `options/queries.ts` (`OPTION_LIMITS`).

## Stipulation effect

`stipulationEffect` (`formulas/stipulationEffect.ts`) takes the work rate or the crowd before stipulations and returns it after them. For each stipulation, in segment order:

```
share           = first stipulation ? 1 : match.stipulation.secondaryShare
effectiveFactor = 1 + (factor − 1) × match.stipulation.effectScale × promotion fit × share
value           = value × effectiveFactor + add × match.stipulation.effectScale × share
```

`factor` and `add` are the stipulation's catalog numbers for the part being moved. The promotion fit is its `promotionStyleFit` for the show's promotion style, 1 when left out. It scales the distance from neutral, so a fit below 1 weakens an effect and never flips it.

The crowd also loses points, whatever the effect scale:

- `match.stipulation.missingNotePenalty` for each stipulation that expects production notes and has none of them ("Ladder match with no major spot or stunt");
- `match.stipulation.belowPushPenalty` per worker below the card position a stipulation expects ("Elimination Cage expects bigger names: 2 workers below upper card").

Nothing is clamped here; the work rate and crowd stages do that.

## Style fit

`styleFit` (`formulas/styleFit.ts`) gives the work rate one stipulation's favoured styles add:

```
delta = match.stipulation.effectScale × share × (favoured workers × match.stipulation.styleFitBonus) / workers
```

`workers` is everyone in the match. Styles only ever add a bonus: a disfavoured style counts the same as a neutral one, and the trace says the worker "gets no style bonus here". There is no style penalty tunable.

## Trait reactions

`traitReaction` (`formulas/traitReaction.ts`) gives the work rate that loving or refusing something about a match adds or costs:

```
delta = (loves × match.traitReaction.loves − refuses × match.traitReaction.refuses) / competitors
```

Each reacting worker has a line of their own ("<name> refuses hardcore −6"). The result is already averaged over the competitors, so it belongs to the match's work rate and must not also run per worker. It reads public traits only and never changes morale. Match plans use the same formula (MTCH7-05).

The three formulas are not yet part of the rating: registering them as rating modifiers is the rest of MTCH7-03.

## Where options live

MTCH7-02 stores a match's options. They have one shape, whether they sit in the
save, in the Match lab's draft or on a show night:

| Field             | Type                 | Rules                                                                                   |
| ----------------- | -------------------- | --------------------------------------------------------------------------------------- |
| `stipulationKeys` | `ContentKey[]`       | unique; the first is the main stipulation                                               |
| `noteKeys`        | `ContentKey[]`       | unique; at most 6 (`MAX_NOTES_PER_MATCH`, a schema ceiling)                             |
| `spotPersonIds`   | `PersonId[]`         | unique; at most 4 (`MAX_SPOT_WORKERS`); each competes in the match; none without a note |
| `planKey`         | `ContentKey \| null` | the match plan, or none                                                                 |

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

## Plan requirements

MTCH7-05. `checkRequirement(req, cast, context)` (`systems/match/options/planRequirements.ts`) checks one requirement of a match plan and returns `{ kind, label, met, detail, factor }`. `cast` is the match's **competitors**, each with their side; `context` gives the show's promotion, the draft's date, the show's region, the notes on the match and (for a booked match) the show itself.

The gaps and `history` are measured over pairs on **opposing sides**, so partners never count against each other:

| Kind             | Measured                                                                                                                                                                                                                    | Met when                                 |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| `sizeGap`        | the largest height gap and the largest weight gap between opponents                                                                                                                                                         | either asked gap (above 0) is reached    |
| `pushGap`        | the largest gap in push rank between opponents: main event 4, upper card 3, mid card 2, lower card 1, enhancement 0, from the active employment with the show's promotion                                                   | the gap is at least `minSteps`           |
| `ageGap`         | the largest gap of `ageInYears(birthDate, date)` between opponents                                                                                                                                                          | the gap is at least `minYears`           |
| `heavyweights`   | the competitor count and the lightest competitor                                                                                                                                                                            | 2 or more, each at `minWeightKg` or more |
| `styles`         | competitors whose ring style is in `anyOf`                                                                                                                                                                                  | at least `minCount`                      |
| `distinctStyles` | different ring styles among the competitors                                                                                                                                                                                 | at least `minCount`                      |
| `starPower`      | competitors with `regionalPop[show region]` at `minPopularity` or more                                                                                                                                                      | at least `minCount`                      |
| `history`        | opposing pairs that share an active storyline of the promotion (`storylines.byMember`), hold a `rivals` bond (`relationships.byPair`), or faced each other in a match on the promotion's last `recentShows` completed shows | any pair does                            |
| `notePresent`    | the notes on the match                                                                                                                                                                                                      | any of `noteKeys` is there               |

A worker with no active employment at the show's promotion (or with push `none`) is left out of the push gap, and the detail says so: "Push gap 0 steps (needs 2); left out, not on the roster: <name>". The recent shows for `history` are picked as in [Plan reuse](#plan-reuse), leaving out the match's own show.

`detail` shows the measured value next to the threshold, for example "Height gap 39 cm (needs 20) or weight gap 82 kg (needs 40)" or "Age gap 9 years (needs 10)". With an empty world (no shows run, no storylines, no bonds) `history` honestly reads "No shared storyline, rivalry or recent meeting between opponents".

**Factor.** 1 when met, the catalog's `missedFactor` when missed. Styles only ever add a bonus (owner rule, 2026-11-12): a met `styles` or `distinctStyles` requirement gives its `metFactor`, and a missed one gives 1 whatever the catalog says. `planFit` multiplies the factors in, with a "Missed: <label>" line for each miss.

**Trace.** Each check is a decision (`startDecision<'met' | 'missed'>`) labelled with the requirement's label, with the measured detail as its rule; `factor` wraps that decision in an input node holding the number, so it replays and the Why? panel can open the decision.

Only public facts are read: height, weight, push, age, ring style, regional popularity, storylines, bonds and past cards. Never `development` or hidden vices.

## Plan reuse

MTCH7-05. A plan wears out when it is used again and again. `countPlanUses(read, { promotionId, planKey, lookbackShows, date, eventInstanceId, segmentId })` (`systems/match/options/planReuse.ts`) returns `{ inRecentShows, onThisCard, total }`:

- **Recent shows.** The promotion's shows (`eventInstances.byPromotion`) that are `completed` and dated on or before the draft's date, newest first with ties broken by id, leaving out the match's own show; the first `lookbackShows` of them. Every match segment on them (`segments.byEventInstance`) with this `planKey` counts once.
- **This card.** Every other match segment on the match's own show with the same plan. The match itself (`segmentId`) never counts. A lab draft has no show (`eventInstanceId` null), so only recent shows count.
- **Lookback 0.** The plan never decays: nothing is looked up and every count is 0, same-card repeats included.

Unlike the older design in notes 01 §5.5, repeats on the same card count. Only indexes are read, never a scan of `segments`, so the cost grows with the lookback and the card, not with the save.

`planReuseFactor` (`formulas/planReuse.ts`) turns the total into the factor: 1 for 0 uses, `match.plan.reuseFactor1` for 1, `match.plan.reuseFactor2` for 2 and `match.plan.reuseFactor3Plus` for 3 or more, with the line "Used 1× in recent shows and 1× on this card".

## Production notes

MTCH7-04. A production note is what the booker asks of the crew and the
workers: a major spot, a stunt, an elaborate entrance, special effects, "let it
get chaotic" or "keep it safe". Each moves work rate and crowd, some change
risk, and most cost money. The numbers live in the catalog (see
[Production note fields](#production-note-fields)); the scales and caps are the
`Production notes` tunables.

### Note effect

`noteEffect` (`systems/match/formulas/noteEffect.ts`) gives the work rate or
crowd stage value after every note. With `s = match.notes.effectScale`, per
note in segment order:

```
work rate:  value = value × (1 + (factor − 1) × s) + add × s
            then, if blendTowardCrowd > 0:
            value += (max(crowdBefore, value) − value) × min(1, blendTowardCrowd × s)
crowd:      value += add × s × pyroShare
            pyroShare = pyroCapped ? min(1, pyroLevel / match.notes.effectsFullPyro) : 1
both:       value −= longSlotPenalty × s, in a long slot only
```

Each note leaves a "Production note: <name>" line. The chaotic blend ("Chaotic:
the crowd's energy carries the match") pulls work rate toward a higher crowd
score; its strength is capped at 1, so even at a large effect scale the work
rate meets the crowd and never passes it. A long slot adds "Chaos is hard to
sustain in a long slot". Nothing is clamped here: the stages keep their own
finish after every modifier.

### Pyro cap

Special effects (`pyroCapped: true`) are capped by the promotion's pyro
production level (`promotions.production.pyro`, 0..10). They reach full
strength at `match.notes.effectsFullPyro` (6) and give a share below it, with
the line "Special effects capped by pyro <level>/<full>". At pyro 0 they add
nothing and the line says "No pyro budget: effects add nothing". Production is
a visible ceiling: the lab warns before the show (see below).

### Spot workers

A note with `spotWorkers` (the major spot) needs between `min` and `max` of the
match's competitors named in `spotPersonIds`. Its `spotRisk` reaches only them,
as a risk contribution with the source "<note name> (spot workers)"; its `risk`
reaches every competitor. "Keep it safe" only switches MTCH4's keep-it-safe on
(`keepItSafe: true`, no multipliers), so its factors are applied once, by
MTCH4. `noteRiskContributions` (`options/noteRisk.ts`) builds these; nothing is
applied here.

### Note issues

`noteIssues(draft, notes, tunables)` (`options/noteIssues.ts`) returns
`OptionIssue`s (`{ code, severity, message }`, `options/issues.ts`). The lab
shows them before the show; booking refuses the errors (MTCH7-07).

| Code                          | Severity | When                                                                                          |
| ----------------------------- | -------- | --------------------------------------------------------------------------------------------- |
| `note.tooMany`                | error    | more notes than `match.notes.maxPerMatch`                                                     |
| `note.conflict`               | error    | two notes that exclude each other (once per pair)                                             |
| `note.spotWorkersMissing`     | error    | a spot note with fewer spot workers than its `min`                                            |
| `note.tooManySpotWorkers`     | error    | a spot note with more spot workers than its `max`                                             |
| `note.spotWorkerNotCompeting` | error    | a spot worker who is not a competitor (the same rule as the save)                             |
| `note.noPyro`                 | warning  | special effects with pyro 0: "Your promotion has no pyro budget: special effects add nothing" |

## Note costs

### Note cost

`noteCost` (`systems/match/formulas/noteCost.ts`) is the one cost formula:

```
cost = baseCost × match.notes.costFactor.<importance> × match.notes.costScale
```

`baseCost` is whole currency units in the catalog and is converted with
`fromWhole`; the result is rounded to whole units and returned in cents, with
trace unit `money`. The importance factors are house 0.25, minor 0.5, regular 1,
major 1.75 and flagship 2.5, so a major spot (12,000) costs 12,000 at a regular
show and 30,000 at a flagship. A note that costs nothing says "No production
cost".

`noteCostsOf(segmentOptions, importance, tunables)` (`options/noteCosts.ts`)
gives one `{ noteKey, name, amount, trace }` row per note, in segment order,
leaving out notes that cost nothing. Notes the rival shortcut dropped are not in
`segmentOptionsOf`'s notes, so a rival is never billed for a note that did
nothing.

A note's cost is **charged once, through the ledger, when the show runs**
(MTCH7-07, through ECO1's `postMoney`). Until then `NOTE_COSTS_CHARGED` is
`false` and the lab shows the amounts as "would cost".

## Duration shift

MTCH7-03 (D-10). An Endurance Match or Best of Three Falls makes a match run one
duration class longer, and Quickfire makes it run one class shorter. Stamina and
psychology demands then follow the new class, and the booker still never enters
minutes. The shift is the stipulation's catalog `durationShift` (−1, 0 or +1).

**Where it is counted.** `durationShiftsOf(stipulations)`
(`systems/match/options/durationShifts.ts`) turns a match's stipulations into
`{ label, steps }` lines, one per stipulation in the segment's order and labelled
with its name. MTCH1's `durationClassOf({ role, matchType, booked?, shifts? })`
(`systems/match/slots.ts`) takes them as the optional `shifts` input:

1. Start from the role's class, or the time the booker set (EVT4-08).
2. Add up the match type's own shift and every stipulation's steps.
3. Keep the sum between −1 and +1: "a slot moves at most one duration class".
   This limit is a fixed rule (a `constantOf` in the trace), not a tunable.
4. Move the class by that net shift, never past Short or Long.
5. The main event always stays Long. A net shift down there reads "Main event
   stays long".

`netDurationShift(lines)` is step 2 and step 3 as a traced number. The decision
includes it as its "Duration shift" line, with one line per thing that moves the
class ("Endurance Match: one class longer").

**What the Why? panel says.** With one thing moving the slot, the line names it:
"Endurance Match: one class longer (Standard → Long)" or "Quickfire: one class
shorter (Standard → Short)". With several, it reads "Together: one class longer
(Short → Standard)". If they cancel out, it says "The shifts cancel out: Midcard
→ Standard". If the class is already at the edge, it says "…, but Long is already
the longest".

**Additive.** With no `shifts` input, an empty list or only 0-step stipulations,
`durationClassOf` gives exactly the class and trace it gave before MTCH7-03. A
talking segment ignores `shifts`.

**Who passes them.** Every caller that has a match passes its stipulations' shifts:

- the rating (`rateSegment`, for both the lab preview and show night);
- the lab's physical toll preview and the stored segment's physical toll;
- `booking.card`;
- show time (`segmentDurationOf`) and the AI's lengthening step;
- the show-night finish rules;
- the results view.

`match.slotInfo` takes an optional `stipulationKeys`, and `match.slotRoles` takes
an optional `stipulationKeys` with one list per slot, so the lab's chip moves
before Run. A key the catalog does not have is skipped.

**Show time.** A stipulation's shift counts as part of the slot's usual class, not
as a booked step. So an endurance match uses a Long slot's time units against the
show's time, but it does not count as the booker extending the card.
