// Turkish interface text, keyed by the English source string (see ./index.ts).
// Wording rules apply in Turkish too: describe, never advise ("yapmalısınız", "öneririz", "en iyi",
// "garanti" are not allowed; i18n.test.ts checks this, and that every key the code uses is here).
import { TR_CORE } from "./tr-core";
import { TR_DATA } from "./tr-data";
import { TR_PAGES } from "./tr-pages";
import { TR_SCIENCE } from "./tr-science";
import { TR_WIZARD } from "./tr-wizard";

/** The parts, for the duplicate-key check in tests. */
export const TR_PARTS = { TR_CORE, TR_WIZARD, TR_PAGES, TR_SCIENCE, TR_DATA };

export const TR: Record<string, string> = { ...TR_CORE, ...TR_WIZARD, ...TR_PAGES, ...TR_SCIENCE, ...TR_DATA };
