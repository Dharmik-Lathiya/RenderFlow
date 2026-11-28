import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

/**
 * Guards the spec/config agreement required by PROJECT.md §13.6.
 *
 * A coverage gate that exists only in prose is not a gate. This test reads the
 * table in PROJECT.md and the two Jest configs so a change to either side that
 * leaves them disagreeing fails CI. It also asserts that the credit engine and
 * the stage machine are actually collected by the config that gates them.
 */
const REPO_ROOT = resolve(__dirname, '../../../..');

interface Threshold {
  branches: number;
  functions: number;
  lines: number;
  statements: number;
}

interface CoverageConfig {
  collectCoverageFrom: string[];
  coverageThreshold: Record<string, Threshold>;
}

function loadConfig(file: string): CoverageConfig {
  // Jest configs are CommonJS modules; loading them reads the real object
  // rather than a second, drifting copy of the numbers in this test.
  const load = createRequire(__filename);
  const loaded: unknown = load(resolve(REPO_ROOT, file));
  return loaded as CoverageConfig;
}

const unitConfig = loadConfig('jest.config.js');
const integrationConfig = loadConfig('jest.integration.config.js');

const spec = readFileSync(resolve(REPO_ROOT, 'PROJECT.md'), 'utf8');
const sectionStart = spec.indexOf('### 13.6 Coverage and CI gates');
if (sectionStart === -1) {
  throw new Error('PROJECT.md is missing section 13.6');
}
const section = spec.slice(sectionStart, spec.indexOf('\n## 14.', sectionStart));

function documentedGates(): Map<string, Threshold> {
  const gates = new Map<string, Threshold>();
  for (const line of section.split('\n')) {
    if (!line.startsWith('| `')) {
      continue;
    }
    const cells = line
      .split('|')
      .map((cell) => cell.trim())
      .filter((cell) => cell !== '');
    const id = cells[0]?.replaceAll('`', '') ?? '';
    const numbers = cells.slice(2, 6).map((cell) => Number(cell));
    if (numbers.some((value) => !Number.isInteger(value))) {
      throw new Error(`Malformed coverage gate row: ${line}`);
    }
    gates.set(id, {
      statements: numbers[0] ?? -1,
      branches: numbers[1] ?? -1,
      functions: numbers[2] ?? -1,
      lines: numbers[3] ?? -1,
    });
  }
  return gates;
}

const gates = documentedGates();

describe('coverage gates (PROJECT.md §13.6)', () => {
  it.each([
    ['unit-global', unitConfig, 'global'],
    ['unit-state-machine', unitConfig, './libs/jobs/src/stage-machine.ts'],
    ['int-global', integrationConfig, 'global'],
    ['int-credits', integrationConfig, './libs/credits/src/'],
  ] as const)('%s matches the enforced Jest threshold', (id, config, key) => {
    const documented = gates.get(id);
    expect(documented).toBeDefined();
    expect(config.coverageThreshold[key]).toEqual(documented);
  });

  it('enforces every documented gate exactly once', () => {
    expect(gates.size).toBe(4);
  });

  it('collects the credit engine in the gated integration report', () => {
    expect(integrationConfig.collectCoverageFrom).toContain('libs/credits/src/**/*.ts');
    expect(integrationConfig.coverageThreshold).toHaveProperty(['./libs/credits/src/']);
  });

  it('collects the stage machine in the gated unit report', () => {
    expect(unitConfig.collectCoverageFrom).toContain('src/**/*.ts');
    expect(unitConfig.collectCoverageFrom).not.toContain('!src/stage-machine.ts');
    expect(unitConfig.coverageThreshold).toHaveProperty(['./libs/jobs/src/stage-machine.ts']);
  });
});
