REGISTRY := ghcr.io/trackersquared/trackersquared
VERSION := $(shell git describe --tags --always --dirty)
COMMIT := $(shell git rev-parse --short HEAD)

MAJOR := $(shell echo $(VERSION) | sed -nE 's/^v([0-9]+)\.[0-9]+\.[0-9]+$$/\1/p')
MINOR := $(shell echo $(VERSION) | sed -nE 's/^v([0-9]+\.[0-9]+)\.[0-9]+$$/\1/p')
FLOATING := $(if $(MAJOR),$(MAJOR) $(MINOR) latest)

.PHONY: all build push clean test
all: build

build:
	docker build \
		--build-arg VERSION=$(VERSION) --build-arg COMMIT=$(COMMIT) \
		-t $(REGISTRY):$(VERSION) \
		$(foreach t,$(FLOATING),-t $(REGISTRY):$(t)) .

push: build
	docker push $(REGISTRY):$(VERSION)
	$(foreach t,$(FLOATING),docker push $(REGISTRY):$(t) &&) true

clean:
	rm trackersquared
	rm -r web/dist

test:
	go test ./...
