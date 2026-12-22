import { describe, expect, it } from "vitest";
import {
  extractReadableTextFromHtml,
  isPrivateOrReservedIp,
  validateExternalUrlSyntax,
} from "@/server/rag/ssrf-guard";

describe("SSRF URL & IP Defense-in-Depth Guard", () => {
  it("blocks private, loopback, link-local, metadata, and IPv4-mapped IPv6 addresses", () => {
    const blocked = [
      "127.0.0.1",
      "127.255.255.254",
      "10.0.0.5",
      "172.16.0.1",
      "172.31.255.254",
      "192.168.1.10",
      "169.254.169.254", // AWS/GCP cloud metadata
      "100.64.0.1", // CGNAT
      "0.0.0.0",
      "::1",
      "fe80::1",
      "fc00::1",
      "::ffff:127.0.0.1",
      "::ffff:169.254.169.254",
    ];

    for (const ip of blocked) {
      expect(isPrivateOrReservedIp(ip), `Expected ${ip} to be blocked`).toBe(true);
    }
  });

  it("permits public routable IPv4 and IPv6 addresses", () => {
    expect(isPrivateOrReservedIp("93.184.216.34")).toBe(false);
    expect(isPrivateOrReservedIp("1.1.1.1")).toBe(false);
    expect(isPrivateOrReservedIp("2606:4700:4700::1111")).toBe(false);
  });

  it("rejects non-HTTP schemes, embedded credentials, localhost, and internal TLDs", () => {
    const forbiddenUrls = [
      "file:///etc/passwd",
      "ftp://example.com/report.txt",
      "javascript:alert(1)",
      "https://user:secret@example.com/doc",
      "http://localhost:3000/api/v1/health",
      "http://127.0.0.1:5432/",
      "http://169.254.169.254/latest/meta-data/",
      "https://metadata.google.internal/computeMetadata/v1/",
      "http://db.service.internal/dump",
      "http://printer.local/",
    ];

    for (const url of forbiddenUrls) {
      expect(() => validateExternalUrlSyntax(url), `Should reject ${url}`).toThrow();
    }
  });

  it("accepts clean public HTTPS URLs", () => {
    const parsed = validateExternalUrlSyntax("https://example.org/research/rag");
    expect(parsed.hostname).toBe("example.org");
  });

  it("strips scripts/styles/nav and preserves headings from HTML", () => {
    const html = `
      <html>
        <head><title>Hybrid RAG &amp; Architecture</title><style>.x{color:red}</style></head>
        <body>
          <nav>Home Pricing</nav>
          <main>
            <h1>Hybrid Retrieval</h1>
            <p>Combining vector search with BM25 raises precision.</p>
            <script>alert("xss")</script>
          </main>
          <footer>Copyright</footer>
        </body>
      </html>
    `;

    const extracted = extractReadableTextFromHtml(html);
    expect(extracted.title).toBe("Hybrid RAG & Architecture");
    expect(extracted.text).toContain("# Hybrid Retrieval");
    expect(extracted.text).toContain("Combining vector search with BM25");
    expect(extracted.text).not.toContain("alert");
    expect(extracted.text).not.toContain("Home Pricing");
  });
});
