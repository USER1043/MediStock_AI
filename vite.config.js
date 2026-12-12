import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  // Vitest (`npm test`). Only src/ is collected: server/__tests__ belongs to the backend's Jest suite.
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.js',
    include: ['src/**/*.test.{js,jsx}'],
    // `npm run test:coverage`: every source file counts, tested or not
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{js,jsx}'],
      exclude: ['src/**/*.test.{js,jsx}', 'src/test/**', 'src/main.jsx'],
      reporter: ['text-summary', 'html'],
      // A floor about a point under the current numbers: raise it as tests are added, never lower it
      thresholds: { statements: 25, branches: 25, functions: 20, lines: 25 },
    },
  },
})
