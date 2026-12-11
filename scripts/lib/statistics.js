
/**
 * Calculate a percentile using the nearest-rank method.
 *
 * Input must already be sorted in ascending order.
 */
export function percentile(sortedValues, p) {

    if (p <= 0 || p > 100 || !Number.isFinite(p)) {
        throw new RangeError("Percentile must be in (0, 100]");
    }

    if (sortedValues.length === 0) {
        return null;
    }

    const index = Math.ceil(
        (p / 100) * sortedValues.length
    ) - 1;

    return sortedValues[index];
}


/**
 * Pure function:
 * - No network communication.
 * - No side effects.
 * - Easy to test.
 */
export function summarize(values) {

    if (values.length === 0) {
        return {
            count: 0,
            min: null,
            avg: null,
            p50: null,
            p95: null,
            p99: null,
            max: null
        };
    }

    // Copy before sorting to avoid modifying the caller's array.
    const sorted = [...values].sort((a, b) => a - b);

    const sum = sorted.reduce(
        (total, value) => total + value,
        0
    );

    return {
        count: sorted.length,
        min: sorted[0],
        avg: sum / sorted.length,
        p50: percentile(sorted, 50),
        p95: percentile(sorted, 95),
        p99: percentile(sorted, 99),
        max: sorted.at(-1)
    };
}
