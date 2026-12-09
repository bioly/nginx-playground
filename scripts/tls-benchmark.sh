#!/usr/bin/env bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

REQUESTS="${1:-100}"

node --input-type=module - \
    "$REQUESTS" \
    "$ROOT_DIR/nginx/certs/localhost.crt" <<'JS'

import http from "node:http";
import https from "node:https";

import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";

const total = Number(process.argv[2]);

const ca = readFileSync(process.argv[3]);

if (!Number.isInteger(total) || total < 1) {
    throw new Error("Invalid request count");
}


// Perform one HTTP or HTTPS request.

function request(url, agent) {

    return new Promise((resolve, reject) => {

        const startedAt = performance.now();

        const client = url.startsWith("https:")
            ? https
            : http;

        const req = client.get(
            url,
            { agent },
            response => {

                // Consume the entire response.
                response.resume();

                response.on("error", reject);

                response.on("end", () => {

                    if (response.statusCode !== 200) {

                        reject(
                            new Error(
                                `HTTP ${response.statusCode}`
                            )
                        );

                        return;
                    }

                    resolve(
                        performance.now() - startedAt
                    );
                });
            }
        );

        req.setTimeout(10000, () => {
            req.destroy(new Error("Request timeout"));
        });

        req.on("error", reject);
    });
}


// Benchmark a sequential workload.

async function benchmark(name, url, agent) {

    const latencies = [];

    try {

        // Warm-up.
        for (let i = 0; i < 5; i++) {
            await request(url, agent);
        }

        const startedAt = performance.now();

        for (let i = 0; i < total; i++) {

            latencies.push(
                await request(url, agent)
            );
        }

        const elapsed =
            (performance.now() - startedAt) / 1000;

        latencies.sort((a, b) => a - b);

        const average =
            latencies.reduce((a, b) => a + b, 0)
            / latencies.length;

        const p95 =
            latencies[Math.ceil(total * 0.95) - 1];

        return {
            scenario: name,
            requests: total,
            averageMs: average.toFixed(3),
            p95Ms: p95.toFixed(3),
            requestsPerSecond:
                (total / elapsed).toFixed(2)
        };

    } finally {

        // Close pooled connections.
        agent.destroy();
    }
}


const httpUrl =
    "http://127.0.0.1:8080/api/info";

const httpsUrl =
    "https://127.0.0.1:8443/api/info";


const results = [];


// Fresh HTTP connection for every request.

results.push(
    await benchmark(
        "HTTP - new connection",
        httpUrl,
        new http.Agent({
            keepAlive: false
        })
    )
);


// Fresh HTTPS connection and full TLS handshake.
// Disable client-side TLS session caching.

results.push(
    await benchmark(
        "HTTPS - full handshake",
        httpsUrl,
        new https.Agent({
            ca,
            keepAlive: false,
            maxCachedSessions: 0
        })
    )
);


// Reuse the same HTTP connection.

results.push(
    await benchmark(
        "HTTP - keepalive",
        httpUrl,
        new http.Agent({
            keepAlive: true,
            maxSockets: 1
        })
    )
);


// Reuse the same TLS connection.

results.push(
    await benchmark(
        "HTTPS - keepalive",
        httpsUrl,
        new https.Agent({
            ca,
            keepAlive: true,
            maxSockets: 1
        })
    )
);


console.table(results);

JS