/** Reject requests whose declared body is larger than the endpoint allows. */
export function contentLengthExceeds(request: Request, maxBytes: number) {
  const raw = request.headers.get("content-length");
  if (!raw) return false;
  const length = Number(raw);
  return Number.isFinite(length) && length > maxBytes;
}

/** Keep a model prompt bounded even when the caller sends a huge string. */
export function capText(value: unknown, maxChars: number) {
  return typeof value === "string" ? value.slice(0, maxChars) : "";
}
