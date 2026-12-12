// ESLint for both packages: the Vite app (src/) and the API (server/). Run `npm run lint` at the root.
import js from '@eslint/js';
import globals from 'globals';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';

export default [
  {
    ignores: ['dist/', '**/node_modules/', '**/coverage/', 'server/uploads/', 'server/logs/'],
  },

  js.configs.recommended,
  {
    rules: {
      // `const { secret, ...rest } = obj` drops a field on purpose; a leading _ marks an argument kept
      // for its position (Express error handlers must take 4 arguments)
      'no-unused-vars': ['error', { ignoreRestSiblings: true, argsIgnorePattern: '^_' }],
    },
  },

  // Web app
  {
    files: ['src/**/*.{js,jsx}'],
    ...react.configs.flat.recommended,
    ...react.configs.flat['jsx-runtime'],
    languageOptions: {
      ...react.configs.flat.recommended.languageOptions,
      globals: globals.browser,
    },
    settings: { react: { version: 'detect' } },
    plugins: {
      react,
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...react.configs.flat.recommended.rules,
      ...react.configs.flat['jsx-runtime'].rules,
      ...reactRefresh.configs.vite.rules,
      // The classic hooks rules only. react-hooks v7's recommended set adds React Compiler rules
      // (set-state-in-effect, immutability, purity...) that flag the fetch-in-useEffect pattern every
      // page uses; the app doesn't use the compiler, so they stay off.
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      // Plain JS without PropTypes: component props are not declared anywhere
      'react/prop-types': 'off',
    },
  },
  {
    files: ['src/**/*.test.{js,jsx}', 'src/test/**'],
    languageOptions: { globals: { ...globals.browser, ...globals.vitest } },
  },

  // API, scripts and config files run in Node
  {
    files: ['server/**/*.{js,mjs}', '*.config.js'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['server/__tests__/**'],
    languageOptions: { globals: { ...globals.node, ...globals.jest } },
  },
];
