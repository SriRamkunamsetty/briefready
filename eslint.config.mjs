import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

const noDefaultExport = {
  selector: 'ExportDefaultDeclaration',
  message:
    'Use named exports (Google TypeScript Style Guide). Only Next.js route files may default-export.',
};

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([
    '.next/**',
    'out/**',
    'build/**',
    'coverage/**',
    'next-env.d.ts',
    'playwright-report/**',
    'test-results/**',
  ]),
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'no-throw-literal': 'error',
      'no-console': ['error', { allow: ['error', 'warn'] }],
    },
  },
  {
    // Layering: the domain is pure logic with no framework, UI or network imports.
    files: ['src/domain/**/*.ts'],
    rules: {
      'no-restricted-syntax': ['error', noDefaultExport],
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['react', 'react-dom', 'react/*', 'next', 'next/*'],
              message: 'src/domain must not import React or Next.js.',
            },
            {
              group: ['@/server/*', '@/ui/*', '**/server/*', '**/ui/*'],
              message: 'src/domain must not import from server or ui.',
            },
          ],
        },
      ],
    },
  },
  {
    files: [
      'src/server/**/*.ts',
      'src/ui/**/*.{ts,tsx}',
      'src/lib/**/*.ts',
      'tests/**/*.ts',
      'e2e/**/*.ts',
      'scripts/**/*.ts',
      'eval/**/*.ts',
    ],
    rules: { 'no-restricted-syntax': ['error', noDefaultExport] },
  },
  {
    files: ['src/ui/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['@/server/*', '**/server/*'], message: 'UI must not import server code.' },
          ],
        },
      ],
    },
  },
  {
    files: ['scripts/**/*.ts', 'eval/**/*.ts'],
    rules: { 'no-console': 'off' },
  },
]);

export default eslintConfig;
