const TRANSFORMED = '((jest-)?react-native|react-native-[a-z-]+|@react-native(-community|-async-storage)?|@react-navigation|marked|happy-dom)'

module.exports = {
  preset: '@react-native/jest-preset',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
  testMatch: ['**/__tests__/**/*.test.{ts,tsx}'],
  testPathIgnorePatterns: ['/node_modules/', '/core/', '/android/', '/build-out/', '/e2e/'],
  transformIgnorePatterns: [`node_modules/(?!(\\.bun/[^/]+/node_modules/)?${TRANSFORMED}/)`],
}
