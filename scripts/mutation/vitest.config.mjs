import fs from "node:fs";
import path from "node:path";

const target = process.env.MUTATION_TARGET ? path.resolve(process.env.MUTATION_TARGET) : null;
const mutatedFile = process.env.MUTATION_SOURCE_FILE || null;
const cacheDir = process.env.MUTATION_CACHE_DIR || undefined;

const maxWorkers = Number(process.env.MUTATION_WORKERS) || 1;

const config = {
  ...(cacheDir ? { cacheDir } : {}),
  resolve: { alias: { "@": process.cwd() } },
  plugins:
    target && mutatedFile
      ? [
          {
            name: "coti-mutation",
            enforce: "pre",
            load(id) {
              if (path.resolve(id.split("?")[0]) === target) {
                return fs.readFileSync(mutatedFile, "utf8");
              }
            },
          },
        ]
      : [],
  test: {
    environment: "node",
    testTimeout: 15000,
    maxWorkers,
    fsModuleCache: false,
  },
};

export default config;
