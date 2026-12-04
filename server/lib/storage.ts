/**
 * Eine Schnittstelle für die fünf privaten Datei-Speicher.
 * Der Datei-Adapter ist der Default. Ein späterer Datenbank-Adapter
 * kann dieselbe Form erfüllen. Hier wird keine Datenbank angebunden.
 */
import fs from "node:fs";
import path from "node:path";

export const STORE_NAMES = ["newsletter", "werkstatt", "duelle", "vorschlaege", "views"] as const;
export type StoreName = (typeof STORE_NAMES)[number];

const STORE_FILES: Record<StoreName, { env: string; namespace: string; file: string }> = {
  newsletter: { env: "NEWSLETTER_STORE_PATH", namespace: "newsletter", file: "subscribers.json" },
  werkstatt: { env: "WERKSTATT_STORE_PATH", namespace: "werkstatt", file: "sessions.json" },
  duelle: { env: "DUELL_STORE_PATH", namespace: "duelle", file: "votes.json" },
  vorschlaege: { env: "VORSCHLAG_STORE_PATH", namespace: "vorschlaege", file: "proposals.json" },
  views: { env: "VIEW_COUNT_PATH", namespace: "views", file: "erkenntnisse.json" },
};

export interface BlobStore {
  read(): Promise<string | null>;
  write(body: string): Promise<void>;
}

export interface StorageAdapter {
  open(name: StoreName): BlobStore;
}

export function dataDir(env: NodeJS.ProcessEnv = process.env): string {
  const configured = (env.DATA_DIR ?? "").trim();
  return configured || path.join(process.cwd(), "data");
}

/** Spezifischer Pfad gewinnt. Sonst DATA_DIR, sonst data/ im Arbeitsverzeichnis. */
export function resolveStorePath(name: StoreName, env: NodeJS.ProcessEnv = process.env): string {
  const spec = STORE_FILES[name];
  const override = (env[spec.env] ?? "").trim();
  if (override) return override;
  return path.join(dataDir(env), spec.namespace, spec.file);
}

/** Pfad ohne die speicher-eigene Env-Variable, aber mit DATA_DIR. */
export function defaultStorePath(name: StoreName, env: NodeJS.ProcessEnv = process.env): string {
  const spec = STORE_FILES[name];
  return resolveStorePath(name, { ...env, [spec.env]: "" });
}

export function fileBlob(filePath: string): BlobStore {
  return {
    async read() {
      if (!fs.existsSync(filePath)) return null;
      return fs.readFileSync(filePath, "utf8");
    },
    async write(body: string) {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      const tmp = `${filePath}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, body, { encoding: "utf8", mode: 0o600 });
      fs.renameSync(tmp, filePath);
    },
  };
}

export function fileStorage(): StorageAdapter {
  return {
    open(name) {
      return {
        read: () => fileBlob(resolveStorePath(name)).read(),
        write: body => fileBlob(resolveStorePath(name)).write(body),
      };
    },
  };
}

export function memoryStorage(): StorageAdapter {
  const files = new Map<StoreName, string>();
  return {
    open(name) {
      return {
        async read() {
          return files.has(name) ? files.get(name)! : null;
        },
        async write(body: string) {
          files.set(name, body);
        },
      };
    },
  };
}

let current: StorageAdapter | null = null;

export function getStorage(): StorageAdapter {
  return current ?? fileStorage();
}

/** Nur für Tests. null setzt den Datei-Adapter zurück. */
export function setStorage(next: StorageAdapter | null): void {
  current = next;
}
