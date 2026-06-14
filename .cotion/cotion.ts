import { config } from "cotion";

export default config({
  adapter: {
    provider: process.env.COTION_PROVIDER,
    api: {
      baseUrl: process.env.COTION_API_BASE_URL ?? "https://api.openai.com/v1",
      key: process.env.COTION_API_KEY,
      envKey: "COTION_API_KEY",
    },
    model: process.env.COTION_MODEL,
  },
  runs: {
    dir: ".cotion/runs",
  },
});
