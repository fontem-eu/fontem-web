// Separate config for Vitest — no Tailwind plugin needed (jsdom ignores CSS).
// vite.config.js still uses @tailwindcss/vite for the production build.
import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['tests/unit/**/*.test.js', 'tests/ssr/**/*.test.js'],
    setupFiles: ['tests/setup.js'],
    // Vitest defaults to 5s; under load on the act-runner we routinely
    // see legitimately-passing tests spend 5–15s in the
    // mountMap/mountHomeAt/Sigma init paths (dynamic imports + heavy
    // mocks) and trip the timeout. 15s default + retry: 2 handles both
    // the steady slowness AND the occasional 15s+ first-cold-import.
    testTimeout: 15000,
    retry: 2,
    // Two processes, each test file in a VM context of its own, and a process
    // replaced once it holds 1.5 GB. Every file used to run in one process
    // (singleFork) that never gave memory back: with coverage on, `analyze`
    // reached its 6 GB limit and was killed (exit 137), or slowed until the
    // worker timed out (`Timeout calling "onTaskUpdate"`). A process per file
    // (`forks`) also frees it, at about 2 s of start-up for each of 310 files.
    pool: 'vmForks',
    maxWorkers: 2,
    vmMemoryLimit: '1500MB',
    // Each test starts with no recorded calls. Vitest 4's restoreAllMocks()
    // leaves a vi.fn()'s history alone and spyOn() on a spied method returns
    // the same spy, so counts would run on from one test to the next.
    clearMocks: true,
    coverage: {
      // Match the already-installed @vitest/coverage-istanbul — Vitest's
      // default provider is v8, which we don't ship and which pulled the
      // CI `analyze` job down with a MISSING DEPENDENCY.
      provider: 'istanbul',
      // Include lcov so sonar-project.properties'
      // sonar.javascript.lcov.reportPaths=coverage/lcov.info actually
      // finds something. Without it Sonar logged "No LCOV files were
      // found" and the gate went red at 0% coverage even though the
      // CI `analyze` job itself reported success.
      reporter: ['text', 'html', 'lcov'],
    },
  },
})
