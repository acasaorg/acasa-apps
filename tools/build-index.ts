// Builds a deterministic catalogue bundle (dist/catalogue.json) from apps/.
import { mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";

import { type App, isObject, loadApps } from "./apps.ts";
import { check } from "./check.ts";

export interface CatalogueEntry {
  app: Record<string, unknown>;
  composeYaml: string;
  changelog: unknown[];
  iconSvg: string;
}

export interface CatalogueBundle {
  format: "acasa-catalogue-bundle-v1";
  apps: CatalogueEntry[];
}

export function buildBundle(apps: App[]): CatalogueBundle {
  const entries: CatalogueEntry[] = [];
  for (const item of apps) {
    const problems = check(item);
    if (problems.length > 0) {
      throw new Error(`${item.folder}: ${problems.join("; ")}`);
    }
    if (!isObject(item.app) || item.app["example"] === true) continue;
    entries.push({
      app: item.app,
      composeYaml: item.composeText ?? "",
      changelog: Array.isArray(item.changelog) ? item.changelog : [],
      iconSvg: item.icon ?? "",
    });
  }
  return { format: "acasa-catalogue-bundle-v1", apps: entries };
}

if (import.meta.main) {
  const out = process.argv[2] ?? join(import.meta.dir, "..", "dist", "catalogue.json");
  const bundle = buildBundle(await loadApps());
  await mkdir(dirname(out), { recursive: true });
  await Bun.write(out, `${JSON.stringify(bundle, null, 2)}\n`);
  console.log(`Built ${out} (${bundle.apps.length} apps)`);
}
