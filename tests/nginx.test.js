import { test } from "node:test";
import assert from "node:assert/strict";


const baseUrl = "https://localhost:8443";

const expectedBackends = [
    "backend-1",
    "backend-2",
    "backend-3"
];


function request(path, options = {}) {

    return fetch(`${baseUrl}${path}`, {
        ...options,
        signal: AbortSignal.timeout(10000)
    });
}


test("NGINX proxies the frontend", async () => {

    const response = await request("/");
    const html = await response.text();

    assert.equal(response.status, 200);
    assert.match(html, /Flight Operations/);

    // Any registered backend is a valid destination.
    const backendId = response.headers.get("x-backend-id");

    assert.ok(
        expectedBackends.includes(backendId),
        `Unexpected backend: ${backendId}`
    );
});


test("NGINX proxies the REST API", async () => {

    const response = await request("/api/info");
    const data = await response.json();

    assert.equal(response.status, 200);
    // Any registered backend is a valid destination.
    const backendId = response.headers.get("x-backend-id");

    assert.ok(
        expectedBackends.includes(backendId),
        `Unexpected backend: ${backendId}`
    );
});


test("NGINX adds a gateway header", async () => {

    const response = await request("/api/info");

    await response.text();

    assert.equal(
        response.headers.get("x-served-by"),
        "nginx"
    );
});


test("NGINX preserves the original Host", async () => {

    const response = await fetch(`${baseUrl}/api/info`);

    assert.equal(response.status, 200);

    const data = await response.json();

    // Derive the expected Host from the configured URL.
    // Avoid hardcoding hostname and port.

    assert.equal(
        data.headers.host,
        new URL(baseUrl).host
    );
});


test("NGINX forwards the original protocol", async () => {

    const response = await request("/api/info");
    const data = await response.json();

    assert.equal(data.protocol, "http");
    assert.equal(data.forwardedProto, "https");
});


test("NGINX overwrites untrusted forwarded headers", async () => {

    const fakeIp = "203.0.113.99";

    // Deliberately send false connection metadata.

    const response = await fetch(
        `${baseUrl}/api/info`,
        {
            headers: {
                "X-Forwarded-For": fakeIp,
                "X-Real-IP": fakeIp,
                "X-Forwarded-Proto": "http"
            }
        }
    );

    assert.equal(response.status, 200);

    const data = await response.json();

    // NGINX must discard the forged IP addresses.

    assert.notEqual(
        data.headers.forwardedFor,
        fakeIp
    );

    assert.notEqual(
        data.headers.realIp,
        fakeIp
    );

    // Both headers should contain the client
    // address observed by NGINX.

    assert.ok(data.headers.realIp);

    assert.equal(
        data.headers.forwardedFor,
        data.headers.realIp
    );

    // The original client connection uses HTTPS.
    // NGINX must overwrite the forged HTTP value.

    assert.equal(
        data.headers.forwardedProto,
        "https"
    );

    // The internal backend connection still uses HTTP
    // because NGINX terminates TLS.

    assert.equal(data.protocol, "http");
});


test("Request ID is propagated to Node.js", async () => {

    const response = await request("/api/info");
    const data = await response.json();

    const requestId =
        response.headers.get("x-request-id");

    assert.match(requestId, /^[a-f0-9]{32}$/);
    assert.equal(data.requestId, requestId);
});


test("NGINX health is handled locally", async () => {

    const response = await request("/nginx-health");
    const data = await response.json();

    assert.equal(response.status, 200);
    assert.equal(data.server, "nginx");

    assert.equal(
        response.headers.get("x-backend-id"),
        null
    );
});


test("Backend health is proxied", async () => {

    const response = await request("/health");
    const data = await response.json();

    assert.equal(response.status, 200);
    assert.equal(data.status, "UP");
    // Any registered backend is a valid destination.
    const backendId = response.headers.get("x-backend-id");

    assert.ok(
        expectedBackends.includes(backendId),
        `Unexpected backend: ${backendId}`
    );
});


test("Original NGINX gateway page is available", async () => {

    const response = await request("/gateway/");
    const html = await response.text();

    assert.equal(response.status, 200);
    assert.match(html, /NGINX Gateway/);

    assert.equal(
        response.headers.get("x-backend-id"),
        null
    );
});


test("Backend 404 is forwarded", async () => {

    const response = await request("/missing");
    const data = await response.json();

    assert.equal(response.status, 404);
    assert.equal(data.error, "Not Found");
});


test("Fast upstream request succeeds", async () => {

    const response = await request("/api/slow?ms=200");
    const data = await response.json();

    assert.equal(response.status, 200);
    assert.equal(data.delayMs, 200);
});


test("Slow upstream request produces 504", async () => {

    const response = await request("/api/slow?ms=5000");

    await response.text();

    assert.equal(response.status, 504);

    assert.equal(
        response.headers.get("x-served-by"),
        "nginx"
    );
});