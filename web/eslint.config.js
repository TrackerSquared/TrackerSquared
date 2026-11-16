import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

// Folders that use the colour roles from src/themes/tokens.css. Raw palette
// classes, dark: variants and hex colours are errors there, so every colour
// follows the theme.
const TOKENISED = [
  'src/components/ui/**/*.{ts,tsx}',
  'src/components/common/**/*.{ts,tsx}',
  'src/components/charts/**/*.{ts,tsx}',
  'src/components/tracker/**/*.{ts,tsx}',
  'src/ui/**/*.{ts,tsx}',
  'src/components/settings/**/*.{ts,tsx}',
  'src/components/analytics/**/*.{ts,tsx}',
  'src/components/dashboard/**/*.{ts,tsx}',
  'src/utils/metricColors.ts',
  'src/components/tracker/historyMetrics.ts',
  'src/utils/theme.ts',
  'src/utils/metricRegistry.ts',
]

const RAW_COLOUR =
  '(^|[\\s:])(bg|text|border|border-[trblxy]|ring|ring-offset|divide|fill|stroke|outline|from|via|to|shadow|decoration|accent|caret)-(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black)(-\\d+)?\\b|(^|\\s)dark:|#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})\\b'
const RAW_COLOUR_MESSAGE =
  'Use a colour role from src/themes/tokens.css (bg-surface, text-fg, border-line, bg-accent…) instead of a raw palette class, dark: variant or hex colour.'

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
      ],
    },
  },
])
