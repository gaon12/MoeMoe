/**
 * Narrowing helpers for values that arrive untyped: JSON, storage, DOM form
 * values and `catch` bindings. They exist so call sites can check instead of
 * asserting with `as`, which silences the compiler without checking anything.
 */

/** A plain object (not null, not an array) whose fields are still unknown. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** True when `value` is one of the listed literals. */
export function isOneOf<const T extends string>(
  value: unknown,
  options: readonly T[],
): value is T {
  return (
    typeof value === "string" && options.some((option) => option === value)
  );
}

/**
 * Returns `value` when it is one of `options`, otherwise `fallback`. Used for
 * `<select>` change handlers, whose `value` is typed `string` by the DOM.
 */
export function pickOption<const T extends string>(
  value: unknown,
  options: readonly T[],
  fallback: T,
): T {
  return isOneOf(value, options) ? value : fallback;
}

/** A positive, finite number, as image dimensions must be. */
export function isPositiveNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/**
 * Normalizes a `catch` binding. Anything can be thrown; this keeps the message
 * of a real Error and wraps everything else without losing it.
 */
export function toError(value: unknown): Error {
  if (value instanceof Error) {
    return value;
  }
  return new Error(typeof value === "string" ? value : String(value), {
    cause: value,
  });
}
