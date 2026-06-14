import { config } from "cotion";

export default config({
  adapter: {
    provider: "codex",
    api: {
      baseUrl: "https://example.test/v1",
      key: "fixture-key",
    },
    model: "fixture-model",
  },
});
