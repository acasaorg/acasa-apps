// Asks each registry whether the pinned image exists, and whether it runs on
// amd64 and arm64. Needs the internet.
import { isObject, loadApps, servicesOf } from "./apps.ts";

const ACCEPT = [
  "application/vnd.oci.image.index.v1+json",
  "application/vnd.docker.distribution.manifest.list.v2+json",
].join(", ");

export interface Image {
  registry: string;
  name: string;
  tag: string;
  digest: string;
}

export function parseImage(image: string): Image {
  const m = /^([^/]+)\/(.+):([^:@/]+)@(sha256:[0-9a-f]{64})$/.exec(image);
  if (!m?.[1] || !m[2] || !m[3] || !m[4])
    throw new Error(`"${image}" is not pinned by version and digest`);
  return {
    registry: m[1] === "docker.io" ? "registry-1.docker.io" : m[1],
    name: m[2],
    tag: m[3],
    digest: m[4],
  };
}

/** The platforms that an image index lists, such as "linux/arm64". */
export function platformsOf(index: unknown): Set<string> {
  const platforms = new Set<string>();
  if (!isObject(index) || !Array.isArray(index["manifests"])) return platforms;
  for (const entry of index["manifests"]) {
    const platform: unknown = isObject(entry) ? entry["platform"] : undefined;
    if (isObject(platform))
      platforms.add(`${String(platform["os"])}/${String(platform["architecture"])}`);
  }
  return platforms;
}

async function manifest({ registry, name }: Image, reference: string): Promise<Response> {
  const url = `https://${registry}/v2/${name}/manifests/${reference}`;
  const ask = (headers: Record<string, string>) =>
    fetch(url, { headers: { Accept: ACCEPT, ...headers }, signal: AbortSignal.timeout(20_000) });
  const first = await ask({});
  if (first.status !== 401) return first;

  // Public images still need an anonymous token.
  const challenge = first.headers.get("www-authenticate") ?? "";
  const field = (key: string) => new RegExp(`${key}="([^"]+)"`).exec(challenge)?.[1] ?? "";
  const auth = new URL(field("realm"));
  if (auth.protocol !== "https:")
    throw new Error(`${registry} asks for sign-in over an unsafe address`);
  auth.searchParams.set("service", field("service"));
  auth.searchParams.set("scope", `repository:${name}:pull`);
  const answer: unknown = await (await fetch(auth, { signal: AbortSignal.timeout(20_000) })).json();
  const token = isObject(answer) ? (answer["token"] ?? answer["access_token"]) : undefined;
  if (typeof token !== "string") throw new Error(`${registry} gave no token`);
  return ask({ Authorization: `Bearer ${token}` });
}

async function checkImage(image: string): Promise<{ problems: string[]; notes: string[] }> {
  const parsed = parseImage(image);
  const [pinned, tagged] = await Promise.all([
    manifest(parsed, parsed.digest),
    manifest(parsed, parsed.tag),
  ]);
  if (!pinned.ok)
    return { problems: [`${image}: the registry answered ${pinned.status}`], notes: [] };
  const platforms = platformsOf(await pinned.json());
  const problems = ["linux/amd64", "linux/arm64"]
    .filter((p) => !platforms.has(p))
    .map((p) => `${image}: does not support ${p}`);
  const now = tagged.headers.get("docker-content-digest");
  const notes =
    now === parsed.digest ? [] : [`${image}: the version now points to ${now ?? "nothing"}`];
  return { problems, notes };
}

if (import.meta.main) {
  const images = new Set<string>();
  for (const { compose } of await loadApps()) {
    for (const [, service] of servicesOf(compose)) images.add(String(service["image"]));
  }
  const results = await Promise.all([...images].map(checkImage));
  const problems = results.flatMap((r) => r.problems);
  for (const note of results.flatMap((r) => r.notes)) console.log(`note: ${note}`);
  for (const problem of problems) console.error(problem);
  console.log(`${images.size} images, ${problems.length} problems`);
  if (problems.length > 0) process.exit(1);
}
