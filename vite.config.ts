import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  build: {
    target: "es2022",
    sourcemap: false,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: "three-core", test: /\/three\/build\/three\.core\.js$/ },
            { name: "three-webgl", test: /\/three\/build\/three\.module\.js$/ },
          ],
        },
      },
    },
  },
  worker: {
    format: "es",
  },
});
