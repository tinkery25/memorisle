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

    // Uploads live at `<user-id>/<uuid>-<name>`, so one level is enough. Delete
    // in batches and re-list until empty; a single 1000-row page would leave
    // files behind for a heavy user.
    for (let page = 0; page < 100; page += 1) {
      const { data: files, error: listError } = await admin.storage
        .from("documents")
        .list(user.id, { limit: 1000 });
      if (listError) throw listError;
      if (!files?.length) break;

      const paths = files.map((file) => `${user.id}/${file.name}`);
      const { error: removeError } = await admin.storage.from("documents").remove(paths);
      if (removeError) throw removeError;
      if (files.length < 1000) break;
    }

    const { error } = await admin.rpc("delete_account_for", { p_user_id: user.id });
    if (error) throw error;

    return jsonResponse({ deleted: true });
  } catch (error) {
    return errorResponse(error, error instanceof Error && error.message.includes("Authentication") ? 401 : 500);
  }
});
