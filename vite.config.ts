import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  // relative asset paths, so the build works at any URL (e.g. GitHub Pages' /DnDCombatApplet/)
  base: './',
  plugins: [react()],
  // The other game's repository, in five-floors-down, runs its own tests.
  test: { include: ['src/**/*.test.ts'] },
})
