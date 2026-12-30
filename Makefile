.DEFAULT_GOAL := check
MAKEFLAGS += --no-print-directory
READY := node_modules/.installed

.PHONY: check apps format lint types test links secrets digests index
check: $(READY)
	$(MAKE) -j4 --output-sync=target apps format lint types test links secrets

index: $(READY)
	bun tools/build-index.ts

$(READY): package.json bun.lock
	bun install --frozen-lockfile
	touch $@

# The format of every app, and the rules for its compose file.
apps: $(READY)
	bun tools/check.ts

format:
	bun run fmt:check
lint:
	bun run lint
types:
	bun run typecheck
test:
	bun test
links:
	lychee --offline --include-fragments --no-progress --exclude-path node_modules '**/*.md'
secrets:
	betterleaks git --redact .

# Asks the registries about every pinned image. Needs the internet.
digests: $(READY)
	bun tools/digests.ts

# Everything that a pull request has to pass.
.PHONY: verify
verify: check digests
