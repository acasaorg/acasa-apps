import { expect, test } from "bun:test";

import { type App, isObject, loadApps } from "./apps.ts";
import { buildBundle } from "./build-index.ts";
import { check } from "./check.ts";
import { parseImage, platformsOf } from "./digests.ts";

const digest = `sha256:${"a".repeat(64)}`;
const image = `ghcr.io/some/app:1.0@${digest}`;
const icon =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#2f5d50"/></svg>';

function example(service: object, app: object = {}): App {
  return {
    folder: "some-app",
    files: ["app.yaml", "compose.yaml", "icon.svg"],
    icon,
    app: {
      id: "some-app",
      name: "Some app",
      description: "Does something.",
      category: "tools",
      version: "1.0",
      source: "https://example.com",
      maintainers: ["someone"],
      web: { service: "app", port: 80 },
      healthCheck: { path: "/" },
      data: [],
      minimumMemoryMB: 64,
      gpu: "none",
      networkIdentity: false,
      ...app,
    },
    compose: { services: { app: { image, ...service } } },
  };
}

test("every app in the catalogue passes", async () => {
  const apps = await loadApps();
  expect(apps.length).toBeGreaterThan(0);
  for (const app of apps) expect(check(app)).toEqual([]);
});

test("accepts data in the app's own folder", () => {
  expect(check(example({ volumes: ["${APP_DATA}/db:/var/lib/db"] }, { data: ["db"] }))).toEqual([]);
});

test.each([
  ["an image without a digest", { image: "ghcr.io/some/app:1.0" }, "digest"],
  ["an image without a version", { image: `ghcr.io/some/app@${digest}` }, "digest"],
  ["privileged mode", { privileged: true }, "privileged"],
  ["host networking", { network_mode: "host" }, "network_mode"],
  ["another container's network", { network_mode: "container:x" }, "network_mode"],
  [
    "the Docker socket",
    { volumes: ["/var/run/docker.sock:/var/run/docker.sock"] },
    "Docker socket",
  ],
  ["a folder of the server", { volumes: ["/etc:/etc"] }, "APP_DATA"],
  ["a way out of the data folder", { volumes: ["${APP_DATA}/../x:/x"] }, "APP_DATA"],
  ["an anonymous volume", { volumes: ["/data"] }, "APP_DATA"],
  ["a volume in long form", { volumes: [{ type: "bind", source: "/", target: "/x" }] }, "APP_DATA"],
  ["an open port", { ports: ["80:80"] }, "ports"],
  ["extra rights", { cap_add: ["SYS_ADMIN"] }, "cap_add"],
  ["a device", { devices: ["/dev/sda"] }, "devices"],
])("refuses %s", (_name, service, problem) => {
  expect(check(example(service)).join()).toContain(problem);
});

test("an exception allows only what it names, for its own service", () => {
  const exceptions = [{ service: "app", kind: "privileged", reason: "Needs it" }];
  expect(check(example({ privileged: true }, { exceptions }))).toEqual([]);
  expect(check(example({ network_mode: "host" }, { exceptions }))).not.toEqual([]);
});

test("refuses other top-level parts, unlisted data and a wrong id", () => {
  const app = example({ volumes: ["${APP_DATA}/db:/db"] }, { id: "other" });
  app.compose = { ...(isObject(app.compose) ? app.compose : {}), volumes: { x: {} } };
  const problems = check(app).join();
  for (const text of ['"volumes" is not allowed', "not listed", "like the folder"])
    expect(problems).toContain(text);
});

test("reads images and platforms", () => {
  expect(parseImage(image)).toEqual({ registry: "ghcr.io", name: "some/app", tag: "1.0", digest });
  expect(
    platformsOf({ manifests: [{ platform: { os: "linux", architecture: "arm64" } }] }),
  ).toEqual(new Set(["linux/arm64"]));
});

test("refuses a missing icon.svg", () => {
  const app = example({});
  app.files = ["app.yaml", "compose.yaml"];
  expect(check(app).join()).toContain("icon.svg is missing");
});

test("refuses a web service that is not in compose.yaml", () => {
  const problems = check(example({}, { web: { service: "other", port: 80 } })).join();
  expect(problems).toContain('service "other" is not in compose.yaml');
});

test("refuses a data folder that no volume uses", () => {
  expect(check(example({}, { data: ["db"] })).join()).toContain("is not used");
});

test("refuses a compose file without services", () => {
  const app = example({});
  app.compose = {};
  expect(check(app).join()).toContain("has no services");
});

test("refuses an image without a digest", () => {
  expect(() => parseImage("ghcr.io/some/app:1.0")).toThrow("digest");
});

test("maps docker.io to the registry API host", () => {
  expect(parseImage(`docker.io/some/app:1.0@${digest}`).registry).toBe("registry-1.docker.io");
});

test("platformsOf returns an empty set for no index", () => {
  expect(platformsOf(null)).toEqual(new Set());
});

test("refuses an icon without an svg element", () => {
  const app = example({});
  app.icon = "<div></div>";
  expect(check(app).join()).toContain("must be svg");
});

test("refuses an icon with a script element", () => {
  const app = example({});
  app.icon = "<SVG><SCRIPT>alert(1)</SCRIPT></SVG>";
  expect(check(app).join()).toContain('"SCRIPT" is not allowed');
});

test("refuses an icon with an attribute that runs code", () => {
  const app = example({});
  app.icon = '<svg ONLOAD="alert(1)"></svg>';
  expect(check(app).join()).toContain('"ONLOAD" of "svg" is not allowed');
});

test("accepts a good icon", () => {
  expect(check(example({}))).toEqual([]);
});

test("accepts a valid changelog matching app.yaml version", () => {
  const app = example({});
  app.changelog = [
    {
      version: "1.0",
      date: "2026-12-30",
      githubReleaseTag: "v1.0",
      breaking: false,
      maintainerNote: "Clean initial release.",
      upstreamSummary: "Initial release.",
    },
  ];
  expect(check(app)).toEqual([]);
});

test("refuses a changelog whose latest version mismatches app.yaml or repeats versions", () => {
  const app = example({});
  app.changelog = [
    { version: "0.9", date: "2026-12-20" },
    { version: "0.9", date: "2026-12-10" },
  ];
  const problems = check(app).join();
  expect(problems).toContain('must match app.yaml version "1.0"');
  expect(problems).toContain('duplicate version "0.9"');
});

test("refuses reserved or duplicate keys in envDefaults and autoSecrets", () => {
  const problems = check(
    example(
      {},
      {
        envDefaults: [
          { key: "APP_DATA", default: "/bad", description: "Reserved" },
          { key: "TZ", default: "UTC", description: "Timezone" },
        ],
        autoSecrets: [{ key: "TZ", description: "Duplicate" }],
      },
    ),
  ).join();
  expect(problems).toContain("reserved runtime variable");
  expect(problems).toContain('duplicate env key "TZ"');
});

test("buildBundle excludes example apps and embeds compose and changelog", async () => {
  const bundle = buildBundle(await loadApps());
  expect(bundle.format).toBe("acasa-catalogue-bundle-v1");
  expect(bundle.apps.length).toBeGreaterThanOrEqual(5);
  expect(bundle.apps.some((e) => e.app["id"] === "whoami")).toBe(false);
  for (const entry of bundle.apps) {
    expect(entry.composeYaml).toContain("services:");
    expect(entry.iconSvg).toContain("<svg");
  }
});
