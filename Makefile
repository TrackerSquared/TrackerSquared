REGISTRY := ghcr.io/trackersquared/trackersquared
VERSION := $(shell git describe --tags --always --dirty)
COMMIT := $(shell git rev-parse --short HEAD)

MAJOR := $(shell echo $(VERSION) | sed -n 's/^v\?\([0-9]*\)\..*/\1/p')
MINOR := $(shell echo $(VERSION) | sed -n 's/^v\?\([0-9]*\.[0-9]*\)\..*/\1/p')

.PHONY: all build push clean test
all: build

build:
	docker build \
		--build-arg VERSION=$(VERSION) --build-arg COMMIT=$(COMMIT) \
		-t $(REGISTRY):$(VERSION) \
		$(if $(MAJOR),-t $(REGISTRY):$(MAJOR)) $(if $(MINOR),-t $(REGISTRY):$(MINOR)) \
		-t $(REGISTRY):latest .

push: build
	docker push $(REGISTRY):$(VERSION)
	$(if $(MAJOR),docker push $(REGISTRY):$(MAJOR))
	$(if $(MINOR),docker push $(REGISTRY):$(MINOR))
	docker push $(REGISTRY):latest

clean:
	rm trackersquared
	rm -r web/dist

test:
	go test ./...
