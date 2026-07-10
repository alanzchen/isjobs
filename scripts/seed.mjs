import { hash } from "bcryptjs";
import postgres from "postgres";

import { assertSafeDatabaseSeed } from "./lib/database-safety.mjs";

const seedPassword = process.env.SEED_PASSWORD || "";
assertSafeDatabaseSeed({
  confirmation: process.env.ALLOW_DESTRUCTIVE_SEED || "",
  databaseUrl: process.env.DATABASE_URL || "",
  seedPassword,
});

const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });

const users = [
  {
    name: "Maya Chen",
    email: "maya@example.com",
    role: "member",
  },
  {
    name: "Priya Raman",
    email: "priya@example.com",
    role: "trusted_submitter",
  },
  {
    name: "Owen Taylor",
    email: "owen@example.com",
    role: "moderator",
  },
  {
    name: "Admin User",
    email: "admin@example.com",
    role: "admin",
  },
];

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

const jobs = [
  {
    season_slug: "2026",
    university_slug: "university-of-minnesota",
    slug: "assistant-professor-information-systems-university-of-minnesota-seed1",
    position_name: "Assistant Professor in Information Systems",
    university: "University of Minnesota",
    school_department: "Carlson School of Management, Information & Decision Sciences",
    url: "https://example.edu/jobs/minnesota-is",
    canonical_url: "https://example.edu/jobs/minnesota-is",
    job_types: ["Assistant Professor"],
    tenure_track: "tenure_track",
    deadline: "2026-10-01",
    region: "North America",
    status: "published",
    source: "seed",
    submitted_by_email: "priya@example.com",
    approved_by_email: "owen@example.com",
  },
  {
    season_slug: "2026",
    university_slug: "example-university",
    slug: "open-rank-cybersecurity-example-university-seed2",
    position_name: "Open Rank Faculty Position in Cybersecurity",
    university: "Example University",
    school_department: "Department of Information Systems",
    url: "https://example.edu/jobs/cybersecurity",
    canonical_url: "https://example.edu/jobs/cybersecurity",
    job_types: ["Assistant Professor", "Associate Professor"],
    tenure_track: "tenure_track",
    deadline: "",
    region: "North America",
    status: "published",
    source: "seed",
    submitted_by_email: "priya@example.com",
    approved_by_email: "owen@example.com",
  },
  {
    season_slug: "2026",
    university_slug: "european-business-school",
    slug: "lecturer-ai-data-analytics-european-business-school-seed3",
    position_name: "Lecturer in Artificial Intelligence and Data Analytics",
    university: "European Business School",
    school_department: "Information Management Group",
    url: "https://example.edu/jobs/ai-analytics",
    canonical_url: "https://example.edu/jobs/ai-analytics",
    job_types: ["Teaching Faculty"],
    tenure_track: "non_tenure_track",
    deadline: "2026-11-15",
    region: "Europe",
    status: "published",
    source: "seed",
    submitted_by_email: "priya@example.com",
    approved_by_email: "owen@example.com",
  },
  {
    season_slug: "2026",
    university_slug: "midwest-state-university",
    slug: "assistant-professor-digital-platforms-midwest-state-seed4",
    position_name: "Assistant Professor in Digital Platforms",
    university: "Midwest State University",
    school_department: "Department of Information Systems",
    url: "https://example.edu/jobs/digital-platforms",
    canonical_url: "https://example.edu/jobs/digital-platforms",
    job_types: ["Assistant Professor"],
    tenure_track: "tenure_track",
    deadline: "2026-09-20",
    region: "North America",
    status: "pending",
    source: "seed",
    submitted_by_email: "maya@example.com",
    approved_by_email: null,
  },
  {
    season_slug: "2026",
    university_slug: "asia-business-school",
    slug: "assistant-professor-fintech-asia-business-school-seed5",
    position_name: "Assistant Professor in FinTech",
    university: "Asia Business School",
    school_department: "Analytics and Information Systems",
    url: "https://example.edu/jobs/fintech",
    canonical_url: "https://example.edu/jobs/fintech",
    job_types: ["Assistant Professor"],
    tenure_track: "tenure_track",
    deadline: "2026-10-21",
    region: "Asia",
    status: "published",
    source: "seed",
    submitted_by_email: "priya@example.com",
    approved_by_email: "admin@example.com",
  },
];

const applications = [
  {
    owner: "maya@example.com",
    job_slug: "assistant-professor-information-systems-university-of-minnesota-seed1",
    status: "interview",
    priority: "high",
    deadline: "2026-10-01",
    notes: "Campus visit prep in progress.",
    events: [
      { event_type: "created", body: "Initial shortlist from public board." },
      { event_type: "status_changed", body: "saved -> applied" },
      { event_type: "note", body: "Research talk draft due next week." },
      { event_type: "status_changed", body: "applied -> interview" },
    ],
  },
  {
    owner: "maya@example.com",
    job_slug: null,
    external_title: "Assistant Professor in Responsible AI",
    external_organization: "Private Tech Institute",
    external_url: "https://example.edu/jobs/responsible-ai",
    status: "saved",
    priority: "medium",
    deadline: "2026-12-15",
    notes: "Waiting for formal posting details.",
    events: [{ event_type: "created", body: "Tracked as external opportunity." }],
  },
  {
    owner: "priya@example.com",
    job_slug: "open-rank-cybersecurity-example-university-seed2",
    status: "offer",
    priority: "high",
    deadline: "",
    notes: "Negotiation notes captured privately.",
    events: [
      { event_type: "created", body: "Imported from published job." },
      { event_type: "status_changed", body: "interview -> offer" },
    ],
  },
];

try {
  await sql.begin(async (tx) => {
    await tx`
      truncate table
        auth_rate_limits,
        audit_log,
        job_reports,
        application_events,
        applications,
        job_imports,
        jobs,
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

    const userIdsByEmail = new Map();
    for (const user of users) {
      const [row] = await tx`
        insert into users (name, email, password_hash, role)
        values (${user.name}, ${user.email}, ${await hash(seedPassword, 12)}, ${user.role})
        returning id, email
      `;
      userIdsByEmail.set(row.email, row.id);
    }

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

    await tx`
      insert into season_moderators (season_id, user_id)
      values (${seasonIdsBySlug.get("2026")}, ${userIdsByEmail.get("owen@example.com")})
    `;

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

    const jobIdsBySlug = new Map();
    for (const job of jobs) {
      const [row] = await tx`
        insert into jobs (
          slug, position_name, season_id, university_id, university, school_department, url, canonical_url, job_types,
          tenure_track, deadline, region, status, source, submitted_by, approved_by, approved_at
        )
        values (
          ${job.slug},
          ${job.position_name},
          ${seasonIdsBySlug.get(job.season_slug)},
          ${universityIdsBySlug.get(job.university_slug)},
          ${job.university},
          ${job.school_department},
          ${job.url},
          ${job.canonical_url},
          ${job.job_types},
          ${job.tenure_track},
          ${job.deadline || null},
          ${job.region},
          ${job.status},
          ${job.source},
          ${job.submitted_by_email ? userIdsByEmail.get(job.submitted_by_email) : null},
          ${job.approved_by_email ? userIdsByEmail.get(job.approved_by_email) : null},
          ${job.approved_by_email ? new Date() : null}
        )
        returning id, slug
      `;
      jobIdsBySlug.set(row.slug, row.id);
    }

    for (const application of applications) {
      const [row] = await tx`
        insert into applications (
          user_id, job_id, external_title, external_organization, external_url,
          status, priority, deadline, notes
        )
        values (
          ${userIdsByEmail.get(application.owner)},
          ${application.job_slug ? jobIdsBySlug.get(application.job_slug) : null},
          ${application.external_title ?? ""},
          ${application.external_organization ?? ""},
          ${application.external_url ?? ""},
          ${application.status},
          ${application.priority},
          ${application.deadline || null},
          ${application.notes}
        )
        returning id
      `;

      for (const event of application.events) {
        await tx`
          insert into application_events (application_id, user_id, event_type, body)
          values (${row.id}, ${userIdsByEmail.get(application.owner)}, ${event.event_type}, ${event.body})
        `;
      }
    }

    await tx`
      insert into audit_log (actor_id, action, entity_type, metadata)
      values (${userIdsByEmail.get("admin@example.com")}, 'seed.loaded', 'system', ${JSON.stringify({
        users: users.length,
        jobs: jobs.length,
        applications: applications.length,
      })})
    `;
  });

  console.log("Seed data loaded");
  console.log(`Loaded ${users.length} local fixture users without printing credentials`);
} finally {
  await sql.end();
}
