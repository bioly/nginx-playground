
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
    percentile,
    summarize
} from "../scripts/lib/statistics.js";

import {
    runLoadTest
} from "../scripts/lib/load-runner.js";


const ca = readFileSync(
    new URL(
        "../nginx/certs/localhost.crt",
        import.meta.url
    )
);

const baseUrl = "https://localhost:8443";


// ==========================================
// UNIT TESTS — Statistics
// ==========================================

test("Calculates average latency", () => {

    const result = summarize([10, 20, 30]);

    assert.equal(result.avg, 20);
});


test("Calculates percentiles using nearest rank", () => {

    const values = Array.from(
        { length: 100 },
        (_, index) => index + 1
    );

    assert.equal(percentile(values, 50), 50);
    assert.equal(percentile(values, 95), 95);
    assert.equal(percentile(values, 99), 99);
    assert.equal(percentile(values, 100), 100);
});


test("Calculates minimum and maximum", () => {

    const result = summarize([30, 10, 20]);

    assert.equal(result.min, 10);
    assert.equal(result.max, 30);
});


test("Does not modify the input array", () => {

    const values = [30, 10, 20];

    summarize(values);

    assert.deepEqual(values, [30, 10, 20]);
});


test("Handles empty measurements", () => {

    const result = summarize([]);

    assert.equal(result.count, 0);
    assert.equal(result.avg, null);
    assert.equal(result.p99, null);
});


test("Rejects invalid percentiles", () => {

    assert.throws(
        () => percentile([10, 20], 0),
        RangeError
    );

    assert.throws(
        () => percentile([10, 20], 101),
        RangeError
    );
});


// ==========================================
// INTEGRATION TESTS — HTTPS load runner
// ==========================================

test("Completes concurrent HTTPS requests", async () => {

    const result = await runLoadTest({
        url: `${baseUrl}/api/info`,
        ca,
        requests: 30,
        concurrency: 5
    });

    assert.equal(result.successful, 30);
    assert.equal(result.failed, 0);
    assert.equal(result.statusCodes[200], 30);

    assert.ok(result.throughput > 0);
});


test("Reuses HTTPS connections", async () => {

    const result = await runLoadTest({
        url: `${baseUrl}/api/info`,
        ca,
        requests: 20,
        concurrency: 1,
        keepAlive: true
    });

    assert.equal(result.successful, 20);

    assert.ok(
        result.reusedConnections > 0,
        "Expected at least one reused socket"
    );
});


test("Disables connection reuse", async () => {

    const result = await runLoadTest({
        url: `${baseUrl}/api/info`,
        ca,
        requests: 10,
        concurrency: 1,
        keepAlive: false
    });

    assert.equal(result.successful, 10);
    assert.equal(result.reusedConnections, 0);
});


test("Measures latency percentiles consistently", async () => {

    const result = await runLoadTest({
        url: `${baseUrl}/api/info`,
        ca,
        requests: 30,
        concurrency: 5
    });

    const latency = result.latency;

    assert.equal(latency.count, 30);

    assert.ok(latency.min >= 0);
    assert.ok(latency.min <= latency.p50);
    assert.ok(latency.p50 <= latency.p95);
    assert.ok(latency.p95 <= latency.p99);
    assert.ok(latency.p99 <= latency.max);
});


test("Records HTTP errors separately", async () => {

    const result = await runLoadTest({
        url: `${baseUrl}/missing`,
        ca,
        requests: 5,
        concurrency: 1
    });

    assert.equal(result.successful, 0);
    assert.equal(result.failed, 5);
    assert.equal(result.errorRate, 100);

    assert.equal(result.statusCodes[404], 5);

    assert.equal(result.latency.count, 0);
    assert.equal(result.failedLatency.count, 5);
});


test("Rejects invalid concurrency", async () => {

    await assert.rejects(

        runLoadTest({
            url: `${baseUrl}/api/info`,
            ca,
            requests: 10,
            concurrency: 0
        }),

        RangeError
    );
});
