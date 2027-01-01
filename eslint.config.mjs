// ESLint flat config. Run with: npx eslint src tests
export default [
  {
    // src/modules/*.js are build fragments concatenated into src/app.js,
    // not standalone files, so they are linted via the built bundle.
    ignores: ["src/modules/**"],
  },
  {
    files: ["src/**/*.js", "tests/**/*.js"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "script",
      globals: {
        window: "readonly",
        document: "readonly",
        localStorage: "readonly",
        console: "readonly",
        module: "writable",
        require: "readonly",
        process: "readonly",
      },
    },
    rules: {
      "no-unused-vars": ["warn", { "argsIgnorePattern": "^_" }],
      "no-undef": "warn",
      "eqeqeq": ["error", "smart"],
      "no-var": "error",
      "prefer-const": "warn",
    },
  },
];
