import js from '@eslint/js'
import pluginVue from 'eslint-plugin-vue'
import prettierConfig from 'eslint-config-prettier'
import globals from 'globals'

export default [
  {
    ignores: ['dist/**', 'node_modules/**', 'coverage/**'],
  },
  js.configs.recommended,
  ...pluginVue.configs['flat/recommended'],
  prettierConfig,
  {
    languageOptions: {
      globals: {
        ...globals.browser,
      },
    },
    rules: {
      'no-console': ['warn', { allow: ['warn', 'error'] }],
      'vue/multi-word-component-names': 'off',
    },
  },
  {
    // Platform text goes through vue-i18n: English written straight into a
    // template is shown untranslated in the 23 other languages. Text with no
    // letters (punctuation, symbols, numbers) is fine. Text that is not to be
    // translated (a name, code) is a mustache literal, and is marked
    // translate="no" if it is shown. The page check (src/i18nAudit.js) finds
    // what lint cannot: text a script builds or the server sends.
    files: ['src/**/*.vue'],
    rules: {
      'vue/no-bare-strings-in-template': ['error', {
        allowlist: ['/^[^\\p{L}]*$/u'],
        attributes: {
          '/.+/': ['title', 'aria-label', 'aria-description', 'aria-placeholder', 'aria-roledescription', 'aria-valuetext', 'placeholder', 'alt'],
        },
      }],
    },
  },
  {
    files: ['*.config.js', '*.config.ts'],
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
  },
  {
    // Build-time prerender + SSR render code runs under Node — needs
    // process, fileURLToPath, etc. src/entry-server.js is imported both
    // by scripts/prerender.js at build time and by server/ssr.js, which
    // renders the content routes per request.
    files: ['scripts/**', 'server/**', 'src/entry-server.js', 'src/ssr/**'],
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
  },
  {
    files: ['tests/**'],
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
        vi: 'readonly',
        describe: 'readonly',
        it: 'readonly',
        expect: 'readonly',
        beforeEach: 'readonly',
        afterEach: 'readonly',
        beforeAll: 'readonly',
        afterAll: 'readonly',
      },
    },
  },
]
