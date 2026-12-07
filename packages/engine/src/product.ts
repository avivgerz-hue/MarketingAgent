/**
 * The single place that defines the product name and the CLI command.
 * Every other file imports from here. A test fails if a source file hardcodes either.
 */
export const PRODUCT = {
  name: "MarketingAgent",
  cli: "marketingagent",
  npmScope: "@marketingagent",
  version: "0.0.1",
  /** Directory, relative to the repo root, that holds the installable Agent Skill. */
  skillDir: "skills/marketingagent",
} as const;

/** Environment variable prefix for settings this product reads. */
export const ENV_PREFIX = "MARKETINGAGENT_";
