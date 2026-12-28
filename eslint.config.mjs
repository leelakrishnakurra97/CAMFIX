import js from '@eslint/js';
import globals from 'globals';

export default [
  js.configs.recommended,
  {
    ignores: ['node_modules/**', 'backend/uploads/**', 'backend/database/*.sqlite*', 'docs/screenshots/**']
  },
  {
    files: ['backend/**/*.js', 'scripts/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'commonjs',
      globals: {
        ...globals.node
      }
    },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^(_|next)$', ignoreRestSiblings: true }],
      'no-console': 'off'
    }
  },
  {
    files: ['frontend/src/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'script',
      globals: {
        ...globals.browser,
        Html5Qrcode: 'readonly',
        app: 'writable',
        api: 'writable',
        auth: 'writable',
        dom: 'writable',
        modal: 'writable',
        notifications: 'writable',
        qrScanner: 'writable',
        campusMap: 'writable',
        issueDetail: 'writable',
        homePage: 'writable',
        studentDashboard: 'writable',
        maintenanceDashboard: 'writable',
        adminDashboard: 'writable'
      }
    },
    rules: {
      'no-unused-vars': [
        'error',
        {
          varsIgnorePattern:
            '^(app|api|auth|dom|modal|notifications|qrScanner|campusMap|issueDetail|homePage|studentDashboard|maintenanceDashboard|adminDashboard)$',
          argsIgnorePattern: '^_'
        }
      ],
      'no-redeclare': 'off',
      'no-console': 'warn'
    }
  }
];
