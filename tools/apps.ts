// Reads the app folders.
import { readdir } from "node:fs/promises";
import { join } from "node:path";

import { parse } from "yaml";

export const APPS = join(import.meta.dir, "..", "apps");

export interface App {
  folder: string;
  files: string[];
  app: unknown;
  compose: unknown;
  composeText?: string | undefined;
  changelog?: unknown;
  icon: string | undefined;
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function loadApps(root = APPS): Promise<App[]> {
  const entries = await readdir(root, { withFileTypes: true });
  const folders = entries
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .toSorted();
  const readText = async (folder: string, name: string): Promise<string | undefined> => {
    const file = Bun.file(join(root, folder, name));
    return (await file.exists()) ? await file.text() : undefined;
  };
  const readYaml = async (folder: string, name: string): Promise<unknown> => {
    const text = await readText(folder, name);
    return text !== undefined ? parse(text) : undefined;
  };
  return Promise.all(
    folders.map(async (folder) => {
      const composeText = await readText(folder, "compose.yaml");
      return {
        folder,
        files: await readdir(join(root, folder)),
        app: await readYaml(folder, "app.yaml"),
        compose: composeText !== undefined ? parse(composeText) : undefined,
        composeText,
        changelog: await readYaml(folder, "changelog.yaml"),
        icon: await readText(folder, "icon.svg"),
      };
    }),
  );
}

/** The services of a compose file, by name. */
export function servicesOf(compose: unknown): [string, Record<string, unknown>][] {
  if (!isObject(compose) || !isObject(compose["services"])) return [];
  return Object.entries(compose["services"]).map(([name, s]) => [name, isObject(s) ? s : {}]);
}
