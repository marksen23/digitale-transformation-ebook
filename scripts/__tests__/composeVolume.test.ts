import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const compose = readFileSync(new URL("../../docker-compose.yml", import.meta.url), "utf8");
const coolify = readFileSync(new URL("../../docker-compose.coolify.yml", import.meta.url), "utf8");
const imageWorkflow = readFileSync(new URL("../../.github/workflows/image.yml", import.meta.url), "utf8");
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

  it("Coolify zieht das GHCR-Image und baut es nicht", () => {
    expect(coolify).toContain("image: ghcr.io/marksen23/digitale-transformation-ebook:latest");
    expect(coolify).not.toMatch(/^\s*build:/m);
    expect(coolify).toContain("DATA_DIR: /data");
    expect(coolify).toContain("ebook-data:/data");
    expect(coolify).toContain("restart: unless-stopped");
    expect(coolify).toContain("mem_limit: 1g");
    expect(coolify).toContain("/api/health");
    expect(imageWorkflow).toContain("branches: [main]");
    expect(imageWorkflow).toContain("workflow_dispatch");
    expect(imageWorkflow).toContain("packages: write");
    expect(imageWorkflow).toContain("platforms: linux/amd64");
    expect(imageWorkflow).toContain("type=gha");
    expect(imageWorkflow).toContain("ghcr.io/marksen23/digitale-transformation-ebook:latest");
    expect(imageWorkflow).toContain("ghcr.io/marksen23/digitale-transformation-ebook:sha-");
    expect(imageWorkflow).toContain("vars.VITE_ANALYTICS_ENDPOINT");
    expect(imageWorkflow).toContain("vars.VITE_ANALYTICS_WEBSITE_ID");
    expect(imageWorkflow).toContain("COOLIFY_WEBHOOK_URL");
    expect(imageWorkflow).toContain("COOLIFY_TOKEN");
  });

  it("lässt das Image als appuser schreiben, nachdem der Mount root gehört", () => {
    expect(dockerfile).toContain('ENTRYPOINT ["/entrypoint.sh"]');
    expect(entry).toContain("chown 1001:1001 /data");
    expect(entry).toContain("setpriv");
    expect(entry).toContain("--reuid=1001");
  });
});
