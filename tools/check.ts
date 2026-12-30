// Checks the format of every app and the rules that its compose file must follow.
// acasa-hostd checks the same rules again on the user's server.
import { Ajv2020 } from "ajv/dist/2020.js";

import schema from "../schema/app.schema.json";
import changelogSchema from "../schema/changelog.schema.json";
import { type App, isObject, loadApps, servicesOf } from "./apps.ts";
import { checkIcon } from "./icon.ts";

const ajv = new Ajv2020({ allErrors: true });
const validate = ajv.compile(schema);
const validateChangelog = ajv.compile(changelogSchema);
const PINNED = /^[a-z0-9.-]+\.[a-z]+(:\d+)?\/[a-z0-9._/-]+:[\w][\w.-]*@sha256:[0-9a-f]{64}$/;
const RESERVED_ENV =
  /^(APP_DATA|APP_URL|ACASA_.*|COMPOSE_.*|DOCKER_.*|LD_.*|PATH|HOME|USER|SHELL|TMPDIR|SSL_.*|.*_PROXY)$/;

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

export function check({ folder, files, app, compose, changelog, icon }: App): string[] {
  const problems: string[] = [];
  for (const name of ["app.yaml", "compose.yaml", "icon.svg"]) {
    if (!files.includes(name)) problems.push(`${name} is missing`);
  }
  if (icon !== undefined) {
    for (const problem of checkIcon(icon)) problems.push(`icon.svg: ${problem}`);
  } else if (files.includes("icon.svg")) problems.push("icon.svg: is not a file");
  if (!validate(app)) {
    for (const e of validate.errors ?? [])
      problems.push(`app.yaml: ${e.instancePath || "/"} ${e.message}`);
  }
  if (!isObject(app)) return problems;

  if (app["id"] !== folder) problems.push(`app.yaml: id must be "${folder}", like the folder`);
  if (isObject(app["settings"]) && !ajv.validateSchema(app["settings"])) {
    problems.push(`app.yaml: settings is not a valid JSON Schema: ${ajv.errorsText()}`);
  }

  checkEnvLists(app, problems);
  if (changelog !== undefined) checkChangelog(app, changelog, problems);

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

function checkEnvLists(app: Record<string, unknown>, problems: string[]) {
  const seen = new Set<string>();
  for (const field of ["envDefaults", "autoSecrets"] as const) {
    for (const entry of list(app[field])) {
      if (!isObject(entry) || typeof entry["key"] !== "string") continue;
      const key = entry["key"];
      if (RESERVED_ENV.test(key)) {
        problems.push(`app.yaml: ${field}: "${key}" is a reserved runtime variable`);
      }
      if (seen.has(key)) {
        problems.push(`app.yaml: ${field}: duplicate env key "${key}"`);
      }
      seen.add(key);
    }
  }
}

function checkChangelog(app: Record<string, unknown>, changelog: unknown, problems: string[]) {
  if (!validateChangelog(changelog) || !Array.isArray(changelog)) {
    for (const e of validateChangelog.errors ?? []) {
      problems.push(`changelog.yaml: ${e.instancePath || "/"} ${e.message}`);
    }
    return;
  }
  const versions: string[] = [];
  for (const entry of changelog) {
    if (isObject(entry) && typeof entry["version"] === "string") {
      versions.push(entry["version"]);
    }
  }
  if (versions[0] !== app["version"]) {
    problems.push(
      `changelog.yaml: latest entry "${versions[0] ?? ""}" must match app.yaml version "${String(app["version"])}"`,
    );
  }
  const seen = new Set<string>();
  for (const version of versions) {
    if (seen.has(version)) {
      problems.push(`changelog.yaml: duplicate version "${version}"`);
    }
    seen.add(version);
  }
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
