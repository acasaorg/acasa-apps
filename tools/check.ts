// Checks the format of every app and the rules that its compose file must follow.
// acasa-hostd checks the same rules again on the user's server.
import { Ajv2020 } from "ajv/dist/2020.js";

import schema from "../schema/app.schema.json";
import { type App, isObject, loadApps, servicesOf } from "./apps.ts";

const ajv = new Ajv2020({ allErrors: true });
const validate = ajv.compile(schema);
const PINNED = /^[a-z0-9.-]+\.[a-z]+(:\d+)?\/[a-z0-9._/-]+:[\w][\w.-]*@sha256:[0-9a-f]{64}$/;

/** Every option an app may use. Anything else is refused, so nothing slips through unseen. */
const ALLOWED = new Set([
  "command",
  "depends_on",
  "entrypoint",
  "environment",
  "expose",
  "healthcheck",
  "image",
  "init",
  "labels",
  "network_mode",
  "privileged",
  "read_only",
  "restart",
  "shm_size",
  "stop_grace_period",
  "tmpfs",
  "user",
  "volumes",
]);

export function check({ folder, files, app, compose, icon }: App): string[] {
  const problems: string[] = [];
  for (const name of ["app.yaml", "compose.yaml", "icon.svg"]) {
    if (!files.includes(name)) problems.push(`${name} is missing`);
  }
  if (icon !== undefined) {
    if (!/<svg(?=[\s/>])/i.test(icon)) problems.push("icon.svg: has no svg element");
    if (/<script(?=[\s/>])/i.test(icon)) problems.push("icon.svg: has a script element");
    if (/\son[a-z]+\s*=/i.test(icon) || /javascript\s*:/i.test(icon)) {
      problems.push("icon.svg: has an attribute that runs code");
    }
  }
  if (!validate(app)) {
    for (const e of validate.errors ?? [])
      problems.push(`app.yaml: ${e.instancePath || "/"} ${e.message}`);
  }
  if (!isObject(app)) return problems;

  if (app["id"] !== folder) problems.push(`app.yaml: id must be "${folder}", like the folder`);
  if (isObject(app["settings"]) && !ajv.validateSchema(app["settings"])) {
    problems.push(`app.yaml: settings is not a valid JSON Schema: ${ajv.errorsText()}`);
  }

  const services = servicesOf(compose);
  if (services.length === 0) problems.push("compose.yaml: has no services");
  if (isObject(compose)) {
    for (const key of Object.keys(compose)) {
      if (key !== "services") problems.push(`compose.yaml: "${key}" is not allowed`);
    }
  }

  const names = new Set(services.map(([name]) => name));
  const mentioned = [app["web"], ...list(app["ports"]), ...list(app["exceptions"])];
  for (const entry of mentioned) {
    if (isObject(entry) && typeof entry["service"] === "string" && !names.has(entry["service"])) {
      problems.push(`app.yaml: service "${entry["service"]}" is not in compose.yaml`);
    }
  }

  const data = new Set<string>();
  for (const [name, service] of services) {
    const say = (problem: string) => problems.push(`compose.yaml: ${name}: ${problem}`);
    const excused = (kind: string) =>
      list(app["exceptions"]).some(
        (e) => isObject(e) && e["service"] === name && e["kind"] === kind,
      );

    for (const key of Object.keys(service)) {
      if (!ALLOWED.has(key)) say(`"${key}" is not allowed`);
    }
    if (typeof service["image"] !== "string" || !PINNED.test(service["image"])) {
      say("image must look like registry/name:version@sha256:digest");
    }
    if (
      service["privileged"] !== undefined &&
      service["privileged"] !== false &&
      !excused("privileged")
    ) {
      say("privileged needs an exception in app.yaml");
    }
    const network = service["network_mode"];
    if (network !== undefined && !(network === "host" && excused("host-network"))) {
      say('network_mode may only be "host", with an exception in app.yaml');
    }
    for (const volume of list(service["volumes"])) {
      const mount = typeof volume === "string" ? /^([^:]+):(\/[^:]*)(:ro)?$/.exec(volume) : null;
      const from = mount?.[1] ?? "";
      const own = /^\$\{APP_DATA\}\/([A-Za-z0-9_-]+)$/.exec(from)?.[1];
      if (own !== undefined) data.add(own);
      else if (from === "/var/run/docker.sock") {
        if (!excused("docker-socket")) say("the Docker socket needs an exception in app.yaml");
      } else say(`volume "${JSON.stringify(volume)}" must be "\${APP_DATA}/folder:/path"`);
    }
  }
  const declared = new Set(list(app["data"]));
  for (const folderName of new Set([...data, ...declared])) {
    if (!data.has(String(folderName)))
      problems.push(`app.yaml: data folder "${String(folderName)}" is not used`);
    if (!declared.has(folderName))
      problems.push(`app.yaml: data folder "${String(folderName)}" is not listed`);
  }
  return problems;
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

if (import.meta.main) {
  const apps = await loadApps();
  let failed = false;
  for (const app of apps) {
    const problems = check(app);
    failed ||= problems.length > 0;
    console.log(`${app.folder}: ${problems.length === 0 ? "ok" : `${problems.length} problems`}`);
    for (const problem of problems) console.error(`  ${problem}`);
  }
  if (failed) process.exit(1);
}
