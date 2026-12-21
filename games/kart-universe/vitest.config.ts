import { defineConfig } from "vitest/config";

export default defineConfig({
  // Des parties entières simulées tick par tick : quelques secondes chacune sur un runner partagé.
  test: { testTimeout: 60_000 },
});
