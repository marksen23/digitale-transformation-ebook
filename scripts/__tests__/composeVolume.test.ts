import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const compose = readFileSync(new URL("../../docker-compose.yml", import.meta.url), "utf8");
const dockerfile = readFileSync(new URL("../../Dockerfile", import.meta.url), "utf8");
const entry = readFileSync(new URL("../../docker/entrypoint.sh", import.meta.url), "utf8");

describe("Coolify-Compose hält /data", () => {
  it("hängt ein benanntes Volume an DATA_DIR und begrenzt den Speicher", () => {
    expect(compose).toContain("DATA_DIR: /data");
    expect(compose).toContain("ebook-data:/data");
    expect(compose).toContain("name: ${DATA_VOLUME_NAME:-ebook-data}");
    expect(compose).toContain("restart: unless-stopped");
    expect(compose).toContain("mem_limit: 1g");
    expect(compose).toContain("/api/health");
  });

  it("lässt das Image als appuser schreiben, nachdem der Mount root gehört", () => {
    expect(dockerfile).toContain('ENTRYPOINT ["/entrypoint.sh"]');
    expect(entry).toContain("chown 1001:1001 /data");
    expect(entry).toContain("setpriv");
    expect(entry).toContain("--reuid=1001");
  });
});
