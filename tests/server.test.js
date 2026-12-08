import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";

import { createServer } from "../src/server.js";

let server;
let baseUrl;

// Runs once before the tests.
before(async () => {

    server = createServer({
        serverId: "test-backend"
    });

    // Port 0 asks the operating system
    // to allocate an available port automatically.
    server.listen(0, "127.0.0.1");

    await once(server, "listening");

    const port = server.address().port;

    baseUrl = `http://127.0.0.1:${port}`;
});

// Runs once after the tests.
after(async () => {

    // Release the listening socket.
    await new Promise((resolve, reject) => {
        server.close(error => {
            if (error) {
                reject(error);
            } else {
                resolve();
            }
        });
    });
});

test("GET /health returns UP", async () => {

    const response = await fetch(`${baseUrl}/health`);
    const data = await response.json();

    assert.equal(response.status, 200);
    assert.equal(data.status, "UP");
    assert.equal(data.server, "test-backend");
});

test("GET /api/info returns backend identity", async () => {

    const response = await fetch(`${baseUrl}/api/info`);
    const data = await response.json();

    assert.equal(response.status, 200);
    assert.equal(data.server, "test-backend");
    assert.equal(data.pid, process.pid);

    assert.equal(
        response.headers.get("x-backend-id"),
        "test-backend"
    );

    assert.ok(data.requestNumber > 0);
});

test("GET / returns the HTML application", async () => {

    const response = await fetch(`${baseUrl}/`);
    const html = await response.text();

    assert.equal(response.status, 200);

    assert.match(
        response.headers.get("content-type"),
        /text\/html/
    );

    assert.match(html, /Flight Operations/);
});

test("Unknown endpoint returns 404", async () => {

    const response = await fetch(`${baseUrl}/unknown`);
    const data = await response.json();

    assert.equal(response.status, 404);
    assert.equal(data.error, "Not Found");
});

test("Unsupported method returns 405", async () => {

    const response = await fetch(`${baseUrl}/api/info`, {
        method: "POST"
    });

    const data = await response.json();

    assert.equal(response.status, 405);
    assert.equal(data.error, "Method Not Allowed");
    assert.equal(response.headers.get("allow"), "GET");
});

test("Request counter increases", async () => {

    const first = await fetch(`${baseUrl}/api/info`);
    const firstData = await first.json();

    const second = await fetch(`${baseUrl}/api/info`);
    const secondData = await second.json();

    assert.ok(
        secondData.requestNumber > firstData.requestNumber
    );
});

test("Server handles 20 concurrent requests", async () => {

    // Create 20 asynchronous HTTP operations.
    const requests = Array.from(
        { length: 20 },
        async () => {

            const response = await fetch(
                `${baseUrl}/api/info`
            );

            assert.equal(response.status, 200);

            return response.json();
        }
    );

    // Wait until all requests have completed.
    const results = await Promise.all(requests);

    assert.equal(results.length, 20);

    // Every request should have a unique request number.
    const uniqueNumbers = new Set(
        results.map(result => result.requestNumber)
    );

    assert.equal(uniqueNumbers.size, 20);

    assert.ok(
        results.every(
            result => result.server === "test-backend"
        )
    );
});