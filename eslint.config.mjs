// @ts-check

import eslint from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';
import eslintConfigPrettier from "eslint-config-prettier/flat";
import globals from 'globals';

export default defineConfig([
  eslint.configs.recommended,
  tseslint.configs.recommended,
  eslintConfigPrettier,
  tseslint.configs.stylistic,

  // web/ is a plain browser ES module served as is
  {
    files: ['web/**/*.js'],
    languageOptions: { globals: globals.browser },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { varsIgnorePattern: '^_' }],
    },
  },

  // on ignore la génération des types api car on a une erreur sur les headers des réponses
  globalIgnores(["src/types/api.d.ts"])
]);
