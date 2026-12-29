import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

function readJson(relativePath: string): Record<string, unknown> {
  return JSON.parse(fs.readFileSync(path.join(REPO_ROOT, relativePath), 'utf8')) as Record<
    string,
    unknown
  >;
}

describe('pnpm monorepo layout (E01-FR-01 / E01-FR-05)', () => {
  it('declares the workspace apps and packages per TDD §18', () => {
    const workspace = fs.readFileSync(path.join(REPO_ROOT, 'pnpm-workspace.yaml'), 'utf8');
    expect(workspace).toContain("'apps/*'");
    expect(workspace).toContain("'packages/*'");

    const expectedDirectories = [
      'apps/api',
      'apps/web',
      'apps/display',
      'packages/config',
      'packages/domain',
      'packages/contracts',
      'packages/ui',
      'src/processes/api',
      'src/processes/websocket',
      'src/processes/worker',
    ];
    for (const dir of expectedDirectories) {
      expect(fs.existsSync(path.join(REPO_ROOT, dir)), dir).toBe(true);
    }

    for (const appDir of ['apps/api', 'apps/web', 'apps/display']) {
      const manifest = readJson(`${appDir}/package.json`);
      expect(manifest.private, appDir).toBe(true);
      expect(manifest.name, appDir).toMatch(/^@hmp\/(api|web|display)$/);
    }
  });

  it('does not pre-create empty src/modules/<name> directories', () => {
    const modulesDir = path.join(REPO_ROOT, 'src', 'modules');
    if (!fs.existsSync(modulesDir)) return;
    const subdirectories = fs
      .readdirSync(modulesDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory());
    expect(subdirectories).toEqual([]);
  });

  it('pins Node 24 and pnpm packageManager metadata', () => {
    const rootManifest = readJson('package.json');
    expect(rootManifest.packageManager).toMatch(/^pnpm@\d+\.\d+\.\d+$/);
    expect(rootManifest.engines).toMatchObject({ node: '>=24.0.0' });
    expect(fs.readFileSync(path.join(REPO_ROOT, '.nvmrc'), 'utf8').trim()).toBe('24');
  });

  it('keeps packages/domain and packages/contracts free of Fastify, Prisma and React dependencies', () => {
    const forbidden = [
      /^fastify$/,
      /^@fastify\//,
      /^@prisma\/client$/,
      /^prisma$/,
      /^react$/,
      /^react-dom$/,
    ];

    for (const packageDir of ['packages/domain', 'packages/contracts']) {
      const manifest = readJson(`${packageDir}/package.json`);
      const dependencyNames = new Set<string>();
      for (const field of [
        'dependencies',
        'devDependencies',
        'peerDependencies',
        'optionalDependencies',
      ]) {
        const deps = manifest[field];
        if (deps && typeof deps === 'object') {
          for (const name of Object.keys(deps as Record<string, unknown>)) {
            dependencyNames.add(name);
          }
        }
      }
      for (const name of dependencyNames) {
        for (const pattern of forbidden) {
          expect(pattern.test(name), `${packageDir} depends on ${name}`).toBe(false);
        }
      }
    }

    const contractsManifest = readJson('packages/contracts/package.json');
    expect(contractsManifest.dependencies).toEqual({ zod: '4.6.7' });
    const domainManifest = readJson('packages/domain/package.json');
    expect(domainManifest.dependencies).toBeUndefined();
  });

  it('enables strict TypeScript flags in the shared base config', () => {
    const base = readJson('packages/config/tsconfig/base.json') as {
      compilerOptions?: Record<string, unknown>;
    };
    expect(base.compilerOptions).toMatchObject({
      strict: true,
      noUncheckedIndexedAccess: true,
      exactOptionalPropertyTypes: true,
      noImplicitOverride: true,
      verbatimModuleSyntax: true,
    });
  });
});
