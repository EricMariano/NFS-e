# syntax=docker/dockerfile:1.7
# Gerador de DANFSe da Receita Federal, fixado por commit.
# Não usamos o Dockerfile do repositório porque ele fixa GOARCH=amd64,
# o que quebra em máquinas arm64 (Apple Silicon e servidores Graviton/Ampere).
ARG DANFSE_SHA=8d79e6b2f7fad6375340afcb51c85ed370c64a14

FROM --platform=$BUILDPLATFORM golang:1.27.1 AS build
ARG DANFSE_SHA
ARG TARGETOS
ARG TARGETARCH
ADD https://github.com/ReceitaFederal/calculadora-rtc-gerador-danfse/archive/${DANFSE_SHA}.tar.gz /tmp/src.tar.gz
WORKDIR /app
RUN tar -xzf /tmp/src.tar.gz --strip-components=1 && rm /tmp/src.tar.gz
RUN go mod download
RUN go install github.com/swaggo/swag/cmd/swag@v1.16.6 && /go/bin/swag init -g cmd/danfse/main.go -o ./api/swagger
RUN CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -o /danfse-service ./cmd/danfse

FROM alpine:3
ARG DANFSE_SHA
LABEL org.opencontainers.image.source="https://github.com/ReceitaFederal/calculadora-rtc-gerador-danfse" \
      org.opencontainers.image.revision="${DANFSE_SHA}"
RUN apk add --no-cache ca-certificates tzdata wget && adduser -S -u 10001 danfse
ENV TZ=America/Sao_Paulo
WORKDIR /app
COPY --from=build /danfse-service .
USER danfse
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s CMD wget -qO- http://localhost:8080/health/ready || exit 1
ENTRYPOINT ["./danfse-service"]
