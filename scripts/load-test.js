
import { readFileSync } from "node:fs";

import { runLoadTest } from "./lib/load-runner.js";


/**
 * Command-line arguments:
 *
 * 1. Number of requests
 * 2. Concurrency
 * 3. Connection mode: reuse or fresh
 * 4. Endpoint path
 */

const [
    requestArg = "1000",
    concurrencyArg = "10",
    mode = "reuse",
    path = "/api/info"
] = process.argv.slice(2);


async function main() {

    if (!["reuse", "fresh"].includes(mode)) {
        throw new Error("Mode must be reuse or fresh");
    }

    if (!path.startsWith("/") || path.startsWith("//")) {
        throw new Error("Invalid endpoint path");
    }

    const ca = readFileSync(
        new URL(
            "../nginx/certs/localhost.crt",
            import.meta.url
        )
    );

    const options = {

        url: `https://localhost:8443${path}`,

        ca,

        requests: Number(requestArg),

        concurrency: Number(concurrencyArg),

        keepAlive: mode === "reuse"
    };

    console.log("\n=== HTTPS LOAD TEST ===\n");

    console.table({
        URL: options.url,
        Requests: options.requests,
        Concurrency: options.concurrency,
        "Connection reuse": options.keepAlive
    });

    const result = await runLoadTest(options);

    console.log("\n=== PERFORMANCE ===\n");

    console.table({
        "Total requests": result.requests,
        Successful: result.successful,
        Failed: result.failed,

        "Duration (s)":
            result.durationSeconds.toFixed(2),

        "Throughput (RPS)":
            result.throughput.toFixed(2),

        "Successful RPS":
            result.successfulRps.toFixed(2),

        "Error rate (%)":
            result.errorRate.toFixed(2),

        "Requests on reused sockets":
            result.reusedConnections
    });

    console.log("\n=== SUCCESSFUL LATENCY (ms) ===\n");

    const formattedLatency = Object.fromEntries(

        Object.entries(result.latency).map(
            ([key, value]) => [
                key,
                value === null
                    ? "N/A"
                    : key === "count"
                        ? value
                        : value.toFixed(2)
            ]
        )
    );

    console.table(formattedLatency);

    console.log("\n=== BACKEND DISTRIBUTION ===\n");

    console.table(result.backends);

    console.log("\n=== HTTP STATUS CODES ===\n");

    console.table(result.statusCodes);

    if (result.failed > 0) {

        console.log("\n=== ERRORS ===\n");

        console.table(result.errors);

        console.log("\n=== FAILED LATENCY (ms) ===\n");

        console.table(result.failedLatency);

        process.exitCode = 1;
    }
}


main().catch((error) => {

    console.error(error.message);

    process.exitCode = 1;
});
