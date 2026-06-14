import { config } from "@syd3ac/cotion";

export default config({
  adapter: {
    provider: "codex",
    api: {
      baseUrl: process.env.COTION_API_BASE_URL ?? "https://api.openai.com/v1",
      key: process.env.COTION_API_KEY,
    },
    model: "gpt-5.4",
  },
});
