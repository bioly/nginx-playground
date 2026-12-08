import http from "node:http";
import os from "node:os";
import { readFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import { pathToFileURL } from "node:url";

// Resolve the HTML file relative to this source file.
// This works regardless of our current working directory.
const indexFile = new URL(
    "../public/index.html",
    import.meta.url
);

// Helper function for returning JSON responses.
function sendJson(res, statusCode, data) {
    res.writeHead(statusCode, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store"
    });

    res.end(JSON.stringify(data));
}

// Factory function: creates an independent HTTP server.
// Exporting it allows automated tests to create their own servers.
export function createServer({
    serverId = process.env.SERVER_ID || os.hostname()
} = {}) {

    // Each server instance maintains its own request counter.
    let requestCount = 0;

    return http.createServer(async (req, res) => {

        const startedAt = performance.now();

        requestCount++;

        // Capture the number assigned to this particular request.
        const currentRequest = requestCount;

        const method = req.method;
        const path = req.url.split("?")[0];

        // Identify the backend that processed this request.
        res.setHeader("X-Backend-Id", serverId);

        // Log when the HTTP response has finished.
        res.on("finish", () => {
            console.log(JSON.stringify({
                timestamp: new Date().toISOString(),
                level: "INFO",
                server: serverId,
                request: currentRequest,
                method,
                path,
                status: res.statusCode,
                durationMs: Number(
                    (performance.now() - startedAt).toFixed(2)
                )
            }));
        });

        try {

            // Our minimal API supports GET requests only.
            if (method !== "GET") {
                res.setHeader("Allow", "GET");

                return sendJson(res, 405, {
                    error: "Method Not Allowed"
                });
            }

            // Route 1: serve the web application.
            if (path === "/") {

                // Asynchronous file operation.
                // Node.js can process other work while waiting.
                const html = await readFile(indexFile, "utf8");

                res.writeHead(200, {
                    "Content-Type": "text/html; charset=utf-8"
                });

                return res.end(html);
            }

            // Route 2: return backend information.
            if (path === "/api/info") {
                return sendJson(res, 200, {
                    server: serverId,
                    hostname: os.hostname(),
                    pid: process.pid,
                    requestNumber: currentRequest,
                    uptimeSeconds: Math.floor(process.uptime()),
                    protocol: req.socket.encrypted
                        ? "https"
                        : "http",
                    forwardedProto:
                        req.headers["x-forwarded-proto"] || null,
                    timestamp: new Date().toISOString()
                });
            }

            // Route 3: simple application health check.
            if (path === "/health") {
                return sendJson(res, 200, {
                    status: "UP",
                    server: serverId
                });
            }

            // Unknown endpoint.
            return sendJson(res, 404, {
                error: "Not Found"
            });

        } catch (error) {

            console.error(JSON.stringify({
                timestamp: new Date().toISOString(),
                level: "ERROR",
                server: serverId,
                message: error.message
            }));

            return sendJson(res, 500, {
                error: "Internal Server Error"
            });
        }
    });
}

// Start listening only when this file is executed directly.
// Importing this module from tests will not start the server.
if (
    process.argv[1] &&
    import.meta.url === pathToFileURL(process.argv[1]).href
) {
    const port = Number(process.env.PORT || 3000);

    const server = createServer();

    server.listen(port, "0.0.0.0", () => {
        console.log(JSON.stringify({
            timestamp: new Date().toISOString(),
            level: "INFO",
            event: "SERVER_STARTED",
            server: process.env.SERVER_ID || os.hostname(),
            port,
            pid: process.pid
        }));
    });
}