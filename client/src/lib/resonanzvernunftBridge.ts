/**
 * Client-Lesart der Brücke. Vite brennt `VITE_RESONANZVERNUNFT_*` beim
 * Build ein. Ohne `VITE_RESONANZVERNUNFT_LIVE=1` bleibt alles unsichtbar.
 */
import { bridgeConfig, type BridgeConfig } from "@shared/resonanzvernunftBridge";

export function clientBridgeConfig(): BridgeConfig {
  return bridgeConfig({
    live: import.meta.env.VITE_RESONANZVERNUNFT_LIVE,
    url: import.meta.env.VITE_RESONANZVERNUNFT_URL,
  });
}
