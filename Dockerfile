FROM --platform=$BUILDPLATFORM node:22-alpine AS web-builder
WORKDIR /web
COPY web/package*.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM --platform=$BUILDPLATFORM golang:1.26 AS build-stage
WORKDIR /app
COPY go.mod go.sum ./
RUN go mod download
COPY . .
COPY --from=web-builder /web/dist ./web/dist
ARG VERSION=dev
ARG COMMIT=none
ARG TARGETOS
ARG TARGETARCH
RUN CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -ldflags="-s -w -X 'github.com/TrackerSquared/TrackerSquared/internal/config.Version=${VERSION}' -X 'github.com/TrackerSquared/TrackerSquared/internal/config.Commit=${COMMIT}'" \
    -o /trackersquared ./cmd/trackersquared

FROM gcr.io/distroless/base-debian12 AS build-release-stage
ARG VERSION=dev
ARG COMMIT=none
LABEL org.opencontainers.image.title="Tracker Squared" \
      org.opencontainers.image.description="Self-hosted dashboard for private BitTorrent trackers" \
      org.opencontainers.image.source="https://github.com/TrackerSquared/TrackerSquared" \
      org.opencontainers.image.url="https://github.com/TrackerSquared/TrackerSquared" \
      org.opencontainers.image.licenses="AGPL-3.0-only" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${COMMIT}"
WORKDIR /
COPY definitions/ /definitions
COPY icons/ /icons
COPY userscripts/ /userscripts
COPY --from=build-stage /trackersquared /trackersquared
EXPOSE 8080
USER nonroot:nonroot
ENTRYPOINT [ "/trackersquared" ]
