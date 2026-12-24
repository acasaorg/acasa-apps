# Adding an app

**An app is added only when it has a maintainer:** somebody who uses it and looks after its updates here.

acasa launches with 10 apps, not 30: Immich, Jellyfin, Silo, Vaultwarden, Nextcloud, Home Assistant, Paperless-ngx, AdGuard Home, Syncthing and Uptime Kuma. They arrive in step 3 of acasa's build order. More follow only when each has a maintainer.

1. Open an app request first, so that nobody works on the same app twice.
2. Copy `apps/whoami` to `apps/<id>`, and remove `example: true`.
3. Fill in `app.yaml` and `compose.yaml` by the [app format](app-format.md).
4. Find the digest of each image, for example with `docker buildx imagetools inspect <image>:<version>`. Use the digest of the whole list, not of one platform. The image must support amd64 and arm64.
5. Take `icon.svg` unchanged from the project's own source, and only when its licence allows that. Name the author, the licence and the address in a comment in `app.yaml`. Never draw an imitation.
6. Run `make check` and `make digests`.
7. Open a pull request. Say what you tested, and what you didn't. New apps need the owner.
