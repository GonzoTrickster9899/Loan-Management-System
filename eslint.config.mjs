import js from '@eslint/js';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

const clientFiles = ['client/**/*.{js,jsx}'];

export default [
  {
    ignores: ['**/node_modules/', '**/dist/', '**/coverage/', 'playwright-report/', 'test-results/', '.pi/'],
  },

  js.configs.recommended,

  // Server: Node.js and CommonJS.
  {
    files: ['server/**/*.js'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'commonjs',
      globals: globals.node,
    },
    rules: {
      // Express recognizes an error handler by its four parameters, so `next` must stay.
      'no-unused-vars': ['error', { argsIgnorePattern: '^(_|next$)' }],
    },
  },
  {
    files: ['server/test/**/*.js'],
    languageOptions: { globals: globals.vitest },
  },

  // Client: React 18 in the browser, as ES modules.
  { ...react.configs.flat.recommended, files: clientFiles },
  { ...react.configs.flat['jsx-runtime'], files: clientFiles },
  { ...jsxA11y.flatConfigs.recommended, files: clientFiles },
  {
    files: clientFiles,
    plugins: { 'react-hooks': reactHooks },
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: globals.browser,
    },
    // React is installed in client/, which version detection cannot see from the root.
    settings: { react: { version: '18.3' } },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      // The codebase does not use PropTypes.
      'react/prop-types': 'off',
    },
  },

  // Configuration files and scripts that run in Node.
  {
    files: ['*.{js,mjs,cjs}', 'client/*.config.js', 'e2e/**/*.{js,mjs,cjs}', 'scripts/**/*.{js,mjs,cjs}'],
    languageOptions: { globals: globals.node },
  },
];
