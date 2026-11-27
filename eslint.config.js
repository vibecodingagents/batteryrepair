import tseslint from "typescript-eslint";
import astro from "eslint-plugin-astro";

export default tseslint.config(
  {
    ignores: [
      "dist/",
      ".astro/",
      ".wrangler/",
      "node_modules/",
      "migrations/",
      "seeds/.generated/",
      "playwright-report/",
      "test-results/",
    ],
  },
  ...tseslint.configs.recommended,
  ...astro.configs.recommended,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      "no-console": ["error", { allow: ["log", "warn", "error"] }],
      // Never build SQL with template strings; bind parameters instead.
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "CallExpression[callee.property.name='prepare'] > TemplateLiteral[expressions.length>0]",
          message: "Do not interpolate into SQL. Use bound parameters.",
        },
      ],
    },
  },
  {
    files: ["scripts/**/*.mjs", "seeds/**/*.mjs"],
    languageOptions: { globals: { process: "readonly", console: "readonly" } },
  },
);
