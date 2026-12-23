export function postAuthDestination(search: string): string {
  const params = new URLSearchParams(search)
  const redirect = params.get("redirect")
  let destination = new URL("/home/my-trips", window.location.origin)

  if (redirect?.startsWith("/") && !redirect.startsWith("//") && !redirect.startsWith("/\\")) {
    try {
      const candidate = new URL(redirect, window.location.origin)
      if (candidate.origin === window.location.origin) destination = candidate
    } catch {
      // Invalid redirects fall back to My trips.
    }
  }

  for (const [key, value] of params) {
    if (key !== "redirect" && !destination.searchParams.has(key)) {
      destination.searchParams.append(key, value)
    }
  }

  return `${destination.pathname}${destination.search}${destination.hash}`
}

export function dashboardPathWithQuery(search: string): string {
  const params = new URLSearchParams(search)
  params.delete("redirect")
  const query = params.toString()
  return `/home/my-trips${query ? `?${query}` : ""}`
}
