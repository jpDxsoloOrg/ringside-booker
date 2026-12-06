# Match options

A match is a match type plus sides. Bookers make one special in three ways, and this feature (MTCH7) adds all three:

- a **stipulation**: the rules it is booked under (hardcore, a steel cage, an endurance match);
- a **production note**: what the booker asks of it on top (a major spot, a stunt, an elaborate entrance, special effects, "let it get chaotic", "keep it safe");
- a **match plan**: what the match is meant to be (a technical showcase, a sprint, a size mismatch, passing the torch). A plan folds the older ideas of "purpose" and "story" into one concept.

MTCH7-01 ships the three catalogs as validated data, the loader wiring, the content checks and the public `match.options` query. The formulas that read the fields come later (MTCH7-03 to MTCH7-05), and the lab panel that lists them in MTCH7-06. Nothing changes on screen yet.

## Catalogs

Each catalog is a pack record kind, snapshotted into `meta.catalogs` at new game keyed by content key:

| Record kind      | Pack file                  | Snapshot key (`meta.catalogs`) | Content key           |
| ---------------- | -------------------------- | ------------------------------ | --------------------- |
| `stipulation`    | `catalogs/stipulations.json` | `stipulations`               | `stipulation.hardcore` |
| `productionNote` | `catalogs/notes.json`        | `productionNotes`            | `note.major-spot`     |
| `matchPlan`      | `catalogs/match-plans.json`  | `matchPlans`                 | `plan.sprint`         |

Pack files hold keys without a prefix (`hardcore`); the snapshot holds the content key and every field filled in. A game started before match options existed has none of the three catalogs; `match.options` then reports `available: false`.

### Effects are structured fields, never strings

Every effect is a typed field with a range. There is no free-text modifier list: a string-matched modifier quietly stops working when a spelling drifts, and a typed field cannot. The coverage test (`optionCoverage.test.ts`) walks each schema's effect fields and asserts the shipped content sets each one to a non-neutral value in at least one entry.

### Style rule: bonus only

A ring style that suits a stipulation, plan or match earns a bonus; a style that does not suit it earns **no bonus and never a penalty**. So `styleFit.disfavoured` reads as neutral, and a style requirement in a plan has `missedFactor` 1 and a `metFactor` above 1 for the bonus (the schema refuses any other `missedFactor`). Penalties stay for things that are not style: a trait that refuses a stipulation (`refusesHardcore` in a hardcore match), a non-wrestler booked to wrestle, wrestling hurt or tired, bad chemistry, and a plan the match cannot meet such as a size gap.

### Stipulation fields

| Field               | Type                                         | Rules                                                                          |
| ------------------- | -------------------------------------------- | ------------------------------------------------------------------------------ |
| `key`               | content key                                  | `stipulation.` prefix                                                          |
| `name`              | string                                       | 1-40 characters                                                                |
| `summary`           | string                                       | 1-160 characters, player text                                                  |
| `tags`              | list                                         | `weapons`, `hardcore`, `technical`, `endurance`, `spectacle`, `comedy`         |
| `crowd`             | `{ factor, add }`                            | factor 0.5-1.5 (1), add -10..10 (0)                                            |
| `workRate`          | `{ factor, add }`                            | as `crowd`                                                                     |
| `durationShift`     | -1, 0 or 1                                   | shorter, none or longer slot class (0)                                         |
| `risk`              | `{ injury, fatigue, wear }`                  | each 0-4 (1)                                                                   |
| `styleFit`          | `{ favoured, disfavoured }`                  | ring styles; the two lists must not overlap                                    |
| `traitReactions`    | list of `{ traitKey, reaction }`             | `loves` or `refuses`; a trait appears once                                     |
| `promotionStyleFit` | promotion style → number                     | 0-2; a style left out reads as 1                                               |
| `eligibility`       | see below                                    | `minSides ≤ maxSides`, `minCompetitors ≤ maxCompetitors`                       |
| `finishRules`       | `{ denyCategories, requireMethodKeys }`      | `denyCategories` are finish categories; methods are method keys                |
| `expectsNotes`      | list                                         | notes the stipulation is built around                                          |
| `excludes`          | list                                         | stipulations it cannot be booked with; must be symmetric                       |

`eligibility` holds the optional `minSides`, `maxSides`, `minCompetitors`, `maxCompetitors`, `matchTypeKeys` and `minPush`. In a pack file, fields that mean "no change" may be left out; the loader fills them in.

### Production note fields

| Field              | Type                    | Rules                                                                        |
| ------------------ | ----------------------- | ---------------------------------------------------------------------------- |
| `key`, `name`, `summary` | as stipulations   | `note.` prefix                                                               |
| `crowd`            | `{ add }`               | -10..10 (0)                                                                  |
| `workRate`         | `{ factor, add }`       | as stipulations                                                              |
| `blendTowardCrowd` | number                  | 0-1 (0)                                                                      |
| `longSlotPenalty`  | number                  | 0-20 (0)                                                                     |
| `pyroCapped`       | boolean                 | special effects cap how much the note may add (false)                        |
| `spotWorkers`      | `{ min, max }` or null  | 1-4 each, `min ≤ max`; null when the note is about the whole match           |
| `risk`             | `{ injury, fatigue, wear }` | for every competitor, each 0-4 (1)                                       |
| `spotRisk`         | `{ injury, fatigue, wear }` | for the spot workers only; must be neutral when `spotWorkers` is null    |
| `keepItSafe`       | boolean                 | false                                                                        |
| `baseCost`         | integer                 | 0-10,000,000 whole currency units; converted with `fromWhole`                |
| `excludes`         | list                    | notes it cannot be booked with; symmetric                                    |

### Match plan fields

| Field               | Type                       | Rules                                                                             |
| ------------------- | -------------------------- | --------------------------------------------------------------------------------- |
| `key`, `name`, `summary` | as stipulations       | `plan.` prefix                                                                    |
| `statWeights`       | attribute → number         | `ringwork`, `psychology`, `stamina`, `safety`, `athleticism`, `charisma`, `presence`; 0-3, at least one above 0 |
| `requirements`      | list                       | see below; an empty list is a plan any card can use                               |
| `durationFit`       | `{ best, poorFactor, poorLabel }` | `best` is a non-empty list of `short`, `standard`, `long`; `poorFactor` 0-1; `poorLabel` at most 60 characters |
| `promotionStyleFit` | promotion style → number   | 0-2                                                                               |
| `traitReactions`    | as stipulations            |                                                                                   |
| `risk`              | `{ injury, fatigue, wear }` | each 0-4 (1)                                                                     |
| `reuse`             | `{ lookbackShows }`        | integer 0-20. **0 means the plan never decays**; it is never read as a default    |

Each requirement has a `kind`, a player `label` and a `missedFactor` (0-1):

| Kind             | Fields                                   |
| ---------------- | ---------------------------------------- |
| `sizeGap`        | `minHeightGapCm`, `minWeightGapKg`; either gap met is enough, at least one above 0 |
| `pushGap`        | `minSteps` 1-4                           |
| `ageGap`         | `minYears` 1-40                          |
| `heavyweights`   | `minWeightKg`                            |
| `styles`         | `anyOf` (ring styles), `minCount`, `metFactor` 1-1.5; `missedFactor` must be 1 |
| `distinctStyles` | `minCount` 2-6, `metFactor` 1-1.5; `missedFactor` must be 1 |
| `starPower`      | `minCount`, `minPopularity` 0-100        |
| `history`        | `recentShows` 1-20                       |
| `notePresent`    | `noteKeys`: met when any of these notes is on the match |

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
