import { defineConfig } from "vitest/config";

// エンジン（純粋なTypeScript）のテスト用。Workers の実行環境は使わない
export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
});
