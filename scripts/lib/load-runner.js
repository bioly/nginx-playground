
import https from "node:https";
import { performance } from "node:perf_hooks";

import { summarize } from "./statistics.js";


/**
 * Execute one HTTPS request and measure its complete
 * response time, including reading the response body.
 */
function requestOnce(url, agent, ca, timeoutMs) {

    return new Promise((resolve) => {

        const startedAt = performance.now();

        let settled = false;
        let timer;

        // Ensure that each request produces exactly one result.
        function finish(result) {

            if (settled) {
                return;
            }

            settled = true;

            clearTimeout(timer);

            resolve({
                ...result,
                latencyMs: performance.now() - startedAt
            });
        }

        const req = https.get(
            url,
            {
                agent,
                ca,

                // Never disable TLS certificate validation.
                rejectUnauthorized: true
            },
            (res) => {

                const status = res.statusCode;
                const backend = res.headers["x-backend-id"];

                // Consume the complete response without storing it.
                // This also permits connection reuse.
                res.resume();

                res.on("end", () => {

                    finish({
                        status,
                        backend,
                        reusedSocket: req.reusedSocket,
                        ok: status >= 200 && status < 300
                    });
                });

                res.on("error", (error) => {

                    finish({
                        ok: false,
                        error: error.message
                    });
                });

                res.on("close", () => {

                    if (!res.complete) {
                        finish({
                            ok: false,
                            error: "Incomplete response"
                        });
                    }
                });
            }
        );

        // Absolute request deadline, not just socket inactivity.
        timer = setTimeout(() => {

            req.destroy(new Error("Request timeout"));

        }, timeoutMs);

        req.on("error", (error) => {

            finish({
                ok: false,
                error: error.message
            });
        });
    });
}


/**
 * Fixed-concurrency, fixed-request-count load test.
 *
 * Each worker processes one request at a time.
 * All workers run concurrently.
 */
export async function runLoadTest({

    url,
    ca,
    requests = 1000,
    concurrency = 10,
    keepAlive = true,
    timeoutMs = 10000

}) {

    if (new URL(url).protocol !== "https:") {
        throw new Error("An HTTPS URL is required");
    }

    if (!Number.isSafeInteger(requests) || requests < 1) {
        throw new RangeError("Invalid request count");
    }

    if (
        !Number.isSafeInteger(concurrency) ||
        concurrency < 1 ||
        concurrency > requests
    ) {
        throw new RangeError("Invalid concurrency");
    }

    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
        throw new RangeError("Invalid timeout");
    }

    const agent = new https.Agent({

        keepAlive,

        // Limit simultaneous sockets.
        maxSockets: concurrency,

        maxFreeSockets: concurrency,

        // Disable TLS session resumption in both modes.
        // This makes connection reuse easier to study.
        maxCachedSessions: 0
    });

    let nextRequest = 0;
    let reusedConnections = 0;

    const successfulLatencies = [];
    const failedLatencies = [];

    const backends = {};
    const statusCodes = {};
    const errors = {};

    function increment(map, key) {
        map[key] = (map[key] ?? 0) + 1;
    }

    // One asynchronous worker.
    async function worker() {

        while (nextRequest < requests) {

            // No await between checking and incrementing.
            // Safe in this single Node.js event loop.
            nextRequest++;

            const result = await requestOnce(
                url,
                agent,
                ca,
                timeoutMs
            );

            if (result.reusedSocket) {
                reusedConnections++;
            }

            if (result.status !== undefined) {
                increment(statusCodes, result.status);
            }

            if (result.ok) {

                successfulLatencies.push(result.latencyMs);

                if (result.backend) {
                    increment(backends, result.backend);
                }

            } else {

                failedLatencies.push(result.latencyMs);

                increment(
                    errors,
                    result.error ?? `HTTP ${result.status}`
                );
            }
        }
    }

    const startedAt = performance.now();

    try {

        // Start all asynchronous workers.
        await Promise.all(
            Array.from(
                { length: concurrency },
                () => worker()
            )
        );

    } finally {

        // Always release pooled connections.
        agent.destroy();
    }

    const durationSeconds =
        (performance.now() - startedAt) / 1000;

    const successful = successfulLatencies.length;
    const failed = failedLatencies.length;

    return {
        requests,
        concurrency,
        keepAlive,
        successful,
        failed,
        durationSeconds,

        throughput: (successful + failed) / durationSeconds,

        successfulRps: successful / durationSeconds,

        errorRate: failed / requests * 100,

        reusedConnections,

        latency: summarize(successfulLatencies),

        failedLatency: summarize(failedLatencies),

        backends,
        statusCodes,
        errors
    };
}
