import { type Page } from "@playwright/test";

// Remote covers are hotlinked from the Cover Art Archive and resolved through
// archive.org. The browser tests must not depend on that network, so route them
// to a tiny transparent PNG. Real CAA/archive.org behaviour is verified
// separately by the pipeline's live probes.
const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M8AAAMBAQDJ/pLvAAAAAElFTkSuQmCC",
  "base64",
);
export async function mockRemoteCovers(page: Page) {
  for (const host of ["coverartarchive.org", "archive.org"]) {
    await page.route(`**://${host}/**`, (route) =>
      route.fulfill({ status: 200, contentType: "image/png", body: PIXEL }),
    );
  }
}

export function isRemote(url: string) {
  const host = new URL(url).hostname;
  return host === "coverartarchive.org" || host.endsWith(".archive.org");
}
