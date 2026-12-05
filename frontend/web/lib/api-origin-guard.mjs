/** Same-origin policy for state-changing API requests. */
export function isAllowedMutationOrigin(request, configuredBaseUrl) {
  if (["GET", "HEAD"].includes(request.method)) return true;
  const origin = request.headers.get("origin");
  const appOrigin = new URL(configuredBaseUrl).origin;
  return !origin || origin === appOrigin;
}
