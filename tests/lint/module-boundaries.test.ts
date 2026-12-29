import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FIXTURE_CONFIG = path.join(REPO_ROOT, 'tests', 'lint', 'eslint.fixture.config.mjs');

function createLinter(): ESLint {
  return new ESLint({
    cwd: REPO_ROOT,
    overrideConfigFile: FIXTURE_CONFIG,
    warnIgnored: false,
  });
}

describe('module boundary ESLint rules', () => {
  it('rejects a fixture importing another module internal path', async () => {
    const results = await createLinter().lintFiles(['tests/lint/boundary-violation.fixture.ts']);
    const messages = results.flatMap((result) => result.messages);

    expect(messages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          ruleId: 'boundaries/no-private-module-import',
          severity: 2,
          message: expect.stringContaining('crosses a module boundary'),
        }),
      ]),
    );
    expect(messages.every((message) => message.severity === 2)).toBe(true);
  });

  it('allows a fixture importing only the public module index', async () => {
    const results = await createLinter().lintFiles(['tests/lint/boundary-allowed.fixture.ts']);
    const messages = results.flatMap((result) => result.messages);

    expect(messages).toEqual([]);
  });

  it('rejects repository deep imports through the @/ alias from backend code', async () => {
    const [result] = await createLinter().lintText(
      "import { repo } from '@/modules/queues/repositories/queue-repository.js';\nexport const value = repo;\n",
      { filePath: path.join(REPO_ROOT, 'src/processes/api/lint-probe.ts') },
    );
    const messages = result?.messages ?? [];

    expect(messages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          ruleId: 'boundaries/no-private-module-import',
          severity: 2,
        }),
      ]),
    );
  });

  it('forbids frontend packages from importing backend modules even through the public index', async () => {
    const [result] = await createLinter().lintText(
      "import { publicService } from '@/modules/patient-identity/index.js';\nexport const value = publicService;\n",
      { filePath: path.join(REPO_ROOT, 'apps/web/src/lint-probe.ts') },
    );
    const messages = result?.messages ?? [];

    expect(messages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          ruleId: 'boundaries/no-private-module-import',
          severity: 2,
          message: expect.stringContaining('forbidden in this package'),
        }),
      ]),
    );
  });

  it('forbids pure packages from importing Fastify, Prisma or React', async () => {
    for (const packageDir of ['packages/domain', 'packages/contracts']) {
      for (const specifier of ['fastify', '@prisma/client', 'react']) {
        const [result] = await createLinter().lintText(
          `import value from '${specifier}';\nexport const probe = value;\n`,
          { filePath: path.join(REPO_ROOT, packageDir, 'src', 'lint-probe.ts') },
        );
        const messages = result?.messages ?? [];
        expect(messages, `${packageDir} importing ${specifier}`).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              ruleId: 'no-restricted-imports',
              severity: 2,
            }),
          ]),
        );
      }
    }
  });
});
