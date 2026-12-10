
import { test } from "node:test";

import assert from "node:assert/strict";

import { setTimeout as delay }
    from "node:timers/promises";


const grafanaUrl = "http://localhost:3100";

const datasourceUid = "prometheus";

const dashboardUid = "nginx-overview";


// ==========================================
// Reusable Grafana REST API client
// ==========================================

async function getJson(path) {

    const response = await fetch(
        `${grafanaUrl}${path}`,
        {
            signal: AbortSignal.timeout(5000)
        }
    );

    assert.equal(
        response.status,
        200,
        `Grafana API failed: ${path}`
    );

    return response.json();
}


// ==========================================
// Wait for an asynchronous condition.
//
// Grafana may be running before its
// provisioning process has completed.
// ==========================================

async function waitFor(
    operation,
    timeoutMs = 30000
) {

    const deadline = Date.now() + timeoutMs;

    let lastError;

    while (Date.now() < deadline) {

        try {

            return await operation();

        } catch (error) {

            lastError = error;

            await delay(1000);
        }
    }

    throw new Error(
        "Grafana condition did not become ready",
        { cause: lastError }
    );
}


// ==========================================
// Retrieve the provisioned dashboard.
// ==========================================

async function getDashboard() {

    const result = await getJson(
        `/api/dashboards/uid/${dashboardUid}`
    );

    return result.dashboard;
}


// ==========================================
// TEST 1: Grafana is operational.
// ==========================================

test("Grafana is ready", async () => {

    await waitFor(async () => {

        const health = await getJson(
            "/api/health"
        );

        assert.equal(
            health.database,
            "ok"
        );
    });
});


// ==========================================
// TEST 2: Prometheus was provisioned.
// ==========================================

test("Prometheus datasource is provisioned", async () => {

    await waitFor(async () => {

        const datasource = await getJson(
            `/api/datasources/uid/${datasourceUid}`
        );

        assert.equal(
            datasource.uid,
            datasourceUid
        );

        assert.equal(
            datasource.type,
            "prometheus"
        );

        assert.equal(
            datasource.url,
            "http://prometheus:9090"
        );

        assert.equal(
            datasource.isDefault,
            true
        );
    });
});


// ==========================================
// TEST 3: Grafana can reach Prometheus.
// ==========================================

test("Grafana can communicate with Prometheus", async () => {

    await waitFor(async () => {

        const health = await getJson(
            `/api/datasources/uid/${datasourceUid}/health`
        );

        assert.equal(
            health.status,
            "OK"
        );
    });
});


// ==========================================
// TEST 4: Dashboard is automatically created.
// ==========================================

test("NGINX dashboard is provisioned", async () => {

    await waitFor(async () => {

        const dashboard = await getDashboard();

        assert.equal(
            dashboard.uid,
            dashboardUid
        );

        assert.equal(
            dashboard.title,
            "Flight Operations - NGINX Overview"
        );
    });
});


// ==========================================
// TEST 5: All expected panels exist.
// ==========================================

test("Dashboard contains all expected panels", async () => {

    const dashboard = await getDashboard();

    const expectedTitles = [
        "NGINX Availability",
        "Exporter Availability",
        "Requests per Second",
        "Active Connections",
        "HTTP Throughput",
        "Connection States",
        "Unhandled Connection Rate"
    ];

    const actualTitles = dashboard.panels.map(
        panel => panel.title
    );

    assert.deepEqual(
        [...actualTitles].sort(),
        [...expectedTitles].sort()
    );

    // Every panel must use our provisioned
    // Prometheus datasource.

    for (const panel of dashboard.panels) {

        assert.equal(
            panel.datasource.uid,
            datasourceUid
        );

        assert.ok(
            panel.targets.length > 0
        );
    }
});


// ==========================================
// TEST 6: End-to-end metric retrieval.
//
// Node.js test
//     -> Grafana
//     -> Prometheus
//     -> Stored NGINX metrics
// ==========================================

test("Grafana retrieves NGINX metrics", async () => {

    await waitFor(async () => {

        const query = encodeURIComponent(
            'nginx_up{job="nginx"}'
        );

        const result = await getJson(
            `/api/datasources/proxy/uid/${datasourceUid}` +
            `/api/v1/query?query=${query}`
        );

        assert.equal(
            result.status,
            "success"
        );

        assert.equal(
            result.data.resultType,
            "vector"
        );

        assert.equal(
            result.data.result.length,
            1
        );

        const value = Number(
            result.data.result[0].value[1]
        );

        assert.equal(value, 1);
    });
});
