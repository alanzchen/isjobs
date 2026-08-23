import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const config = [
  ...nextVitals,
  ...nextTs,
  {
    ignores: [
      ".next/**",
      ".vercel/**",
      ".worktrees/**",
      "node_modules/**",
      "coverage/**",
      "tmp/**",
    ],
  },
];

export default config;
