
import { test } from "node:test";

import assert from "node:assert/strict";

import { execFile } from "node:child_process";

import { promisify } from "node:util";


// Convert the callback-based execFile API
// into a Promise-based API.

const execFileAsync = promisify(execFile);

const baseUrl = "https://localhost:8443";


// ==========================================
// Reusable monitoring helper
// ==========================================

async function getMetrics() {

    const { stdout } = await execFileAsync(
        "docker",
        [
            "compose",
            "exec",
            "-T",
            "nginx",
            "wget",
            "-qO-",
            "http://127.0.0.1:8081/stub_status"
        ],
        {
            timeout: 5000
        }
    );

    return stdout;
}


// ==========================================
// Parse the native NGINX response
// ==========================================

function parseMetrics(raw) {

    const active = raw.match(
        /Active connections:\s+(\d+)/
    );

    const counters = raw.match(
        /accepts handled requests\s+(\d+)\s+(\d+)\s+(\d+)/
    );

    const states = raw.match(
        /Reading:\s+(\d+)\s+Writing:\s+(\d+)\s+Waiting:\s+(\d+)/
    );

    assert.ok(active, "Missing active connections");

    assert.ok(counters, "Missing request counters");

    assert.ok(states, "Missing connection states");

    return {
        active: Number(active[1]),
        accepted: Number(counters[1]),
        handled: Number(counters[2]),
        requests: Number(counters[3]),
        reading: Number(states[1]),
        writing: Number(states[2]),
        waiting: Number(states[3])
    };
}


// ==========================================
// TEST 1: Native metrics are available
// ==========================================

test("NGINX exposes native metrics", async () => {

    const raw = await getMetrics();

    const metrics = parseMetrics(raw);

    for (const value of Object.values(metrics)) {

        assert.ok(Number.isInteger(value));

        assert.ok(value >= 0);
    }

    console.log("NGINX metrics:", metrics);
});


// ==========================================
// TEST 2: Internal network accessibility
// ==========================================

test("Metrics are accessible from Docker network", async () => {

    const { stdout } = await execFileAsync(
        "docker",
        [
            "compose",
            "exec",
            "-T",
            "backend1",
            "node",
            "-e",
            `
            fetch("http://nginx:8081/stub_status")
                .then(async response => {

                    if (!response.ok) {
                        throw new Error(
                            "HTTP " + response.status
                        );
                    }

                    console.log(await response.text());
                })
                .catch(error => {

                    console.error(error);

                    process.exit(1);
                });
            `
        ],
        {
            timeout: 5000
        }
    );

    const metrics = parseMetrics(stdout);

    assert.ok(metrics.requests >= 0);
});


// ==========================================
// TEST 3: Public gateway isolation
// ==========================================

test("Metrics are not exposed through HTTPS gateway", async () => {

    const response = await fetch(
        `${baseUrl}/stub_status`,
        {
            signal: AbortSignal.timeout(5000)
        }
    );

    assert.equal(response.status, 404);

    const body = await response.text();

    assert.doesNotMatch(
        body,
        /Active connections:/
    );
});


// ==========================================
// TEST 4: Requests increase the counter
// ==========================================

test("Request counter increases", async () => {

    const before = parseMetrics(
        await getMetrics()
    );

    const numberOfRequests = 10;

    for (let i = 0; i < numberOfRequests; i++) {

        const response = await fetch(
            `${baseUrl}/api/info`,
            {
                signal: AbortSignal.timeout(5000)
            }
        );

        assert.equal(response.status, 200);

        await response.text();
    }

    const after = parseMetrics(
        await getMetrics()
    );

    const increase =
        after.requests - before.requests;

    console.log({
        before: before.requests,
        after: after.requests,
        increase
    });

    // Other requests, such as health checks,
    // may also increase the global counter.

    assert.ok(
        increase >= numberOfRequests,
        `Expected at least ${numberOfRequests} requests`
    );
});
