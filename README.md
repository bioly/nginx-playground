# NGINX Playground

Hands-on NGINX learning project using native Node.js,
Docker Compose and OpenSSL.

## Requirements

- Node.js 22+
- Docker Desktop
- Docker Compose v2
- OpenSSL or compatible LibreSSL
- NGINX 1.28 release family

## Architecture

Browser -> HTTPS -> NGINX -> HTTP -> Node.js backends

NGINX performs TLS termination, reverse proxying,
load balancing and passive failure detection.

## Generate local TLS certificates

```bash
./scripts/generate-certs.sh
```

Generated private keys and certificates must not
be committed to Git.

## Start

```bash
docker compose up -d --build --wait
```

## Addresses

| Service | Address |
|---------|---------|
| HTTP gateway | http://localhost:8080 |
| HTTPS gateway | https://localhost:8443 |
| Backend 1 | backend1:3000 |
| Backend 2 | backend2:3000 |
| Backend 3 | backend3:3000 |

## Endpoints

| Endpoint | Responsibility |
|----------|----------------|
| / | Flight Operations Dashboard |
| /api/info | Backend diagnostics |
| /health | Backend liveness |
| /nginx-health | NGINX liveness |
| /gateway/ | Static gateway page |
| /api/slow?ms=5000 | Timeout experiment |

## HTTPS verification

```bash
curl --cacert nginx/certs/localhost.crt \
  https://localhost:8443/api/info
```

The browser may display a warning because the
certificate is self-signed.

## TLS configuration

- TLS 1.2 and TLS 1.3
- Self-signed local certificate
- TLS termination at NGINX
- HTTP communication to private backends
- Persistent upstream connections
- TLS diagnostics in structured logs

## Validate and reload

```bash
docker compose exec nginx nginx -t && \
docker compose exec nginx nginx -s reload
```

## Automated tests

```bash
npm test
npm run test:docker
npm run test:nginx
npm run test:lb
npm run test:tls
npm run test:all
```

Integration tests require generated certificates
and all containers running with round robin enabled.

## Performance testing

```bash
./scripts/load-test.sh 3000 30 fast
./scripts/tls-benchmark.sh 100
```

## Monitoring

```bash
docker compose logs -f nginx
docker stats
```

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
- [x] Phase 6: Load balancing
- [x] Phase 7: HTTPS and TLS termination
- [ ] Phase 8: HTTPS redirection
- [ ] Phase 9: Observability