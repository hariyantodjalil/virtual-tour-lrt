const AUTH_REDIRECT_BASE = "https://internal.invalid";
const RETURN_SECTIONS = new Set(["cms", "partner", "station", "train"]);
const INTERNAL_PATH = /^\/(?:[a-zA-Z0-9._~-]+(?:\/[a-zA-Z0-9._~-]+)*\/?)?$/;

export function sanitizeAuthRedirect(raw: string | null | undefined): string | null {
  if (typeof raw !== "string" || /\p{Cc}/u.test(raw)) return null;

  // Validate the pathname before parsing so normalization cannot turn it into a different route.
  const pathname = raw.split(/[?#]/, 1)[0];
  if (!INTERNAL_PATH.test(pathname)) return null;

  const target = new URL(raw, AUTH_REDIRECT_BASE);
  if (target.origin !== AUTH_REDIRECT_BASE || target.pathname !== pathname) return null;

  const section = pathname.split("/", 3)[1];
  if (section && !RETURN_SECTIONS.has(section) && pathname !== "/komersial") return null;
  if (pathname === "/cms/login" || pathname === "/cms/login/") return null;

  return target.pathname + target.search + target.hash;
}
