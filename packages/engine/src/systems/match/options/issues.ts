/**
 * The problems a match's options can have (MTCH7): what the Match lab warns about before a show, and
 * what booking refuses once MTCH7-07 wires it in. An error blocks booking; a warning only informs.
 *
 * Design: docs/design/match-options.md.
 */

export type OptionIssueSeverity = 'error' | 'warning';

/** One problem with a match's options. */
export interface OptionIssue {
  /** A stable code, such as `note.tooMany`. */
  readonly code: string;
  readonly severity: OptionIssueSeverity;
  /** One line of player text. */
  readonly message: string;
}
