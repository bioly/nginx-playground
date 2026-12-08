import { test } from "node:test";
import assert from "node:assert/strict";

const baseUrl = "http://127.0.0.1:8080";

// Common HTTP helper with a request timeout.
function request(path, options = {}) {

    return fetch(`${baseUrl}${path}`, {
        ...options,
        signal: AbortSignal.timeout(5000)
    });
}


test("NGINX serves the gateway HTML page", async () => {

    const response = await request("/");
    const html = await response.text();

    assert.equal(response.status, 200);

    assert.match(
        response.headers.get("content-type"),
        /text\/html/
    );

    assert.match(html, /NGINX Gateway/);
});


test("NGINX exposes the custom response header", async () => {

    const response = await request("/");

    // Consume the response body.
    await response.text();

    assert.equal(
        response.headers.get("x-served-by"),
        "nginx"
    );
});


test("NGINX health endpoint returns UP", async () => {

    const response = await request("/nginx-health");
    const data = await response.json();

    assert.equal(response.status, 200);
    assert.equal(data.status, "UP");
    assert.equal(data.server, "nginx");
});


test("NGINX returns 404 for a missing file", async () => {

    const response = await request("/missing.html");

    await response.text();

    assert.equal(response.status, 404);

    // The always modifier adds the header
    // even to error responses.
    assert.equal(
        response.headers.get("x-served-by"),
        "nginx"
    );
});


test("NGINX supports HEAD requests", async () => {

    const response = await request("/", {
        method: "HEAD"
    });

    const body = await response.text();

    assert.equal(response.status, 200);

    // HEAD responses must not contain a body.
    assert.equal(body, "");
});


test("NGINX does not expose backend API yet", async () => {

    const response = await request("/api/info");

    await response.text();

    // Reverse proxying will be introduced in Phase 5.
    assert.equal(response.status, 404);
});


test("NGINX handles 20 concurrent requests", async () => {

    const requests = Array.from(
        { length: 20 },
        async () => {

            const response = await request(
                "/nginx-health"
            );

            assert.equal(response.status, 200);

            return response.json();
        }
    );

    const results = await Promise.all(requests);

    assert.equal(results.length, 20);

    assert.ok(
        results.every(
            result => result.status === "UP"
                && result.server === "nginx"
        )
    );
});