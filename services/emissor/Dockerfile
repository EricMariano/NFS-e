# syntax=docker/dockerfile:1.7
FROM maven:3.10.2-eclipse-temurin-25 AS build
WORKDIR /src
COPY pom.xml ./
RUN --mount=type=cache,target=/root/.m2 mvn -B -q dependency:go-offline
COPY src src
# Testes rodam no CI e com o Postgres do compose; o build da imagem não tem banco.
RUN --mount=type=cache,target=/root/.m2 mvn -B -q -DskipTests package && cp target/emissor.jar /app.jar

FROM eclipse-temurin:25-jre
RUN apt-get update && apt-get install -y --no-install-recommends curl && rm -rf /var/lib/apt/lists/* \
 && useradd --system --uid 10001 emissor
WORKDIR /app
COPY --from=build /app.jar /app/app.jar
USER emissor
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75"
EXPOSE 8090 9190
HEALTHCHECK --interval=10s --timeout=3s --start-period=40s CMD curl -fs http://localhost:9190/health || exit 1
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
