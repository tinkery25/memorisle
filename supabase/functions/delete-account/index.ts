import { jsonResponse, optionsResponse } from "../_shared/cors.ts";
import { errorResponse, requireAuth, serviceClient } from "../_shared/supabase.ts";

// Account deletion needs the service role for Storage: the database RPC cannot
// remove Storage objects, and doing the cleanup in the browser leaves the
// uploads behind if the tab closes or the request is blocked.
Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return optionsResponse();
  try {
    const { user } = await requireAuth(request);
    const admin = serviceClient();

    // Uploads live at `<user-id>/<uuid>-<name>`, but a client can also create
    // nested folders via the Storage API. Walk every level (bounded) and
    // delete in batches so nothing survives account deletion.
    const removePaths: string[] = [];
    const queue: string[] = [user.id];
    let visited = 0;
    while (queue.length > 0 && visited < 200) {
      const prefix = queue.shift() as string;
      visited += 1;
      for (let offset = 0; offset < 100_000; offset += 1000) {
        const { data: entries, error: listError } = await admin.storage
          .from("documents")
          .list(prefix, { limit: 1000, offset });
        if (listError) throw listError;
        if (!entries?.length) break;
        for (const entry of entries) {
          if (entry.id === null) {
            queue.push(`${prefix}/${entry.name}`);
          } else {
            removePaths.push(`${prefix}/${entry.name}`);
          }
        }
        if (entries.length < 1000) break;
      }
    }
    for (let i = 0; i < removePaths.length; i += 1000) {
      const batch = removePaths.slice(i, i + 1000);
      const { error: removeError } = await admin.storage.from("documents").remove(batch);
      if (removeError) throw removeError;
    }

    const { error } = await admin.rpc("delete_account_for", { p_user_id: user.id });
    if (error) throw error;

    return jsonResponse({ deleted: true });
  } catch (error) {
    return errorResponse(error, error instanceof Error && error.message.includes("Authentication") ? 401 : 500);
  }
});
