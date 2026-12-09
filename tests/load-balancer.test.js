import { test } from "node:test";
import assert from "node:assert/strict";

const baseUrl = "https://localhost:8443";

const expectedBackends = [
    "backend-1",
    "backend-2",
    "backend-3"
];


// Reusable helper for accessing our gateway.
// Every request must succeed and reach a valid backend.

async function requestBackend() {

    const response = await fetch(
        `${baseUrl}/api/info`,
        {
            signal: AbortSignal.timeout(10000)
        }
    );

    assert.equal(response.status, 200);

    const data = await response.json();

    assert.ok(
        expectedBackends.includes(data.server),
        `Unexpected backend: ${data.server}`
    );

    return {
        server: data.server,
        header: response.headers.get("x-backend-id"),
        requestId: data.requestId
    };
}


// TEST 1: Gateway routes to a registered backend.

test("Load balancer selects a valid backend", async () => {

    const result = await requestBackend();

    assert.ok(expectedBackends.includes(result.server));
});


// TEST 2: Response header matches backend identity.

test("Backend header matches response body", async () => {

    const result = await requestBackend();

    assert.equal(result.header, result.server);
});


// TEST 3: Sequential requests reach all three backends.

test("Sequential requests reach all backends", async () => {

    const visited = new Set();

    for (let i = 0; i < 30; i++) {

        const result = await requestBackend();

        visited.add(result.server);
    }

    assert.deepEqual(
        [...visited].sort(),
        [...expectedBackends].sort()
    );
});


// TEST 4: Concurrent requests reach all backends.

test("Concurrent requests reach all backends", async () => {

    const results = await Promise.all(
        Array.from(
            { length: 30 },
            () => requestBackend()
        )
    );

    const visited = new Set(
        results.map(result => result.server)
    );

    assert.equal(visited.size, 3);
});


// TEST 5: Traffic is reasonably distributed.
// We intentionally avoid requiring an exact
// distribution because other traffic may interfere.

test("Traffic is reasonably balanced", async () => {

    const distribution = {
        "backend-1": 0,
        "backend-2": 0,
        "backend-3": 0
    };

    for (let i = 0; i < 60; i++) {

        const result = await requestBackend();

        distribution[result.server]++;
    }

    console.log("Traffic distribution:", distribution);

    for (const backend of expectedBackends) {

        assert.ok(
            distribution[backend] >= 10,
            `${backend} received too few requests`
        );

        assert.ok(
            distribution[backend] <= 40,
            `${backend} received too many requests`
        );
    }
});


// TEST 6: Every concurrent request receives
// a unique correlation ID from NGINX.

test("Concurrent requests have unique correlation IDs", async () => {

    const results = await Promise.all(
        Array.from(
            { length: 30 },
            () => requestBackend()
        )
    );

    const requestIds = results.map(
        result => result.requestId
    );

    for (const id of requestIds) {

        assert.match(id, /^[a-f0-9]{32}$/);
    }

    assert.equal(
        new Set(requestIds).size,
        requestIds.length
    );
});