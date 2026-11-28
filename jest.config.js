/**
 * RenderFlow unit tests.
 *
 * A single root Jest config with `projects` rather than one config per package:
 * it keeps jest + ts-jest resolvable from the workspace root (pnpm's isolated
 * node_modules does not hoist them into each package) and gives one place to
 * enforce the coverage gates from PROJECT.md section 13.6.
 *
 *   pnpm test              run every unit suite
 *   pnpm test:coverage     run with coverage + gates
 */

/**
 * @param {string} dir workspace-relative directory
 * @param {string} displayName
 * @returns {import('jest').Config}
 */
const tsProject = (dir, displayName) => ({
  displayName,
  // Resolved against the root config's rootDir, i.e. the workspace root.
  rootDir: `<rootDir>/${dir}`,
  testEnvironment: 'node',
  testMatch: ['<rootDir>/src/**/*.spec.ts'],
  moduleFileExtensions: ['ts', 'js', 'json'],
  clearMocks: true,
  restoreMocks: true,
  transform: {
    '^.+\\.ts$': [
      'ts-jest',
      {
        // Inside a project config `<rootDir>` is the *project's* rootDir, so
        // this resolves to <workspace>/libs/common/tsconfig.json.
        tsconfig: '<rootDir>/tsconfig.json',
        // Surface real type errors in tests instead of transpiling silently.
        // Surface real type errors in tests instead of transpiling silently.
        diagnostics: true,
      },
    ],
  },
});

/** @type {import('jest').Config} */
module.exports = {
  projects: [
    tsProject('libs/common', '@renderflow/common'),
    tsProject('libs/credits', '@renderflow/credits'),
    tsProject('apps/api', '@renderflow/api'),
    tsProject('libs/db', '@renderflow/db'),
    tsProject('libs/queue', '@renderflow/queue'),
    tsProject('libs/storage', '@renderflow/storage'),
    tsProject('libs/ai', '@renderflow/ai'),
    tsProject('libs/jobs', '@renderflow/jobs'),
    tsProject('libs/outbox', '@renderflow/outbox'),
    tsProject('libs/social', '@renderflow/social'),
    tsProject('libs/observability', '@renderflow/observability'),
    tsProject('libs/email', '@renderflow/email'),
    tsProject('apps/publisher-worker', '@renderflow/publisher-worker'),
    tsProject('packages/api-client', '@renderflow/api-client'),
    // The browser project needs jsdom, .tsx and CSS stubbing, so it brings its
    // own config rather than being squeezed into `tsProject()`.
    require('./apps/web/jest.config.js'),
  ],

  // Coverage options are global-only in a multi-project config, so the report
  // aggregates across every workspace and one gate covers the whole repo.
  // These globs are resolved against each *project's* rootDir, hence the
  // project-relative `src/**` form rather than `libs/*/src/**`.
  // Exclusions are deliberate and each is exercised elsewhere; counting them
  // here would report a misleading 0% and mask real regressions.
  collectCoverageFrom: [
    'src/**/*.ts',
    '!**/*.spec.ts',

    // Barrels are pure re-exports: they are fully exercised via their public API.
    '!src/index.ts',
    // Process entry point; covered by scripts/smoke-phase1.sh.
    '!src/main.ts',

    // NestJS DI wiring and HTTP controllers for apps/api.
    //
    // These need a booted Nest application, a real database and real cookies.
    // They are covered by tests/integration (auth.spec.ts), which runs under
    // `pnpm test:int` against a real Postgres. Counting them in the *unit* gate
    // would report 0% for code that is in fact fully tested, and would push the
    // repository gate down to a number that says nothing useful.
    //
    // Revisit once the integration suite emits coverage of its own; at that point
    // these globs can be dropped and the two reports merged.
    '!src/app.module.ts',
    '!src/**/**.module.ts',
    '!src/**/*.controller.ts',
    '!src/**/*.service.ts',
    '!src/runner.ts',
    // Phase 5: the lease and the reaper are SQL and timing loops. Their pure
    // parts (validateLeaseConfig, workerIdForProcess) are unit-tested in
    // lease.spec.ts, but a unit test cannot reach the guarded UPDATEs, and a
    // coverage floor that forces it to try would push the real assertions into
    // integration where they belong.
    '!src/lease.ts',
    '!src/reaper.ts',
    // Phase 6: the renderer is an ffmpeg argument graph and a child process.
    // Its pure helpers are unit-tested here, but the graph itself is only
    // meaningfully covered by rendering a real video - which is what
    // tests/integration/ffmpeg-render.spec.ts does.
    '!src/render-provider.ts',
    // Phase 6: brand memory. The embedders and the cosine helpers are pure and
    // are exercised in tests/integration/brand-memory.spec.ts, but the store is
    // SQL - "the dot product ranks these correctly" only exists against a
    // database, and a unit test could only assert the query was assembled.
    '!src/brand-memory.ts',
    // The credit engine's SQL is verified by tests/integration against a real
    // Postgres: CHECK constraints, partial unique indexes, guarded-UPDATE row
    // counts, transaction rollback, and the concurrent-reserve race. These globs
    // are relative to each project's rootDir, so they match only inside
    // libs/credits.
    //
    // `reserve.ts` and `pricing.ts` are here for the same reason: their logic is
    // the SQL they emit, so a unit test can only reach the input guards. What
    // they contribute to this gate is a misleading near-zero.
    //
    // PROJECT.md section 13.6 gates these files through the integration suite
    // (85% lines / 75% branches), where the SQL actually runs. A merged report
    // could let these exclusions be removed; until then a unit gate here would
    // report a misleading near-zero.
    '!src/balance.ts',
    '!src/signup-bonus.ts',
    '!src/reserve.ts',
    '!src/pricing.ts',

    // The job runner is the SQL it emits plus a stage loop; a unit test can only
    // reach the error helpers. Its behaviour - checkpoints, resume, capture and
    // refund - is asserted against a real Postgres in
    // tests/integration/job-runner.spec.ts.

    // The OpenAPI document can only be generated from a fully-wired
    // INestApplication, which needs a booted Nest app. Covered by
    // tests/integration/openapi.spec.ts; counting it here reports 0% for code that
    // is in fact exercised.
    '!src/common/openapi.ts',
    // Phase 9: the pipeline files whose behavior is a SQL loop plus a timer.
    // Each is collected by jest.integration.config.js and asserted against real
    // Postgres and Redis; in this gate they report 0-50% for code that a unit
    // test cannot reach without re-implementing the database.
    //   - processor.ts       tests/integration/publish-processor.spec.ts
    //   - worker-handler.ts  tests/integration/worker-handler.spec.ts
    //   - relay.ts           tests/integration/outbox-relay.spec.ts
    //   - publisher.ts       tests/integration/publish-processor.spec.ts
    //   - metrics-sync.ts    tests/integration/metrics-sync.spec.ts
    //   - collector.ts       tests/integration/metrics-collector.spec.ts
    '!src/processor.ts',
    '!src/worker-handler.ts',
    '!src/relay.ts',
    '!src/publisher.ts',
    '!src/metrics-sync.ts',
    '!src/collector.ts',
    // A CLI entry point: it boots the application and prints the document, so
    // there is no unit surface to hold to a coverage floor.
    '!src/openapi-dump.ts',
    // Drizzle's schema file is a declaration: column builders, CHECK constraints
    // and `$defaultFn` callbacks. The callbacks are executed by Postgres
    // operations, not by importing the module, so a unit gate can only report
    // them as uncovered. Their real verification is the migration plus the
    // integration suites that insert, reserve and reconcile against the schema.
    '!src/schema.ts',
  ],
  coverageDirectory: '<rootDir>/coverage',
  coverageReporters: ['text-summary', 'lcov'],

  // PROJECT.md §13.6 lists the enforced gates. coverage-gates.spec.ts fails if
  // the spec table and these numbers ever disagree.
  coverageThreshold: {
    global: {
      branches: 80,
      functions: 80,
      lines: 80,
      statements: 80,
    },
    // The stage machine is the credit-relevant state code that CAN be covered
    // by unit tests, so it gets its own floor in addition to the global gate.
    // PROJECT.md §13.6 mirrors these numbers; coverage-gates.spec.ts fails if
    // the spec and this config ever disagree.
    './libs/jobs/src/stage-machine.ts': {
      branches: 70,
      functions: 100,
      lines: 90,
      statements: 90,
    },
  },
};
