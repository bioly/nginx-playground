import { test } from "node:test";

import assert from "node:assert/strict";

import https from "node:https";

import { readFileSync } from "node:fs";

import { X509Certificate } from "node:crypto";


const ca = readFileSync(
    new URL(
        "../nginx/certs/localhost.crt",
        import.meta.url
    )
);

const baseUrl = "https://localhost:8443";

const expectedBackends = [
    "backend-1",
    "backend-2",
    "backend-3"
];


// Native HTTPS helper.
// Certificate verification remains enabled.

function request(path, options = {}) {

    return new Promise((resolve, reject) => {

        const req = https.get(
            `${baseUrl}${path}`,
            {
                ca,
                rejectUnauthorized: true,
                agent: false,
                ...options
            },
            response => {

                // Capture negotiated TLS information.

                const socket = response.socket;

                const protocol = socket.getProtocol();

                const cipher = socket.getCipher();

                const authorized = socket.authorized;

                let body = "";

                response.setEncoding("utf8");

                response.on("data", chunk => {
                    body += chunk;
                });

                response.on("error", reject);

                response.on("end", () => {

                    resolve({
                        status: response.statusCode,
                        headers: response.headers,
                        body,
                        protocol,
                        cipher,
                        authorized
                    });
                });
            }
        );

        req.setTimeout(10000, () => {

            req.destroy(
                new Error("Request timeout")
            );
        });

        req.on("error", reject);
    });
}


// 1. Certificate validity.

test("Certificate is valid for localhost", () => {

    const certificate = new X509Certificate(ca);

    assert.equal(
        certificate.checkHost("localhost"),
        "localhost"
    );

    assert.equal(
        certificate.checkIP("127.0.0.1"),
        "127.0.0.1"
    );

    assert.ok(
        Date.parse(certificate.validFrom) <= Date.now()
    );

    assert.ok(
        Date.parse(certificate.validTo) > Date.now()
    );
});


// 2. HTTPS frontend.

test("Frontend is available through HTTPS", async () => {

    const response = await request("/");

    assert.equal(response.status, 200);

    assert.match(
        response.body,
        /Flight Operations/
    );

    assert.equal(response.authorized, true);
});


// 3. HTTPS REST API.

test("REST API is available through HTTPS", async () => {

    const response = await request("/api/info");

    const data = JSON.parse(response.body);

    assert.equal(response.status, 200);

    assert.ok(
        expectedBackends.includes(data.server)
    );
});


// 4. TLS termination.

test("NGINX terminates TLS before forwarding", async () => {

    const response = await request("/api/info");

    const data = JSON.parse(response.body);

    assert.equal(data.protocol, "http");

    assert.equal(data.forwardedProto, "https");
});


// 5. Forwarded protocol security.

test("NGINX overwrites untrusted protocol header", async () => {

    const response = await request("/api/info", {

        headers: {
            "X-Forwarded-Proto": "http"
        }
    });

    const data = JSON.parse(response.body);

    assert.equal(data.forwardedProto, "https");
});


// 6. TLS 1.2 compatibility.

test("NGINX supports TLS 1.2", async () => {

    const response = await request("/nginx-health", {

        minVersion: "TLSv1.2",
        maxVersion: "TLSv1.2"
    });

    assert.equal(response.status, 200);

    assert.equal(response.protocol, "TLSv1.2");
});


// 7. TLS 1.3 compatibility.

test("NGINX supports TLS 1.3", async () => {

    const response = await request("/nginx-health", {

        minVersion: "TLSv1.3",
        maxVersion: "TLSv1.3"
    });

    assert.equal(response.status, 200);

    assert.equal(response.protocol, "TLSv1.3");
});


// 8. Certificate verification is enforced.

test("Untrusted self-signed certificate is rejected", async () => {

    await assert.rejects(

        request("/nginx-health", {

            // Explicitly use an empty CA list.
            ca: []
        }),

        {
            code: "DEPTH_ZERO_SELF_SIGNED_CERT"
        }
    );
});


// 9. Hostname verification is enforced.

test("Incorrect certificate hostname is rejected", async () => {

    await assert.rejects(

        request("/nginx-health", {

            servername: "wrong.example.com"
        }),

        {
            code: "ERR_TLS_CERT_ALTNAME_INVALID"
        }
    );
});


// 10. HTTPS load balancing.

test("HTTPS traffic reaches all three backends", async () => {

    const identities = new Set();

    for (let i = 0; i < 30; i++) {

        const response = await request("/api/info");

        assert.equal(response.status, 200);

        const data = JSON.parse(response.body);

        identities.add(data.server);
    }

    assert.deepEqual(
        [...identities].sort(),
        expectedBackends
    );
});