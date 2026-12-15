// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const globals = require('globals');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: [
      'android/**',
      'ios/**',
      'dist/**',
      'web-build/**',
      'node_modules/**',
      '**/node_modules/**',
      '.expo/**',
      'expo-env.d.ts',
      'coverage/**',
      // Harness copied to a flat temp dir by CI before running (see
      // chat-v3-protocol-evaluation / ferv-*-browser workflows); its relative
      // imports only resolve there. Also excluded from tsconfig.json.
      'tests/chat-v3/**',
    ],
  },
  {
    // Node code: server, serverless functions, scripts and CommonJS/ESM tooling.
    files: ['server/**', 'api/**', 'scripts/**', '**/*.cjs', '**/*.mjs', '*.config.js', 'jest.setup.ts'],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    files: ['__tests__/**', 'tests/**', '**/*.test.*'],
    languageOptions: { globals: { ...globals.node, ...globals.jest } },
  },
  {
    // TypeScript already verifies namespace members; eslint-plugin-import fails
    // to see compiled enums re-exported via `export *` (e.g. expo-notifications).
    files: ['**/*.ts', '**/*.tsx'],
    rules: { 'import/namespace': 'off' },
  },
  {
    // React Compiler rules from eslint-plugin-react-hooks v7. The app does not
    // use React Compiler; these flag idiomatic RN code (useRef(new Animated.Value()).current
    // read during render, hoisted function declarations, Date.now() for expiry checks).
    // Kept visible as warnings rather than blocking CI.
    rules: {
      'react-hooks/refs': 'warn',
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/purity': 'warn',
      'react-hooks/immutability': 'warn',
    },
  },
]);
