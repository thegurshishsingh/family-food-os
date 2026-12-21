const APP_ROUTE_PREFIXES = [
  "/planner",
  "/groceries",
  "/settings",
  "/history",
  "/memory",
  "/checkin",
  "/onboarding",
  "/family-profile",
  "/notifications",
  "/profile",
  "/admin",
];

export function isAppRoute(pathname: string): boolean {
  return APP_ROUTE_PREFIXES.some((route) => pathname === route || pathname.startsWith(`${route}/`));
}

/** Only the installed app shows an update banner, and only inside product routes. */
export function shouldShowUpdateBanner(standalone: boolean, pathname: string): boolean {
  return standalone && isAppRoute(pathname);
}
