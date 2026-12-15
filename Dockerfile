FROM node:24-alpine AS build
WORKDIR /app
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM golang:1.25-alpine AS classroom-build
WORKDIR /src
COPY api/go.mod api/main.go api/server.go api/room_results.go api/room_store.go api/study.go api/provider.go api/slides.go api/slide_polls.go api/courses.go api/blocks.go ./
RUN CGO_ENABLED=0 go build -trimpath -o /out/classroom .

FROM alpine:3.22 AS classroom
WORKDIR /app
COPY --from=classroom-build /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
COPY --from=classroom-build /out/classroom /usr/local/bin/classroom
COPY --from=build /app/public/classroom-catalog.json ./web/public/classroom-catalog.json
RUN mkdir /lectures /rooms && chown 65532:65532 /lectures /rooms && chmod 700 /lectures /rooms
USER 65532:65532
ENV HOST=0.0.0.0 PORT=4318
EXPOSE 4318
HEALTHCHECK --interval=5s --timeout=3s CMD wget -q -O /dev/null http://127.0.0.1:4318/api/classroom/status || exit 1
ENTRYPOINT ["/usr/local/bin/classroom"]

FROM nginx:stable-alpine AS web
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s CMD wget -q -O /dev/null http://127.0.0.1/health || exit 1
