REGISTRY := ghcr.io/trackersquared/trackersquared
VERSION := $(shell git describe --tags --always --dirty)
COMMIT := $(shell git rev-parse --short HEAD)

MAJOR := $(shell echo $(VERSION) | sed -nE 's/^v([0-9]+)\.[0-9]+\.[0-9]+$$/\1/p')
MINOR := $(shell echo $(VERSION) | sed -nE 's/^v([0-9]+\.[0-9]+)\.[0-9]+$$/\1/p')
FLOATING := $(if $(MAJOR),$(MAJOR) $(MINOR) latest)

.PHONY: all build push build-dev push-dev run clean test format fmt-check ci ci-go ci-web
all: build

build:
	docker build \
		--build-arg VERSION=$(VERSION) --build-arg COMMIT=$(COMMIT) \
		-t $(REGISTRY):$(VERSION) \
		$(foreach t,$(FLOATING),-t $(REGISTRY):$(t)) .

push: build
	docker push $(REGISTRY):$(VERSION)
	$(foreach t,$(FLOATING),docker push $(REGISTRY):$(t) &&) true

build-dev:
	docker build \
		--build-arg VERSION=$(VERSION) --build-arg COMMIT=$(COMMIT) \
		-t $(REGISTRY):develop .

push-dev: build-dev
	docker push $(REGISTRY):develop

run:
	cd web && npm run build
	go run ./cmd/trackersquared

clean:
	rm -f trackersquared
	find web/dist -mindepth 1 ! -name .gitkeep -delete

test:
	go test ./...

ci:
	$(MAKE) ci-go
	$(MAKE) ci-web


fmt-check:
	@test -z "$$(gofmt -l .)" || { echo "These files need make format:"; gofmt -l .; exit 1; }

ci-go: fmt-check
	go vet ./...
	go build ./...
	go test ./...

ci-web:
	cd web && npm ci
	cd web && npm run lint
	cd web && npm test
	cd web && npm run contrast
	cd web && npm run build
