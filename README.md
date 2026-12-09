# NGINX Playground

Hands-on NGINX learning project using native Node.js
and Docker Compose.

## Requirements

- Node.js 22+
- Docker Desktop
- Docker Compose v2

## Start

```bash
docker compose up -d --build --wait
```

## Architecture

Browser -> NGINX -> Node.js

NGINX is the only service with a published host port.

| Service | Address |
|---------|---------|
| NGINX | http://localhost:8080 |
| Backend 1 | backend1:3000 |
| Backend 2 | backend2:3000 |
| Backend 3 | backend3:3000 |

Only Backend 1 receives proxied requests in Phase 5.

## Endpoints

| Endpoint | Responsibility |
|----------|----------------|
| / | Flight Operations Dashboard |
| /api/info | Backend diagnostics |
| /health | Backend liveness |
| /nginx-health | NGINX liveness |
| /gateway/ | Static NGINX page |
| /api/slow?ms=5000 | Timeout experiment |

## Validate and reload

```bash
docker compose exec nginx nginx -t && \
docker compose exec nginx nginx -s reload
```

## Tests

```bash
npm test
npm run test:docker
npm run test:nginx
npm run test:all
```

Integration tests require running containers.

## Monitoring

```bash
docker compose logs -f nginx backend1
docker stats
```

NGINX and Node.js logs share a request correlation ID.

## Timeout experiment

```bash
curl -i "http://localhost:8080/api/slow?ms=5000"
```

Expected: HTTP 504.

## Stop

```bash
docker compose down
```

## Learning progress

- [x] Phase 1: Static web application
- [x] Phase 2: Node.js backend
- [x] Phase 3: Dockerize Node.js
- [x] Phase 4: Install and understand NGINX
- [x] Phase 5: Reverse proxy
- [ ] Phase 6: Load balancing
- [ ] Phase 7: HTTPS
- [ ] Phase 8: HTTPS redirection
- [ ] Phase 9: Observability