# App format

An app is a folder in `apps/`. Its name is the app's `id`.

| File | What it holds | Checked today |
| --- | --- | --- |
| `app.yaml` | What acasa needs to know. The exact fields are in [`schema/app.schema.json`](../schema/app.schema.json) | Yes |
| `compose.yaml` | The containers | Yes |
| `changelog.yaml` | Newest-first version timeline combining maintainer upgrade notes and upstream GitHub release summaries ([`schema/changelog.schema.json`](../schema/changelog.schema.json)) | Yes |
| `icon.svg` | The icon on the home screen | That it only draws, as [described below](#the-icon) |
| `hooks.yaml` | A database dump before a backup, if the app needs one | No, the format isn't decided |
| `test/` | Sample data, and a check that the app really works | No, arrives with the upgrade tests |

## Rules

- **Images** are pinned by version and digest: `registry/name:version@sha256:...`.
- **All state lives under the app's own data folder.** Use `${APP_DATA}/<folder>` in `compose.yaml`, and list each folder under `data` in `app.yaml`. No anonymous volumes. Media libraries outside this folder are never part of a rollback.
- **No privileged containers, host networking or Docker socket** unless the app cannot work without it. An exception names the service, the kind and the reason. The user sees a visible warning. See the [review policy](review-policy.md).
- **Secrets are generated on the user's server.** Never write one here.
- **No published ports.** Containers listen on the server's internal address, and the gateway gives each app its port. That is how acasa keeps an app closed while it checks an update.
- **Other kinds of ports**, such as AdGuard Home's DNS, are declared under `ports` in `app.yaml`. They can't be held closed, so the app's data is marked as at risk during the check. Such a port must be free on the server. Port 53 often isn't: on Ubuntu, `systemd-resolved` normally listens there, and an app that needs it can't start.
- **Only known options** are allowed in `compose.yaml`. The list is in [`tools/check.ts`](../tools/check.ts). Adding one needs the owner.

`acasa-hostd` will check the same rules again on the user's server, because it trusts nothing that it didn't check itself.

## The icon

An icon comes from outside, and an SVG can hold scripts and load other files. So `icon.svg` may only draw. The check reads it as XML, and refuses whatever isn't on its lists:

- The outermost element is `svg` in the SVG namespace. No DOCTYPE, no processing instructions, no CDATA.
- **Only listed elements and attributes:** shapes, groups, gradients, masks, clip paths and `use`. No text, patterns, filters, pictures, links to pages or animations. Of the notes that Inkscape leaves, only the usual ones pass.
- **Links only lead to a place in the file,** as `#name` or `url(#name)`.
- **A drawing may not multiply.** What a `use` points to may only refer to gradients. The same holds for masks and clip paths, but they may contain a `use`. The icon may draw at most 2,000 elements, counting each repeated one, with 256 KB of attributes in all. `mask` and `clip-path` take only `none` or one `url(#name)`. Otherwise a tiny file could freeze a browser.
- **No dashed lines** (`stroke-dasharray`), because very small dashes can freeze a browser too. Turn them into paths.
- At most 64 KB, and no control characters.
- `style` as an attribute takes the listed properties. A `<style>` element is refused.

The lists are in [`tools/icon.ts`](../tools/icon.ts). When a good icon is refused, export it again as a plain or optimized SVG, with text turned into paths. Adding to a list needs the owner.

## Fields that need an explanation

| Field | Meaning |
| --- | --- |
| `healthCheck.path` | Answers with status 200 only when the app really works. A failed check rolls the update back |
| `networkIdentity` | Whether the app can sign people in by the identity that acasa passes on |
| `minimumAcasaVersion` | The oldest acasa version that the app needs |
| `example` | The app only proves that the checks work. It never appears in the store |
