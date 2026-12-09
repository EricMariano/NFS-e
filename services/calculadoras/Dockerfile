# syntax=docker/dockerfile:1.7
# Imagens das duas calculadoras RTC da Receita Federal, fixadas por commit.
# As duas leem o mesmo banco SQLite, gerado pelos scripts Flyway do repositório
# do regime regular: por isso os dois commits são atualizados sempre em par.
#
#   docker build --target calculadora-simples -t calculadora-simples .
#   docker build --target calculadora-regular -t calculadora-regular .

ARG REGULAR_SHA=0d4b073da96db8d015e50736d1552bbc7623224e
ARG SIMPLES_SHA=a926d5a76095ac0295a6612a9a54db7ffead2396
# Build com Maven do sistema: o mvnw dos repositórios depende de um jar que não vem no código-fonte.
ARG BUILD_IMAGE=maven:3.10.2-eclipse-temurin-25
ARG JRE_IMAGE=eclipse-temurin:25-jre

# ---------- fontes ----------
FROM ${BUILD_IMAGE} AS fonte-regular
ARG REGULAR_SHA
ADD https://github.com/ReceitaFederal/calculadora-rtc-regime-regular/archive/${REGULAR_SHA}.tar.gz /tmp/src.tar.gz
RUN mkdir /src && tar -xzf /tmp/src.tar.gz -C /src --strip-components=1 && rm /tmp/src.tar.gz

FROM ${BUILD_IMAGE} AS fonte-simples
ARG SIMPLES_SHA
ADD https://github.com/ReceitaFederal/calculadora-rtc-simples-nacional/archive/${SIMPLES_SHA}.tar.gz /tmp/src.tar.gz
RUN mkdir /src && tar -xzf /tmp/src.tar.gz -C /src --strip-components=1 && rm /tmp/src.tar.gz

# ---------- banco SQLite (Flyway do repositório do regime regular) ----------
FROM fonte-regular AS banco
WORKDIR /src
RUN --mount=type=cache,target=/root/.m2 \
    mkdir -p calculadora/db \
 && mvn -B -q flyway:migrate -Dflyway.configFiles=./flyway/flyway-pro.conf --errors \
 && ls -lh calculadora/db/calculadora-pro.db

# ---------- jars ----------
FROM fonte-regular AS build-regular
WORKDIR /src
RUN --mount=type=cache,target=/root/.m2 \
    mvn -B -q -DskipTests package && cp target/api-regime-geral.jar /app.jar

FROM fonte-simples AS build-simples
WORKDIR /src
RUN --mount=type=cache,target=/root/.m2 \
    mvn -B -q -DskipTests package && cp target/api-simples-nacional.jar /app.jar

# ---------- runtime ----------
FROM ${JRE_IMAGE} AS runtime-base
RUN apt-get update && apt-get install -y --no-install-recommends curl && rm -rf /var/lib/apt/lists/* \
 && useradd --system --uid 10001 calculadora
WORKDIR /app
COPY --from=banco /src/calculadora/db/calculadora-pro.db /app/calculadora/db/calculadora-pro.db
ENV SPRING_PROFILES_ACTIVE=offline \
    JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75"
USER calculadora

FROM runtime-base AS calculadora-regular
ARG REGULAR_SHA
LABEL org.opencontainers.image.source="https://github.com/ReceitaFederal/calculadora-rtc-regime-regular" \
      org.opencontainers.image.revision="${REGULAR_SHA}"
COPY --from=build-regular /app.jar /app/app.jar
EXPOSE 8080 9101
HEALTHCHECK --interval=10s --timeout=3s --start-period=60s CMD curl -fs http://localhost:9101/health || exit 1
ENTRYPOINT ["java", "-jar", "/app/app.jar"]

FROM runtime-base AS calculadora-simples
ARG SIMPLES_SHA
LABEL org.opencontainers.image.source="https://github.com/ReceitaFederal/calculadora-rtc-simples-nacional" \
      org.opencontainers.image.revision="${SIMPLES_SHA}"
COPY --from=build-simples /app.jar /app/app.jar
EXPOSE 8082 9103
HEALTHCHECK --interval=10s --timeout=3s --start-period=60s CMD curl -fs http://localhost:9103/health || exit 1
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
