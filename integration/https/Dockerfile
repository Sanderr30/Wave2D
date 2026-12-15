# Keep Caddy's upstream main package and default modules. Lock the dependency
# versions separately from the classroom API and verify them in CI.
FROM golang:1.27-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN --mount=type=cache,target=/go/pkg/mod \
    --mount=type=cache,target=/root/.cache/go-build \
    version="$(go list -mod=readonly -m -f '{{.Version}}' github.com/caddyserver/caddy/v2)" && \
    CGO_ENABLED=0 go build -mod=readonly -trimpath \
        -ldflags="-s -w -X github.com/caddyserver/caddy/v2.CustomVersion=$version+wave2d" \
        -o /out/caddy github.com/caddyserver/caddy/v2/cmd/caddy && \
    go mod verify

FROM alpine:3.24
RUN apk --no-cache upgrade && apk add --no-cache ca-certificates
COPY --from=build /out/caddy /usr/bin/caddy
# Reuse the official image's directories, including existing ACME accounts.
ENV XDG_DATA_HOME=/data XDG_CONFIG_HOME=/config
EXPOSE 80 443
CMD ["caddy", "run", "--config", "/etc/caddy/Caddyfile", "--adapter", "caddyfile"]
