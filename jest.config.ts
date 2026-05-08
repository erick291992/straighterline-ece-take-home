import type { Config } from 'jest'
import nextJest from 'next/jest.js'

// `next/jest` wires SWC for TypeScript/JSX transformation, picks up
// next.config.ts, and resolves the same paths alias as tsconfig.json.
// We don't add ts-jest because SWC handles the TS compilation faster.
const createJestConfig = nextJest({
  dir: './',
})

const config: Config = {
  // Pure modules + route-handler tests don't need a DOM. Skip jsdom.
  testEnvironment: 'node',

  // Look for tests under __tests__/ at the project root.
  testMatch: ['<rootDir>/__tests__/**/*.test.ts', '<rootDir>/__tests__/**/*.test.tsx'],

  // Mirror tsconfig's @/ alias so tests can import from lib/ cleanly.
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/$1',
  },
}

export default createJestConfig(config)
