export function readPositiveIntegerEnvironment(name: string, fallback: number): number {
    const rawValue = process.env[name];
    if (rawValue === undefined) return fallback;
    const parsedValue = Number(rawValue);
    if (!Number.isSafeInteger(parsedValue) || parsedValue <= 0) {
        throw new Error(`${name} must be a positive integer; received ${JSON.stringify(rawValue)}.`);
    }
    return parsedValue;
}
