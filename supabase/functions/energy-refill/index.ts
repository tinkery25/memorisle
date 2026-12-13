import { jsonResponse, optionsResponse } from "../_shared/cors.ts";
import {
  ensureProfile,
  errorResponse,
  hasRefilledEnergyToday,
  jsonBody,
  profileFromRow,
  requireAuth,
} from "../_shared/supabase.ts";

const ENERGY_FULL = 5;
const REFILL_MS = 6 * 60 * 60 * 1000;
const GEM_REFILL_COST = 40;

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return optionsResponse();
  let method = "natural";
  try {
    const { client, user } = await requireAuth(request);
    await ensureProfile(client, user);
    const body = await jsonBody(request);
    method = String(body.method ?? "natural");

    if (method === "gems") {
      // The definer RPC owns the price, the once-per-local-day cap, and the
      // write. The browser cannot choose either amount.
      const { data, error } = await client.rpc("refill_energy_with_gems");
      if (error) throw error;
      const result = (data ?? {}) as Record<string, unknown>;
      return jsonResponse({
        energy: Number(result.energy ?? ENERGY_FULL),
        energyLastRefill: result.energyLastRefill,
        gems: Number(result.gems ?? 0),
        cost: Number(result.cost ?? GEM_REFILL_COST),
        energyRefillUsedToday: true,
        nextRefillAt: null,
      });
    }

    if (method !== "natural") throw new Error("Unsupported energy refill method");

    // The definer RPC is the only writer of energy, so a client cannot set its
    // own value through PostgREST.
    const { data, error } = await client.rpc("refill_energy");
    if (error) throw error;

    const profile = profileFromRow(data as Record<string, unknown>);
    return jsonResponse({
      energy: profile.energy,
      energyLastRefill: profile.energyLastRefill,
      gems: profile.gems,
      nextRefillAt: profile.energy < ENERGY_FULL
        ? new Date(new Date(String(profile.energyLastRefill)).getTime() + REFILL_MS).toISOString()
        : null,
      energyRefillUsedToday: await hasRefilledEnergyToday(client, user.id, profile.timezone),
      profile,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    return errorResponse(
      error,
      message.includes("Authentication") ? 401 : method === "gems" ? 409 : 500,
    );
  }
});
