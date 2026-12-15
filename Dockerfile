FROM node:24-alpine AS build
WORKDIR /app
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
# A checkout made with umask 077 can leave Vite's copied assets readable
# only by root. Only the public build is shared with the runtime users.
RUN npm run build && chmod -R a+rX dist

FROM golang:1.27-alpine AS classroom-build
WORKDIR /src
COPY api/go.mod api/go.sum ./
RUN --mount=type=cache,target=/go/pkg/mod go mod download
COPY api/*.go ./
RUN --mount=type=cache,target=/go/pkg/mod \
    --mount=type=cache,target=/root/.cache/go-build \
    CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/classroom .

FROM alpine:3.22 AS classroom
RUN apk --no-cache upgrade
WORKDIR /app
COPY --from=classroom-build /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
COPY --from=classroom-build /out/classroom /usr/local/bin/classroom
COPY --from=build --chown=65532:65532 --chmod=0400 /app/private/classroom-catalog.json ./classroom-catalog.json
ENV CLASSROOM_CATALOG=/app/classroom-catalog.json
RUN mkdir /lectures /rooms && chown 65532:65532 /lectures /rooms && chmod 700 /lectures /rooms
USER 65532:65532
ENV HOST=0.0.0.0 PORT=4318
EXPOSE 4318
HEALTHCHECK --interval=5s --timeout=3s CMD wget -q -O /dev/null http://127.0.0.1:4318/ready || exit 1
ENTRYPOINT ["/usr/local/bin/classroom"]

FROM nginx:stable-alpine AS web
RUN apk --no-cache upgrade
COPY --chmod=0644 nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s CMD wget -q -O /dev/null http://127.0.0.1/health || exit 1
