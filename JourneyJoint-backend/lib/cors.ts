export function parseClientOrigins(clientUrl: string | undefined): string[] {
  return (clientUrl ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

export function assertClientOriginsConfigured(nodeEnv: string | undefined, allowedOrigins: readonly string[]): void {
  if (nodeEnv === "production" && allowedOrigins.length === 0) {
    throw new Error("CLIENT_URL must contain at least one allowed origin in production.");
  }
}

export function createCorsOrigin(allowedOrigins: readonly string[]) {
  return (
    origin: string | undefined,
    callback: (err: Error | null, allow?: boolean) => void,
  ): void => {
    if (!origin || allowedOrigins.length === 0) return callback(null, true);
    return callback(null, allowedOrigins.includes(origin));
  };
}
