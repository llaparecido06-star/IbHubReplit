import { randomBytes } from "node:crypto";

const baseUrl = process.env.LOAD_TEST_BASE_URL ?? "http://127.0.0.1:8080";
const requests = readPositiveInt("LOAD_TEST_REQUESTS", 120);
const concurrency = readPositiveInt("LOAD_TEST_CONCURRENCY", 12);
const p95LimitMs = readPositiveInt("LOAD_TEST_P95_LIMIT_MS", 5_000);
const allowRemote = process.env.LOAD_TEST_ALLOW_REMOTE === "true";

const target = new URL(baseUrl);
if (!allowRemote && !["127.0.0.1", "localhost", "::1"].includes(target.hostname)) {
  throw new Error("Remote load tests require LOAD_TEST_ALLOW_REMOTE=true");
}

const runByte = randomBytes(1)[0];
const scenarios = [
  { name: "health-baseline", path: "/api/healthz", expectedStatus: 200, virtualIps: 1, rateHeaders: false },
  { name: "global-rate-limit", path: "/api/does-not-exist", expectedStatus: 401, virtualIps: 2, rateHeaders: true },
  { name: "sensitive-rate-limit", path: "/api/push/does-not-exist", expectedStatus: 401, virtualIps: 4, rateHeaders: true },
  { name: "upload-rate-limit", path: "/api/uploads/does-not-exist", expectedStatus: 401, virtualIps: 8, rateHeaders: true },
];

function readPositiveInt(name, fallback) {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isInteger(value) || value < 1) throw new Error(`${name} must be a positive integer`);
  return value;
}

function percentile(sorted, quantile) {
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * quantile) - 1)] ?? 0;
}

function virtualIp(index, poolSize) {
  const slot = index % poolSize;
  return `10.${runByte}.${Math.floor(slot / 250)}.${(slot % 250) + 1}`;
}

async function oneRequest(scenario, index) {
  const started = performance.now();
  try {
    const response = await fetch(new URL(scenario.path, target), {
      headers: scenario.rateHeaders
        ? { "X-Forwarded-For": virtualIp(index, scenario.virtualIps) }
        : undefined,
      signal: AbortSignal.timeout(15_000),
    });
    await response.arrayBuffer();
    return {
      durationMs: performance.now() - started,
      status: response.status,
      hasRateHeaders: response.hasOwnProperty
        ? response.headers.has("ratelimit-limit")
        : Boolean(response.headers.get("ratelimit-limit")),
    };
  } catch (error) {
    return {
      durationMs: performance.now() - started,
      status: 0,
      hasRateHeaders: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function runScenario(scenario) {
  // Warm the TCP connection and route modules without affecting reported data.
  await oneRequest(scenario, 10_000);
  const started = performance.now();
  const results = new Array(requests);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, requests) }, async () => {
    while (next < requests) {
      const index = next++;
      results[index] = await oneRequest(scenario, index);
    }
  }));
  const elapsedMs = performance.now() - started;
  const durations = results.map((result) => result.durationMs).sort((a, b) => a - b);
  const unexpected = results.filter((result) => result.status !== scenario.expectedStatus);
  const missingHeaders = scenario.rateHeaders
    ? results.filter((result) => !result.hasRateHeaders).length
    : 0;
  return {
    scenario: scenario.name,
    requests,
    concurrency,
    requestsPerSecond: Number((requests / (elapsedMs / 1000)).toFixed(2)),
    latencyMs: {
      p50: Math.round(percentile(durations, 0.50)),
      p95: Math.round(percentile(durations, 0.95)),
      p99: Math.round(percentile(durations, 0.99)),
      max: Math.round(durations.at(-1) ?? 0),
    },
    unexpectedStatuses: unexpected.length,
    missingRateLimitHeaders: missingHeaders,
    errors: [...new Set(unexpected.map((result) => result.error).filter(Boolean))],
  };
}

const report = [];
for (const scenario of scenarios) {
  const result = await runScenario(scenario);
  report.push(result);
  console.log(JSON.stringify(result));
}

const failed = report.some((result) =>
  result.unexpectedStatuses > 0
  || result.missingRateLimitHeaders > 0
  || result.latencyMs.p95 > p95LimitMs
);
if (failed) {
  console.error(`Load test failed (p95 limit: ${p95LimitMs} ms).`);
  process.exitCode = 1;
} else {
  console.log(`Load test passed (p95 limit: ${p95LimitMs} ms).`);
}