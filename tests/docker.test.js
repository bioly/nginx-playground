import { test } from "node:test";
import assert from "node:assert/strict";

// Three published backend endpoints.
const backends = [
    {
        id: "backend-1",
        url: "http://127.0.0.1:3000"
    },
    {
        id: "backend-2",
        url: "http://127.0.0.1:3001"
    },
    {
        id: "backend-3",
        url: "http://127.0.0.1:3002"
    }
];

// Helper function with a timeout.
// Prevents tests from waiting indefinitely.
async function get(path) {
    return fetch(path, {
        signal: AbortSignal.timeout(5000)
    });
}

// Verify each running container independently.
for (const backend of backends) {

    test(`${backend.id} is healthy`, async () => {

        const response = await get(
            `${backend.url}/health`
        );

        const data = await response.json();

        assert.equal(response.status, 200);
        assert.equal(data.status, "UP");
        assert.equal(data.server, backend.id);
    });

    test(`${backend.id} has correct identity`, async () => {

        const response = await get(
            `${backend.url}/api/info`
        );

        const data = await response.json();

        assert.equal(response.status, 200);
        assert.equal(data.server, backend.id);

        assert.equal(
            response.headers.get("x-backend-id"),
            backend.id
        );
    });

    test(`${backend.id} serves HTML`, async () => {

        const response = await get(
            `${backend.url}/`
        );

        const html = await response.text();

        assert.equal(response.status, 200);
        assert.match(html, /Flight Operations/);
    });
}

test("All three backends respond concurrently", async () => {

    const responses = await Promise.all(
        backends.map(async backend => {

            const response = await get(
                `${backend.url}/api/info`
            );

            assert.equal(response.status, 200);

            return response.json();
        })
    );

    const identities = new Set(
        responses.map(data => data.server)
    );

    assert.equal(identities.size, 3);

    // Default Docker hostnames should be unique.
    const hostnames = new Set(
        responses.map(data => data.hostname)
    );

    assert.equal(hostnames.size, 3);
});