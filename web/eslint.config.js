import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

// All colours come from the roles in src/themes/tokens.css. Raw palette
// classes, dark: variants and hex colours are errors, so every colour follows
// the theme.
const TOKENISED = ['src/**/*.{ts,tsx}']

const RAW_COLOUR =
  '(^|[\\s:])(bg|text|border|border-[trblxy]|ring|ring-offset|divide|fill|stroke|outline|from|via|to|shadow|decoration|accent|caret)-(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black)(-\\d+)?\\b|(^|\\s)dark:|#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})\\b'
const RAW_COLOUR_MESSAGE =
  'Use a colour role from src/themes/tokens.css (bg-surface, text-fg, border-line, bg-accent…) instead of a raw palette class, dark: variant or hex colour.'

// The small sizes have names (src/themes/tokens.css).
const RAW_SIZE = '(^|[\\s:])text-\\[(9|10|11)px\\]'
const RAW_SIZE_MESSAGE = 'Use text-2xs (11px) or text-3xs (10px) instead of an arbitrary small font size.'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
    },
  },
  {
    files: TOKENISED,
    rules: {
      'no-restricted-syntax': [
        'error',
        { selector: `Literal[value=/${RAW_COLOUR}/]`, message: RAW_COLOUR_MESSAGE },
        { selector: `TemplateElement[value.raw=/${RAW_COLOUR}/]`, message: RAW_COLOUR_MESSAGE },
        { selector: `Literal[value=/${RAW_SIZE}/]`, message: RAW_SIZE_MESSAGE },
        { selector: `TemplateElement[value.raw=/${RAW_SIZE}/]`, message: RAW_SIZE_MESSAGE },
      ],
    },
  },
])
