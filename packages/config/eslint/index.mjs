import path from 'node:path';
import { fileURLToPath } from 'node:url';
import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/** Repository root derived from this file (packages/config/eslint/index.mjs). */
export const DEFAULT_ROOT_DIR = path.resolve(fileURLToPath(new URL('../../..', import.meta.url)));

const PURE_PACKAGE_MESSAGE =
  'packages/domain and packages/contracts must stay pure TypeScript + Zod (no Fastify, Prisma or React).';
const FRONTEND_PRISTINE_MESSAGE =
  'Frontend packages must not import Prisma or backend database code; use API contracts only.';

function toRepoRelative(filename, rootDir) {
  const rel = path.relative(rootDir, path.resolve(filename));
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return rel.split(path.sep).join('/');
}

function normalizeModuleSubpath(subpath) {
  const trimmed = subpath.replace(/\/+$/, '');
  return trimmed.replace(/\.(?:[cm]?[jt]sx?)$/u, '');
}

function resolveModuleTarget(source, filename, rootDir) {
  let repoRelative = null;
  let isRelative = false;

  if (source.startsWith('@/')) {
    repoRelative = path.posix.normalize(`src/${source.slice(2)}`);
  } else if (source.startsWith('.')) {
    isRelative = true;
    const absoluteTarget = path.resolve(path.dirname(filename), source);
    const rel = path.relative(rootDir, absoluteTarget);
    if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
    repoRelative = rel.split(path.sep).join('/');
  } else {
    return null;
  }

  const match = /^src\/modules\/([^/]+)(?:\/(.*))?$/u.exec(repoRelative);
  if (!match) return null;
  const moduleName = match[1];
  if (!moduleName) return null;
  return {
    moduleName,
    subpath: normalizeModuleSubpath(match[2] ?? ''),
    isRelative,
  };
}

function createModuleBoundaryRule() {
  return {
    meta: {
      type: 'problem',
      docs: {
        description:
          'Allow cross-module imports only through src/modules/<name>/index.ts and keep modules out of frontend/pure packages.',
      },
      schema: [
        {
          type: 'object',
          properties: {
            rootDir: { type: 'string' },
            allowModuleEntryPoints: { type: 'boolean' },
          },
          additionalProperties: false,
        },
      ],
      messages: {
        privateImport:
          "Import from '{{source}}' crosses a module boundary. Import only the public entry point 'src/modules/{{moduleName}}/index.ts'.",
        moduleImportForbidden:
          "Imports from 'src/modules' are forbidden in this package (found '{{source}}').",
      },
    },
    create(context) {
      const options = context.options[0] ?? {};
      const rootDir = options.rootDir ?? DEFAULT_ROOT_DIR;
      const allowModuleEntryPoints = options.allowModuleEntryPoints !== false;
      const filename = context.filename;
      const sourceRelative = toRepoRelative(filename, rootDir);
      const currentModuleMatch = sourceRelative
        ? /^src\/modules\/([^/]+)\//u.exec(sourceRelative)
        : null;
      const currentModule = currentModuleMatch ? currentModuleMatch[1] : null;

      function checkReference(source, reportNode) {
        if (typeof source !== 'string') return;
        const target = resolveModuleTarget(source, filename, rootDir);
        if (!target) return;

        // Relative imports within the same module are private implementation details.
        if (target.isRelative && currentModule && target.moduleName === currentModule) return;

        const isPublicEntry = target.subpath === 'index';
        if (!allowModuleEntryPoints) {
          context.report({
            node: reportNode,
            messageId: 'moduleImportForbidden',
            data: { source },
          });
          return;
        }
        if (isPublicEntry) return;

        context.report({
          node: reportNode,
          messageId: 'privateImport',
          data: { source, moduleName: target.moduleName },
        });
      }

      return {
        ImportDeclaration(node) {
          checkReference(node.source?.value, node.source ?? node);
        },
        ExportNamedDeclaration(node) {
          if (node.source) checkReference(node.source.value, node.source);
        },
        ExportAllDeclaration(node) {
          if (node.source) checkReference(node.source.value, node.source);
        },
        ImportExpression(node) {
          if (node.source?.type === 'Literal' && typeof node.source.value === 'string') {
            checkReference(node.source.value, node.source);
          }
        },
        CallExpression(node) {
          if (
            node.callee?.type === 'Identifier' &&
            node.callee.name === 'require' &&
            node.arguments.length === 1
          ) {
            const argument = node.arguments[0];
            if (argument?.type === 'Literal' && typeof argument.value === 'string') {
              checkReference(argument.value, argument);
            }
          }
        },
      };
    },
  };
}

const boundariesPlugin = {
  meta: { name: 'hmp-boundaries' },
  rules: {
    'no-private-module-import': createModuleBoundaryRule(),
  },
};

const TS_FILES = ['**/*.{ts,tsx,mts,cts}'];
const JS_FILES = ['**/*.{js,mjs,cjs}'];
const PURE_PACKAGE_FILES = [
  'packages/domain/**/*.{ts,tsx,mts,cts}',
  'packages/contracts/**/*.{ts,tsx,mts,cts}',
];
const FRONTEND_FILES = [
  'apps/web/**/*.{ts,tsx,mts,cts,js,mjs,cjs,jsx}',
  'apps/display/**/*.{ts,tsx,mts,cts,js,mjs,cjs,jsx}',
  'packages/ui/**/*.{ts,tsx,mts,cts,js,mjs,cjs,jsx}',
];

/**
 * Build the shared flat ESLint config.
 * @param {{ rootDir?: string, includeFixtures?: boolean }} [options]
 */
export function createEslintConfig(options = {}) {
  const rootDir = options.rootDir ?? DEFAULT_ROOT_DIR;
  const includeFixtures = options.includeFixtures === true;

  const ignores = [
    '**/node_modules/**',
    '**/dist/**',
    '**/build/**',
    '**/coverage/**',
    '**/.turbo/**',
    '**/playwright-report/**',
    '**/test-results/**',
    'docs/**',
    'backlog/**',
    'specs/**',
    'pnpm-lock.yaml',
  ];
  if (!includeFixtures) ignores.push('**/*.fixture.ts');

  const tsRecommended = tseslint.configs.recommended.map((config) => ({
    ...config,
    files: TS_FILES,
  }));

  return [
    { ignores },
    js.configs.recommended,
    ...tsRecommended,
    {
      files: TS_FILES,
      languageOptions: {
        parser: tseslint.parser,
        parserOptions: {
          ecmaVersion: 'latest',
          sourceType: 'module',
          ecmaFeatures: { jsx: true },
        },
        globals: { ...globals.node },
      },
      plugins: {
        '@typescript-eslint': tseslint.plugin,
        boundaries: boundariesPlugin,
      },
      rules: {
        '@typescript-eslint/no-explicit-any': 'error',
        '@typescript-eslint/no-unused-vars': [
          'error',
          { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
        ],
        '@typescript-eslint/consistent-type-imports': [
          'error',
          { prefer: 'type-imports', fixStyle: 'inline-type-imports' },
        ],
        'boundaries/no-private-module-import': ['error', { rootDir, allowModuleEntryPoints: true }],
      },
    },
    {
      files: JS_FILES,
      languageOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
        globals: { ...globals.node },
      },
      plugins: { boundaries: boundariesPlugin },
      rules: {
        'no-unused-vars': [
          'error',
          { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
        ],
        'boundaries/no-private-module-import': ['error', { rootDir, allowModuleEntryPoints: true }],
      },
    },
    {
      files: [
        'apps/web/**/*.{ts,tsx,js,jsx}',
        'apps/display/**/*.{ts,tsx,js,jsx}',
        'packages/ui/**/*.{ts,tsx,js,jsx}',
      ],
      languageOptions: {
        globals: { ...globals.browser },
      },
    },
    {
      files: PURE_PACKAGE_FILES,
      plugins: { boundaries: boundariesPlugin },
      rules: {
        'boundaries/no-private-module-import': [
          'error',
          { rootDir, allowModuleEntryPoints: false },
        ],
        'no-restricted-imports': [
          'error',
          {
            paths: [
              { name: 'fastify', message: PURE_PACKAGE_MESSAGE },
              { name: '@prisma/client', message: PURE_PACKAGE_MESSAGE },
              { name: 'prisma', message: PURE_PACKAGE_MESSAGE },
              { name: 'react', message: PURE_PACKAGE_MESSAGE },
              { name: 'react-dom', message: PURE_PACKAGE_MESSAGE },
            ],
            patterns: [
              {
                group: [
                  '@fastify/*',
                  'fastify/*',
                  '@prisma/client/*',
                  'prisma/*',
                  'react/*',
                  'react-dom/*',
                ],
                message: PURE_PACKAGE_MESSAGE,
              },
            ],
          },
        ],
      },
    },
    {
      files: FRONTEND_FILES,
      plugins: { boundaries: boundariesPlugin },
      rules: {
        'boundaries/no-private-module-import': [
          'error',
          { rootDir, allowModuleEntryPoints: false },
        ],
        'no-restricted-imports': [
          'error',
          {
            paths: [
              { name: '@prisma/client', message: FRONTEND_PRISTINE_MESSAGE },
              { name: 'prisma', message: FRONTEND_PRISTINE_MESSAGE },
            ],
            patterns: [
              {
                group: ['@prisma/client/*', 'prisma/*'],
                message: FRONTEND_PRISTINE_MESSAGE,
              },
            ],
          },
        ],
      },
    },
  ];
}

export default createEslintConfig;
