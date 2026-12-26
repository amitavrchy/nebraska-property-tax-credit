const common = {
  testEnvironment: 'node',
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: { ...require('./tsconfig.json').compilerOptions, rootDir: '.', isolatedModules: true }, diagnostics: false }] },
  setupFiles: ['<rootDir>/test/env.js'],
};
module.exports = { projects: [
  { ...common, displayName: 'unit', testMatch: ['<rootDir>/test/unit/**/*.spec.ts'] },
  { ...common, displayName: 'api', testMatch: ['<rootDir>/test/api/**/*.spec.ts'], globalSetup: '<rootDir>/test/migrate.js' },
] };
