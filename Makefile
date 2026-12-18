.PHONY: dist check-style test lint

GO ?= go
PNPM ?= pnpm

DIST_DIR := dist
WEBAPP_DIR := webapp

dist:
	$(GO) build -o server/plugin ./cmd/plugin/main.go
	cd $(WEBAPP_DIR) && $(PNPM) install --frozen-lockfile
	cd $(WEBAPP_DIR) && $(PNPM) run build
	mkdir -p $(DIST_DIR)
	tar -czf $(DIST_DIR)/cleanup-manager-1.0.0.tar.gz plugin.json server/plugin webapp/dist/main.js

check-style:
	$(GO) vet ./...
	cd $(WEBAPP_DIR) && $(PNPM) run lint
	cd $(WEBAPP_DIR) && $(PNPM) run check-types

test:
	$(GO) test ./...
	cd $(WEBAPP_DIR) && $(PNPM) run test

audit:
	cd $(WEBAPP_DIR) && $(PNPM) audit --prod
