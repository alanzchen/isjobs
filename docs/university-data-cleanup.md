# Dallas university data cleanup

Migration `0030` consolidates these exact reviewed names:

| Existing name | Canonical institution |
| --- | --- |
| The University of North Texas at Dallas (UNT Dallas) | University of North Texas at Dallas |
| University of North Texas - Dallas | University of North Texas at Dallas |
| The University Texas at Dallas | University of Texas at Dallas |
| The University of Texas at Dallas | University of Texas at Dallas |

Dallas College and University of Dallas remain separate. Jobs retain their IDs,
seasons, application links, and import provenance. The existing edit-history
trigger records university changes. Old institution names and their aliases
become aliases of the canonical institution, so subsequent history imports can
resolve them without recreating duplicates. Exact legacy names on unlinked jobs
are linked too. Canonical university slugs remain stable; deleted duplicate
profile URLs are not redirected.

The UT Dallas mapping uses IPEDS UNITID 228787 from the checksum-verified
[2025 Carnegie workbook](https://carnegieclassifications.acenet.edu/resource/2025-public-data-file/)
already identified in `scripts/data/carnegie-2025-source.json`: research code
`R1`, institutional code `6` (Mixed Undergraduate/Graduate-Doctorate Large).
Existing classification and source conflicts cause the transaction to fail.
The classification is added explicitly by this migration. The current preparation
CLI requires exact Carnegie names in its reviewed manifest, so the name variant
is not added there; subsequent preparation should use the stored IPEDS identifier.

## Review and recovery

This migration deletes duplicate university rows after transferring their job
references and aliases. Maintainer review and explicit production migration
authorization are required before applying it. Follow the production preflight,
ledger, checksum, and post-migration verification requirements in `AGENTS.md`.

Before production execution, pause writes and take a recoverable database
snapshot through the maintainer's existing backup process. Keep backup contents
outside the repository and public logs. Verify restoration to an isolated
database before committing the production change. If execution fails, the
migration transaction rolls back all transfers and deletions. If post-commit
verification fails, keep writes paused and restore the pre-migration snapshot,
including the migration ledger; do not rerun historical migrations or attempt
to reconstruct the deleted records from names alone. Resume writes after the
restored database and ledger have been verified.

The integration tests execute the actual migration with synthetic names against
a migrated disposable database, covering consolidation, alias preservation,
classification assignment, unrelated institutions, and transaction rollback on
alias, canonical-name, profile, classification, and missing-target conflicts.
A local dump/restore rehearsal also verified that a pre-merge snapshot restores
both synthetic institutions after consolidation. Run with `RUN_DB_INTEGRATION=1`
and a disposable local `_test` database:

```sh
npx vitest run scripts/dallas-cleanup.integration.test.mjs
```

After applying, the seven screenshot entries should become four institutions.
UNT Dallas should have three openings and UT Dallas six, assuming the pictured
records have not changed. Season counts are distinct seasons, not sums of the
old rows. Verify the directory, both canonical profiles, alias search, and job
links. Any geography or duplicate-profile conflict requires a separate review.
