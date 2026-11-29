/** An explicit access denial must override both detail and bootstrap caches. */
export function rideReadDenied(error: unknown) {
  return [401, 403, 404].includes((error as { status?: number } | null)?.status ?? 0);
}
export function retryRideRead(attempt: number, error: unknown) {
  const status = (error as { status?: number } | null)?.status;
  return attempt < 2 && !(status != null && status >= 400 && status < 500 && status !== 408 && status !== 429);
}
