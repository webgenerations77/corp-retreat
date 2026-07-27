declare namespace NodeJS {
  interface ProcessEnv {
    DATABASE_URL: string;
    AUTH_SECRET: string;
    AUTH_GOOGLE_ID: string;
    AUTH_GOOGLE_SECRET: string;
    AUTH_URL: string;
    ANTHROPIC_API_KEY: string;
    BLOB_READ_WRITE_TOKEN: string;
    ADMIN_EMAILS: string;
    ORG_AI_BUDGET_CENTS: string;
    NODE_ENV: "development" | "production" | "test";
  }
}
