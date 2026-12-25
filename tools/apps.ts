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
  const read = async (folder: string, name: string): Promise<unknown> => {
    const file = Bun.file(join(root, folder, name));
    return (await file.exists()) ? parse(await file.text()) : undefined;
  };
  const readIcon = async (folder: string): Promise<string | undefined> => {
    const file = Bun.file(join(root, folder, "icon.svg"));
    return (await file.exists()) ? await file.text() : undefined;
  };
  return Promise.all(
    folders.map(async (folder) => ({
      folder,
      files: await readdir(join(root, folder)),
      app: await read(folder, "app.yaml"),
      compose: await read(folder, "compose.yaml"),
      icon: await readIcon(folder),
    })),
  );
}

/** The services of a compose file, by name. */
export function servicesOf(compose: unknown): [string, Record<string, unknown>][] {
  if (!isObject(compose) || !isObject(compose["services"])) return [];
  return Object.entries(compose["services"]).map(([name, s]) => [name, isObject(s) ? s : {}]);
}
