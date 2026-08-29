import postgres from "postgres";

import { assertSafeDatabaseSeed } from "./lib/database-safety.mjs";

assertSafeDatabaseSeed({
  confirmation: process.env.ALLOW_DESTRUCTIVE_SEED || "",
  databaseUrl: process.env.DATABASE_URL || "",
});

const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });

const seasons = [
  {
    slug: "2025",
    name: "2025 Job Market",
    starts_on: "2025-06-01",
    ends_on: "2026-05-31",
    description: "Sample historical IS job market season.",
    archive_note: "Seeded as a first-class historical season.",
    maintainers: [{ name: "IS Jobs Community", affiliation: "", url: "" }],
  },
  {
    slug: "2026",
    name: "2026 Job Market",
    starts_on: "2026-06-01",
    ends_on: "2027-05-31",
    description: "Sample current IS job market season.",
    archive_note: "",
    maintainers: [{ name: "IS Jobs Community", affiliation: "", url: "" }],
  },
];

const universities = [
  {
    name: "University of Minnesota",
    slug: "university-of-minnesota",
    website: "https://umn.edu",
    city: "Minneapolis",
    state_province: "MN",
    country: "United States",
    region: "North America",
    aliases: ["UMN", "Carlson School"],
  },
  {
    name: "Example University",
    slug: "example-university",
    website: "https://example.edu",
    city: "Chicago",
    state_province: "IL",
    country: "United States",
    region: "North America",
    aliases: [],
  },
  {
    name: "European Business School",
    slug: "european-business-school",
    website: "",
    city: "Oestrich-Winkel",
    state_province: "",
    country: "Germany",
    region: "Europe",
    aliases: [],
  },
  {
    name: "Midwest State University",
    slug: "midwest-state-university",
    website: "https://example.edu",
    city: "Madison",
    state_province: "WI",
    country: "United States",
    region: "North America",
    aliases: [],
  },
  {
    name: "Asia Business School",
    slug: "asia-business-school",
    website: "https://example.edu",
    city: "Singapore",
    state_province: "",
    country: "Singapore",
    region: "Asia",
    aliases: [],
  },
];

const universityClassifications = [
  {
    university_slug: "university-of-minnesota",
    research_code: "R1",
    research_label: "Research 1: Very High Spending and Doctorate Production",
    institutional_code: "6",
    institutional_label: "Mixed Undergraduate/Graduate-Doctorate Large",
  },
  {
    university_slug: "example-university",
    research_code: "R2",
    research_label: "Research 2: High Spending and Doctorate Production",
    institutional_code: "17",
    institutional_label: "Professions-focused Undergraduate/Graduate-Doctorate Medium",
  },
  {
    university_slug: "midwest-state-university",
    research_code: "-2",
    research_label: "No research designation",
    institutional_code: "19",
    institutional_label: "Professions-focused Undergraduate/Graduate-Master's Large/Medium",
  },
];

const jobs = [
  {
    season_slug: "2025",
    university_slug: "university-of-minnesota",
    slug: "assistant-professor-information-systems-university-of-minnesota-seed-history",
    position_name: "Assistant Professor in Information Systems",
    university: "University of Minnesota",
    school_department: "Carlson School of Management, Information & Decision Sciences",
    url: "https://example.edu/jobs/minnesota-is-history",
    application_url: "https://example.edu/jobs/minnesota-is-history",
    canonical_url: "https://example.edu/jobs/minnesota-is-history",
    job_types: ["Assistant Professor"],
    tenure_track: "tenure_track",
    deadline: "2025-10-01",
    posted_on: "2025-06-15",
    region: "North America",
    status: "published",
    source: "seed",
  },
  {
    season_slug: "2026",
    university_slug: "university-of-minnesota",
    slug: "assistant-professor-information-systems-university-of-minnesota-seed1",
    position_name: "Assistant Professor in Information Systems",
    university: "University of Minnesota",
    school_department: "Carlson School of Management, Information & Decision Sciences",
    url: "https://example.edu/jobs/minnesota-is",
    application_url: "https://example.edu/jobs/minnesota-is",
    canonical_url: "https://example.edu/jobs/minnesota-is",
    job_types: ["Assistant Professor"],
    tenure_track: "tenure_track",
    deadline: "2026-10-01",
    posted_on: "2026-06-15",
    region: "North America",
    status: "published",
    source: "seed",
  },
  {
    season_slug: "2026",
    university_slug: "example-university",
    slug: "open-rank-cybersecurity-example-university-seed2",
    position_name: "Open Rank Faculty Position in Cybersecurity",
    university: "Example University",
    school_department: "Department of Information Systems",
    url: "https://example.edu/jobs/cybersecurity",
    application_url: "https://apply.example.edu/cybersecurity",
    canonical_url: "https://example.edu/jobs/cybersecurity",
    job_types: ["Assistant Professor", "Associate Professor"],
    tenure_track: "tenure_track",
    deadline: "",
    posted_on: "",
    region: "North America",
    status: "published",
    source: "seed",
  },
  {
    season_slug: "2026",
    university_slug: "european-business-school",
    slug: "lecturer-ai-data-analytics-european-business-school-seed3",
    position_name: "Lecturer in Artificial Intelligence and Data Analytics",
    university: "European Business School",
    school_department: "Information Management Group",
    url: "https://example.edu/jobs/ai-analytics",
    application_url: "",
    canonical_url: "https://example.edu/jobs/ai-analytics",
    job_types: ["Teaching Faculty"],
    tenure_track: "non_tenure_track",
    deadline: "2026-11-15",
    posted_on: "2026-07-01",
    region: "Europe",
    status: "published",
    source: "seed",
  },
  {
    season_slug: "2026",
    university_slug: "midwest-state-university",
    slug: "assistant-professor-digital-platforms-midwest-state-seed4",
    position_name: "Assistant Professor in Digital Platforms",
    university: "Midwest State University",
    school_department: "Department of Information Systems",
    url: "https://example.edu/jobs/digital-platforms",
    application_url: "https://example.edu/jobs/digital-platforms",
    canonical_url: "https://example.edu/jobs/digital-platforms",
    job_types: ["Assistant Professor"],
    tenure_track: "tenure_track",
    deadline: "2026-09-20",
    posted_on: "2026-07-05",
    region: "North America",
    status: "pending",
    source: "seed",
  },
  {
    season_slug: "2026",
    university_slug: "asia-business-school",
    slug: "assistant-professor-fintech-asia-business-school-seed5",
    position_name: "Assistant Professor in FinTech",
    university: "Asia Business School",
    school_department: "Analytics and Information Systems",
    url: "https://example.edu/jobs/fintech",
    application_url: "",
    canonical_url: "https://example.edu/jobs/fintech",
    job_types: ["Assistant Professor"],
    tenure_track: "tenure_track",
    deadline: "2026-10-21",
    posted_on: "2026-07-10",
    region: "Asia",
    status: "published",
    source: "seed",
  },
];

try {
  await sql.begin(async (tx) => {
    await tx`
      truncate table
        webauthn_challenges,
        passkey_credentials,
        password_credentials,
        auth_rate_limits,
        audit_log,
        job_reports,
        application_events,
        applications,
        job_imports,
        jobs,
        university_classifications,
        university_external_identifiers,
        import_batches,
        season_moderators,
        season_maintainers,
        university_aliases,
        universities,
        seasons,
        sessions,
        users
      restart identity cascade
    `;

    const seasonIdsBySlug = new Map();
    for (const season of seasons) {
      const [row] = await tx`
        insert into seasons (slug, name, starts_on, ends_on, description, archive_note)
        values (
          ${season.slug},
          ${season.name},
          ${season.starts_on},
          ${season.ends_on},
          ${season.description},
          ${season.archive_note}
        )
        returning id, slug
      `;
      seasonIdsBySlug.set(row.slug, row.id);

      for (const [index, maintainer] of season.maintainers.entries()) {
        await tx`
          insert into season_maintainers (season_id, name, affiliation, url, display_order)
          values (${row.id}, ${maintainer.name}, ${maintainer.affiliation}, ${maintainer.url}, ${index + 1})
        `;
      }
    }

    const universityIdsBySlug = new Map();
    for (const university of universities) {
      const [row] = await tx`
        insert into universities (name, slug, website, city, state_province, country, region)
        values (
          ${university.name},
          ${university.slug},
          ${university.website},
          ${university.city},
          ${university.state_province},
          ${university.country},
          ${university.region}
        )
        returning id, slug
      `;
      universityIdsBySlug.set(row.slug, row.id);

      for (const alias of university.aliases) {
        await tx`
          insert into university_aliases (university_id, alias)
          values (${row.id}, ${alias})
        `;
      }
    }

    const [classificationBatch] = await tx`
      insert into import_batches (source_name, source_file, metadata)
      values (
        'Synthetic sample data',
        'university-classifications.json',
        ${JSON.stringify({
          synthetic: true,
          edition: 2025,
          sourceUrl: "https://example.edu/datasets/university-classifications",
          publishedOn: "2025-10-10",
          retrievedOn: "2026-08-29",
          license: "Synthetic test data",
        })}::text::jsonb
      )
      returning id
    `;

    for (const classification of universityClassifications) {
      const universityId = universityIdsBySlug.get(classification.university_slug);
      await tx`
        insert into university_classifications (
          university_id,
          classification_scheme,
          edition_year,
          classification_code,
          classification_label,
          import_batch_id
        )
        values
          (
            ${universityId},
            'carnegie_research',
            2025,
            ${classification.research_code},
            ${classification.research_label},
            ${classificationBatch.id}
          ),
          (
            ${universityId},
            'carnegie_institutional',
            2025,
            ${classification.institutional_code},
            ${classification.institutional_label},
            ${classificationBatch.id}
          )
      `;
    }

    for (const job of jobs) {
      await tx`
        insert into jobs (
          slug, position_name, season_id, university_id, university, school_department, url, application_url, canonical_url, job_types,
          tenure_track, deadline, posted_on, region, status, source, submitted_by, approved_by, approved_at
        )
        values (
          ${job.slug},
          ${job.position_name},
          ${seasonIdsBySlug.get(job.season_slug)},
          ${universityIdsBySlug.get(job.university_slug)},
          ${job.university},
          ${job.school_department},
          ${job.url},
          ${job.application_url},
          ${job.canonical_url},
          ${job.job_types},
          ${job.tenure_track},
          ${job.deadline || null},
          ${job.posted_on || null},
          ${job.region},
          ${job.status},
          ${job.source},
          null,
          null,
          null
        )
      `;
    }

    await tx`
      insert into audit_log (actor_id, action, entity_type, metadata)
      values (null, 'seed.loaded', 'system', ${JSON.stringify({
        users: 0,
        jobs: jobs.length,
        universityClassifications: universityClassifications.length,
        applications: 0,
      })}::text::jsonb)
    `;
  });

  console.log("Seed data loaded");
  console.log("Loaded public fixtures; accounts are created through the application");
} finally {
  await sql.end();
}
