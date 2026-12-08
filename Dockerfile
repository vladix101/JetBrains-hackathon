# 1) Web apps (display + phone) -> backend/src/main/resources/static
FROM node:22-slim AS web
WORKDIR /src
COPY package.json package-lock.json tsconfig.base.json ./
COPY shared/package.json shared/
COPY frontend/package.json frontend/
COPY phone/package.json phone/
RUN npm ci
COPY shared shared
COPY frontend frontend
COPY phone phone
RUN npm run build

# 2) Kotlin server
FROM eclipse-temurin:21-jdk AS server
WORKDIR /src
COPY gradlew settings.gradle.kts build.gradle.kts ./
COPY gradle gradle
RUN chmod +x gradlew && ./gradlew --version --no-daemon
COPY backend backend
COPY --from=web /src/backend/src/main/resources/static backend/src/main/resources/static
RUN ./gradlew :backend:installDist -x buildWeb --no-daemon

# 3) Runtime
FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=server /src/backend/build/install/backend ./
COPY data ./data
ENV DATA_DIR=/app/data \
    PORT=8080 \
    JAVA_OPTS="-XX:MaxRAMPercentage=75 -XX:+UseSerialGC"
EXPOSE 8080
CMD ["./bin/backend"]
