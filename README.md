# acasa apps

The app catalogue of acasa. The promise: every app update is tested before users get it.

> **In early development.** The catalogue holds five apps that nobody has started from these files yet, and one tiny example that proves the checks work. No acasa server can install from it yet, and the upgrade tests don't exist yet.

## What an app looks like

```
apps/<id>/
  app.yaml        name, category, ports, health check, data folders, settings
  compose.yaml    the containers, every image pinned by version and digest
  icon.svg
```

[The app format](docs/app-format.md) explains every field. Two more parts join with the upgrade tests: `test/` and `hooks.yaml`.

## Commands

Install [mise](https://mise.jdx.dev), then:

```bash
mise install
make check     # must pass before a pull request
make digests   # asks the registries about every pinned image, needs the internet
```

## Help test

The most useful help is running an update on your own server and saying what happened. The command for it doesn't exist yet. [Testing an update](docs/testing-an-update.md) says how it will work.

To add an app, read [Adding an app](docs/adding-an-app.md) and the [contribution guide](https://github.com/acasaorg/.github/blob/main/CONTRIBUTING.md). All docs are in [docs/README.md](docs/README.md).

## Licence

[AGPL-3.0-or-later](LICENSE). The apps themselves have their own licences.
