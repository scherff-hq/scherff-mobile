import type { Linter } from 'eslint'
import { defineConfig, globalIgnores } from 'eslint/config'
import { join } from 'node:path'
import coreConfig from './core/eslint.config'

const own = (coreConfig as Linter.Config[])
  .filter((entry) => entry.plugins?.boundaries === undefined)
  .map((entry) => {
    const parserOptions = entry.languageOptions?.parserOptions
    if (parserOptions === undefined) return entry
    return {
      ...entry,
      languageOptions: { ...entry.languageOptions, parserOptions: { ...parserOptions, tsconfigRootDir: join(import.meta.dirname) } },
    }
  })

export default defineConfig(
  globalIgnores(['core/**', 'android/**', 'build-out/**', 'metro.config.js', 'babel.config.js', 'jest.config.js', 'jest.setup.js']),
  ...own,
  {
    files: ['**/__tests__/**/*.{ts,tsx}', 'scripts/**/*.ts', 'e2e/**/*.ts', 'preview/**/*.{ts,tsx}'],
    rules: { 'max-lines-per-function': 'off', '@typescript-eslint/require-await': 'off', '@typescript-eslint/unbound-method': 'off' },
  },
)
