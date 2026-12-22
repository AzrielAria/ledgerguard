import dns from "node:dns/promises";
import net from "node:net";
import { AppError } from "@/server/http/errors";

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
  "metadata",
  "instance-data",
]);

const MAX_REDIRECTS = 3;
const FETCH_TIMEOUT_MS = 10_000;
const MAX_URL_RESPONSE_BYTES = 2 * 1024 * 1024; // 2 MB

function ipv4ToInt(ip: string): number {
  const parts = ip.split(".").map(Number);
  return (
    ((parts[0] << 24) >>> 0) +
    ((parts[1] << 16) >>> 0) +
    ((parts[2] << 8) >>> 0) +
    (parts[3] >>> 0)
  );
}

function isInCidr4(ipInt: number, baseIp: string, prefixLen: number): boolean {
  const mask = prefixLen === 0 ? 0 : (~0 << (32 - prefixLen)) >>> 0;
  return (ipInt & mask) === (ipv4ToInt(baseIp) & mask);
}

/**
 * Returns true if an IPv4 or IPv6 address belongs to a private, loopback,
 * link-local, multicast, carrier-grade NAT, or otherwise non-public range.
 */
export function isPrivateOrReservedIp(ip: string): boolean {
  const trimmed = ip.trim().toLowerCase();

  // Handle IPv4-mapped IPv6 addresses (e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1)
  if (trimmed.startsWith("::ffff:")) {
    const mapped = trimmed.slice(7);
    if (net.isIPv4(mapped)) {
      return isPrivateOrReservedIp(mapped);
    }
    const hexParts = mapped.split(":");
    if (hexParts.length === 2) {
      const hi = Number.parseInt(hexParts[0], 16);
      const lo = Number.parseInt(hexParts[1], 16);
      if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
        const ipv4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
        return isPrivateOrReservedIp(ipv4);
      }
    }
    return true;
  }

  if (net.isIPv4(trimmed)) {
    const ipInt = ipv4ToInt(trimmed);
    return (
      isInCidr4(ipInt, "0.0.0.0", 8) || // Current network
      isInCidr4(ipInt, "10.0.0.0", 8) || // RFC1918
      isInCidr4(ipInt, "100.64.0.0", 10) || // CGNAT
      isInCidr4(ipInt, "127.0.0.0", 8) || // Loopback
      isInCidr4(ipInt, "169.254.0.0", 16) || // Link-local / Cloud metadata
      isInCidr4(ipInt, "172.16.0.0", 12) || // RFC1918
      isInCidr4(ipInt, "192.0.0.0", 24) || // IETF Protocol
      isInCidr4(ipInt, "192.0.2.0", 24) || // TEST-NET-1
      isInCidr4(ipInt, "192.168.0.0", 16) || // RFC1918
      isInCidr4(ipInt, "198.18.0.0", 15) || // Benchmarking
      isInCidr4(ipInt, "224.0.0.0", 4) || // Multicast
      isInCidr4(ipInt, "240.0.0.0", 4) // Reserved
    );
  }

  if (net.isIPv6(trimmed)) {
    if (trimmed === "::" || trimmed === "::1") return true;
    // Unique local (fc00::/7), link-local (fe80::/10), multicast (ff00::/8)
    const firstHextet = Number.parseInt(trimmed.split(":")[0] || "0", 16);
    if ((firstHextet & 0xfe00) === 0xfc00) return true;
    if ((firstHextet & 0xffc0) === 0xfe80) return true;
    if ((firstHextet & 0xff00) === 0xff00) return true;
    return false;
  }

  // Unrecognized address format -> fail closed
  return true;
}

export function validateExternalUrlSyntax(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new AppError("VALIDATION_ERROR", "Malformed URL.", 422);
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new AppError(
      "VALIDATION_ERROR",
      "Only http:// and https:// URLs are permitted.",
      422
    );
  }

  if (parsed.username || parsed.password) {
    throw new AppError(
      "VALIDATION_ERROR",
      "URLs containing embedded credentials are not permitted.",
      422
    );
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    !host ||
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    throw new AppError(
      "FORBIDDEN",
      "Access to local or internal network hosts is blocked.",
      403
    );
  }

  if (net.isIP(host) && isPrivateOrReservedIp(host)) {
    throw new AppError(
      "FORBIDDEN",
      "Access to private or reserved IP ranges is blocked.",
      403
    );
  }

  return parsed;
}

export async function assertPublicDestination(rawUrl: string): Promise<URL> {
  const parsed = validateExternalUrlSyntax(rawUrl);
  const host = parsed.hostname.replace(/^\[|\]$/g, "");

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new AppError(
        "FORBIDDEN",
        "Target IP address resolves to a private or reserved range.",
        403
      );
    }
    return parsed;
  }

  let addresses: Array<{ address: string; family: number }>;
  try {
    addresses = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw new AppError(
      "VALIDATION_ERROR",
      "Unable to resolve target URL hostname.",
      422
    );
  }

  if (!addresses.length) {
    throw new AppError("VALIDATION_ERROR", "Hostname resolved no addresses.", 422);
  }

  for (const entry of addresses) {
    if (isPrivateOrReservedIp(entry.address)) {
      throw new AppError(
        "FORBIDDEN",
        "Target hostname resolves to a blocked internal IP address.",
        403
      );
    }
  }

  return parsed;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

export function extractReadableTextFromHtml(html: string): {
  title: string | null;
  text: string;
} {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1]).trim() : null;

  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, "\n")
    .replace(/<style[\s\S]*?<\/style>/gi, "\n")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, "\n")
    .replace(/<svg[\s\S]*?<\/svg>/gi, "\n")
    .replace(/<nav[\s\S]*?<\/nav>/gi, "\n")
    .replace(/<footer[\s\S]*?<\/footer>/gi, "\n")
    .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, "\n# $1\n")
    .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, "\n## $1\n")
    .replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, "\n### $1\n")
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, "\n- $1")
    .replace(/<(?:p|div|section|article|br|tr)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ");

  const text = decodeHtmlEntities(cleaned)
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();

  return { title, text };
}

export async function fetchPublicUrlContent(rawUrl: string): Promise<{
  finalUrl: string;
  title: string;
  mimeType: string;
  text: string;
  byteSize: number;
}> {
  let currentUrl = (await assertPublicDestination(rawUrl)).toString();

  for (let attempt = 0; attempt <= MAX_REDIRECTS; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      const response = await fetch(currentUrl, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent": "KRONIK-Editorial-Ingestor/1.0 (+https://kronik.app)",
          Accept: "text/markdown, text/plain, text/html;q=0.9",
        },
      });

      if (
        response.status >= 300 &&
        response.status < 400 &&
        response.headers.get("location")
      ) {
        if (attempt === MAX_REDIRECTS) {
          throw new AppError("VALIDATION_ERROR", "Too many redirects while fetching URL.", 422);
        }
        const nextUrl = new URL(response.headers.get("location")!, currentUrl).toString();
        currentUrl = (await assertPublicDestination(nextUrl)).toString();
        continue;
      }

      if (!response.ok) {
        throw new AppError(
          "VALIDATION_ERROR",
          `Source URL responded with HTTP ${response.status}.`,
          422
        );
      }

      const contentType = (response.headers.get("content-type") || "text/plain")
        .toLowerCase()
        .split(";")[0]
        .trim();

      if (
        contentType !== "text/html" &&
        contentType !== "text/plain" &&
        contentType !== "text/markdown" &&
        contentType !== "application/xhtml+xml"
      ) {
        throw new AppError(
          "VALIDATION_ERROR",
          `Unsupported URL content-type: ${contentType}.`,
          422
        );
      }

      const contentLength = Number(response.headers.get("content-length") || 0);
      if (contentLength > MAX_URL_RESPONSE_BYTES) {
        throw new AppError("VALIDATION_ERROR", "Source URL response exceeds 2MB limit.", 422);
      }

      const rawBuffer = new Uint8Array(await response.arrayBuffer());
      if (rawBuffer.byteLength > MAX_URL_RESPONSE_BYTES) {
        throw new AppError("VALIDATION_ERROR", "Source URL response exceeds 2MB limit.", 422);
      }

      const rawString = new TextDecoder("utf-8").decode(rawBuffer);
      const isHtml =
        contentType === "text/html" || contentType === "application/xhtml+xml";

      const extracted = isHtml
        ? extractReadableTextFromHtml(rawString)
        : { title: null, text: rawString.trim() };

      if (extracted.text.length < 20) {
        throw new AppError(
          "VALIDATION_ERROR",
          "Unable to extract readable text from the provided URL.",
          422
        );
      }

      return {
        finalUrl: currentUrl,
        title: extracted.title || new URL(currentUrl).hostname,
        mimeType: contentType,
        text: extracted.text,
        byteSize: rawBuffer.byteLength,
      };
    } catch (error) {
      if (error instanceof AppError) throw error;
      if (error instanceof Error && error.name === "AbortError") {
        throw new AppError("VALIDATION_ERROR", "Fetching source URL timed out.", 422);
      }
      throw new AppError("VALIDATION_ERROR", "Failed to fetch external source URL.", 422);
    } finally {
      clearTimeout(timeout);
    }
  }

  throw new AppError("VALIDATION_ERROR", "Failed to resolve external source URL.", 422);
}
