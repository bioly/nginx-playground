
import { test } from "node:test";

import assert from "node:assert/strict";

import { setTimeout as delay }
    from "node:timers/promises";


const prometheusUrl = "http://localhost:9090";

const gatewayUrl = "https://localhost:8443";


// ==========================================
// Execute a PromQL query using the REST API.
// ==========================================

async function query(expression) {

    const url = new URL(
        "/api/v1/query",
        prometheusUrl
    );

    // URLSearchParams handles URL encoding.

    url.searchParams.set("query", expression);

    const response = await fetch(url, {
        signal: AbortSignal.timeout(5000)
    });

    assert.equal(response.status, 200);

    const data = await response.json();

    assert.equal(data.status, "success");

    assert.equal(data.data.resultType, "vector");

    return data.data.result;
}


// ==========================================
// Extract a single numeric metric.
// ==========================================

async function metric(expression) {

    const results = await query(expression);

    assert.equal(
        results.length,
        1,
        `Expected one result for ${expression}`
    );

    const value = Number(results[0].value[1]);

    assert.ok(
        Number.isFinite(value),
        `Invalid metric value for ${expression}`
    );

    return value;
}


// ==========================================
// Wait for an asynchronously collected metric.
// ==========================================

async function waitForMetric(
    expression,
    predicate,
    timeoutMs = 30000
) {

    const deadline = Date.now() + timeoutMs;

    let lastError;

    while (Date.now() < deadline) {

        try {

            const value = await metric(expression);

            if (predicate(value)) {
                return value;
            }

            lastError = new Error(
                `Unexpected metric value: ${value}`
            );

        } catch (error) {

            lastError = error;
        }

        // Do not continuously hammer Prometheus.

        await delay(1000);
    }

    throw new Error(
        `Metric did not become ready: ${expression}`,
        { cause: lastError }
    );
}


// ==========================================
// TEST 1: Prometheus is operational.
// ==========================================

test("Prometheus is ready", async () => {

    const response = await fetch(
        `${prometheusUrl}/-/ready`,
        {
            signal: AbortSignal.timeout(5000)
        }
    );

    assert.equal(response.status, 200);

    await response.text();
});


// ==========================================
// TEST 2: Prometheus monitors itself.
// ==========================================

test("Prometheus self-monitoring works", async () => {

    const value = await waitForMetric(
        'up{job="prometheus"}',
        value => value === 1
    );

    assert.equal(value, 1);
});


// ==========================================
// TEST 3: Prometheus can reach the Exporter.
// ==========================================

test("NGINX Exporter is reachable", async () => {

    const value = await waitForMetric(
        'up{job="nginx"}',
        value => value === 1
    );

    assert.equal(value, 1);
});


// ==========================================
// TEST 4: Exporter can reach NGINX.
// ==========================================

test("Exporter communicates with NGINX", async () => {

    const value = await waitForMetric(
        'nginx_up{job="nginx"}',
        value => value === 1
    );

    assert.equal(value, 1);
});


// ==========================================
// TEST 5: Native connection metrics exist.
// ==========================================

test("NGINX connection metrics are available", async () => {

    const expressions = [
        "nginx_connections_active",
        "nginx_connections_accepted",
        "nginx_connections_handled",
        "nginx_connections_reading",
        "nginx_connections_writing",
        "nginx_connections_waiting"
    ];

    for (const expression of expressions) {

        const value = await metric(expression);

        assert.ok(Number.isInteger(value));

        assert.ok(value >= 0);
    }
});


// ==========================================
// TEST 6: HTTPS traffic becomes observable.
// ==========================================

test("Prometheus observes HTTPS traffic", async () => {

    const expression =
        'nginx_http_requests_total{job="nginx"}';

    const before = await metric(expression);

    const numberOfRequests = 10;

    // Generate real application traffic.

    for (let i = 0; i < numberOfRequests; i++) {

        const response = await fetch(
            `${gatewayUrl}/api/info`,
            {
                signal: AbortSignal.timeout(5000)
            }
        );

        assert.equal(response.status, 200);

        await response.text();
    }

    // Wait until Prometheus observes the increase.

    const after = await waitForMetric(
        expression,
        value => value >= before + numberOfRequests
    );

    console.log({
        before,
        after,
        increase: after - before
    });

    assert.ok(
        after - before >= numberOfRequests
    );
});
