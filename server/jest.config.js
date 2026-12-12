export default {
  testEnvironment: 'node',
  transform: {},
  moduleFileExtensions: ['js', 'json'],
  // Every test lives in __tests__/ and runs on mongodb-memory-server or mocks: none uses MONGODB_URI
  testMatch: ['<rootDir>/__tests__/**/*.test.js'],
  // `npm run test:coverage`: the app code (not seeds, scripts or server.js startup)
  collectCoverageFrom: [
    'controllers/**/*.js',
    'middleware/**/*.js',
    'ml/**/*.js',
    'models/**/*.js',
    'routes/**/*.js',
    'services/**/*.js',
    'utils/**/*.js',
  ],
  coverageReporters: ['text-summary', 'html'],
  // A floor about a point under the current numbers: raise it as tests are added, never lower it
  coverageThreshold: { global: { statements: 70, branches: 65, functions: 70, lines: 70 } },
  coverageDirectory: 'coverage',
  verbose: true,
  testTimeout: 10000
};