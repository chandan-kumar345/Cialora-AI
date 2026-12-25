import { EventEmitter } from "node:events";
import type { LoyaltyUpdatedPayload } from "@/lib/loyalty-shared";

const GLOBAL_KEY = "__cieloraLoyaltyEmitter";

function getEmitter(): EventEmitter {
  const g = globalThis as unknown as Record<string, EventEmitter | undefined>;
  if (!g[GLOBAL_KEY]) {
    const emitter = new EventEmitter();
    emitter.setMaxListeners(200);
    g[GLOBAL_KEY] = emitter;
  }
  return g[GLOBAL_KEY]!;
}

export function emitLoyaltyUpdated(userId: string, payload: LoyaltyUpdatedPayload): void {
  const emitter = getEmitter();
  emitter.emit(`loyalty:updated:${userId}`, payload);
}

export function subscribeLoyaltyUpdated(
  userId: string,
  handler: (payload: LoyaltyUpdatedPayload) => void
): () => void {
  const emitter = getEmitter();
  const channel = `loyalty:updated:${userId}`;
  emitter.on(channel, handler);
  return () => {
    emitter.off(channel, handler);
  };
}
