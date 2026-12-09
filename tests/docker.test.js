import { test } from "node:test";
import assert from "node:assert/strict";

import { execFile } from "node:child_process";
import { promisify } from "node:util";


const execFileAsync = promisify(execFile);


const backends = [
    { service: "backend1", id: "backend-1" },
    { service: "backend2", id: "backend-2" },
    { service: "backend3", id: "backend-3" }
];


// Execute a command inside the Docker network.
async function internalRequest(service, path) {

    const url = `http://${service}:3000${path}`;

    const script = `
        const response = await fetch(process.argv[1], {
            signal: AbortSignal.timeout(5000)
        });

        console.log(JSON.stringify({
            status: response.status,
            headers: Object.fromEntries(response.headers),
            body: await response.text()
        }));
    `;

    const { stdout } = await execFileAsync(
        "docker",
        [
            "compose", "exec", "-T",
            "backend1",
            "node", "--input-type=module",
            "-e", script, url
        ],
        { timeout: 10000 }
    );

    return JSON.parse(stdout);
}


for (const backend of backends) {

    test(`${backend.id} is healthy`, async () => {

        const response = await internalRequest(
            backend.service,
            "/health"
        );

        const data = JSON.parse(response.body);

        assert.equal(response.status, 200);
        assert.equal(data.status, "UP");
        assert.equal(data.server, backend.id);
    });


    test(`${backend.id} has correct identity`, async () => {

        const response = await internalRequest(
            backend.service,
            "/api/info"
        );

        const data = JSON.parse(response.body);

        assert.equal(response.status, 200);
        assert.equal(data.server, backend.id);

        assert.equal(
            response.headers["x-backend-id"],
            backend.id
        );
    });


    test(`${backend.id} serves HTML`, async () => {

        const response = await internalRequest(
            backend.service,
            "/"
        );

        assert.equal(response.status, 200);
        assert.match(response.body, /Flight Operations/);
    });


    test(`${backend.id} has no published ports`, async () => {

        const { stdout: containerId } =
            await execFileAsync(
                "docker",
                ["compose", "ps", "-q", backend.service]
            );

        const { stdout } = await execFileAsync(
            "docker",
            [
                "inspect",
                "--format",
                "{{json .HostConfig.PortBindings}}",
                containerId.trim()
            ]
        );

        const bindings = JSON.parse(stdout);

        assert.equal(
            Object.keys(bindings || {}).length,
            0
        );
    });
}


test("Three backends respond concurrently", async () => {

    const responses = await Promise.all(
        backends.map(backend =>
            internalRequest(
                backend.service,
                "/api/info"
            )
        )
    );

    const identities = new Set(
        responses.map(response => {

            assert.equal(response.status, 200);

            return JSON.parse(response.body).server;
        })
    );

    assert.equal(identities.size, 3);
});