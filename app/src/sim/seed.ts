// Master seed selection (ADR-004, ADR-011): keep the request's seed, else draw a random u64.

export function chooseSeed(requested: string | undefined): string {
  if (requested !== undefined) return requested;
  const [value] = crypto.getRandomValues(new BigUint64Array(1));
  return value!.toString();
}
