# Reviewed university duplicate merges

This change consolidates exactly the 56 reviewed name-equivalence groups in
`scripts/data/university-duplicate-merges.json`: 120 existing names become 56
canonical records. Each mapping names one existing survivor and its duplicate
names. This is an explicit reviewed mapping, not a fuzzy matching algorithm.

The groups differ by leading articles, punctuation, accents, spacing, or a
parenthesized acronym. Named campuses remain separate groups. In particular,
Hong Kong and Guangzhou HKUST institutions and Hong Kong and Shenzhen CUHK
institutions are not combined. The review compared associated public recruiting
domains and institution names, with official acronym references where needed:
[Dalian/DUT](https://en.dlut.edu.cn/About/About_Us.htm),
[Wenzhou-Kean/WKU](https://www.wku.edu.cn/en/about-wku), and
[HKUST Guangzhou governance](https://www.hkust-gz.edu.cn/about/governance/governance-of-the-university/about-the-governance/).

Canonical records keep their IDs and slugs. A record with existing IPEDS and
Carnegie data is always retained. No classifications or geographical metadata
are added or modified. All linked jobs keep their IDs, seasons, and application
references; only their university link/name and update timestamp change. Existing
edit-history triggers record these changes. Duplicate names and their aliases
become aliases of the canonical record. Unlinked jobs and institutions outside
the manifest remain untouched. Removed duplicate profile slugs are not redirected.

The Dallas proposal is separate and unapplied. This branch's `0030` is based on
the deployed `0029` ledger and must not be combined with the earlier branch's
alternative `0030` Dallas migration. Dallas, metadata enrichment, classification
backfills, region corrections, and unlinked-job cleanup are outside this change.

## Safety and recovery

The migration locks affected tables for the short transaction and rejects missing
targets, geography/profile differences, source classifications/identifiers, and
alias collisions. It preserves exact duplicate university and alias records,
minimal original job references, the resulting job references/timestamps, and
new alias records in `isjobs_maintenance.university_merge_recovery_0030`.
This private schema/table denies public and Data API roles; the table also has
RLS enabled. Recovery data never enters repository files or public logs.

`scripts/sql/restore-university-duplicates.sql` restores the saved university IDs,
aliases, and original job links atomically. It refuses recovery when affected jobs
or inserted aliases have changed afterward, or when recovery was already used.
Subsequent unrelated job edits are never overwritten. Existing history remains
intact and reverse edits are recorded. In production, execute recovery only as a
separately authorized, new forward migration with both migration ledgers updated;
do not remove or rewrite the applied cleanup migration.

Synthetic integration tests exercise all 56 groups, all 64 merges, exact recovery,
unchanged job IDs/classifications, untouched unlinked jobs, and conflict rollback.
Run on a migrated disposable local `_test` database with `RUN_DB_INTEGRATION=1`:

```sh
npx vitest run scripts/university-duplicates.integration.test.mjs
```

Production preflight must verify every applied repository version and checksum,
the contiguous pending migration, all 120 input names, the expected 64 transfers,
and recovery-table absence. Afterward verify row counts, aliases, preserved job
and classification totals, unchanged out-of-scope records, both ledgers, advisors,
health, and public directory/search behavior.
