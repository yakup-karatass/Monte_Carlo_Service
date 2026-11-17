# Iteration 3 Plan

*Decided with the owner on 2026-11-18, from CEO_REVIEW.md and the iteration-2 calibration finding.*

## Decisions
| Topic | Decision |
|---|---|
| Scope | All four: answer-first results page (P2), "What changes the answer" levers + then share links (P4), beginner input path with cautious/middle/hopeful ranges and a 3-step wizard with "Advanced" folded (P3, §8), fix too-narrow ranges (calibration: 90% band held only ~67% of outcomes on 1962–2025 data) |
| Models | **Frozen at four** (lognormal, Student-t, bootstrap, replay). No regime-switching/GARCH. Beginners get models chosen automatically; replay shown as a separate stress-test section |
| Public demo data | Bundled history as default, clearly labelled "non-commercial demonstration, development-only data" |
| Publishing | Prepare everything (deploy config with security headers, instructions); the owner creates the GitHub repo and pushes |

## Order
1. Publishing preparation (deploy config, headers, README badge placeholders, step-by-step guide).
2. Answer-first results page.
3. "What changes the answer" levers.
4. Beginner input path + simplified wizard.
5. Calibration fix, re-checked in the validation report.
6. Share links (fragment-only), after a security check.
7. Owner: 5 usability sessions + 1-hour competitor check (CEO review P6).
