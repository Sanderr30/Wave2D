// Mount at /api/wave2d/* on the teaching site. Uses the standard Fetch API.
// readSession must resolve the site's verified, server-side session or null.
export function wave2dApi({ origin, readSession, progress }) {
  if (new URL(origin).origin !== origin || typeof readSession !== "function")
    throw new Error("Expected site origin and readSession(request)");
  return async function handle(request) {
    const { pathname } = new URL(request.url);
    const reply = (status, data) =>
      new Response(data === undefined ? null : JSON.stringify(data), {
        status,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        },
      });
    const sessionRoute = pathname === "/api/wave2d/session";
    if (!sessionRoute && (pathname !== "/api/wave2d/progress" || !progress))
      return reply(404);
    const write = request.method === "POST";
    if (request.method !== "GET" && (!write || sessionRoute)) return reply(405);
    if (write && request.headers.get("origin") !== origin) return reply(403);
    try {
      const session = await readSession(request);
      if (!session)
        return sessionRoute ? reply(200, { user: null }) : reply(401);
      const { id, name, csrfToken } = session;
      if (
        typeof id !== "string" ||
        !id.trim() ||
        typeof name !== "string" ||
        (progress && (typeof csrfToken !== "string" || !csrfToken))
      )
        return reply(500);
      if (sessionRoute) {
        const user = { id, name };
        // This label only affects the interface. Server rights are checked separately.
        if (["student", "teacher", "admin"].includes(session.role))
          user.role = session.role;
        return reply(200, { user, csrfToken });
      }
      // Bind reads as well as writes to the account that opened the page.
      if (request.headers.get("x-csrf-token") !== csrfToken) return reply(403);
      if (!write)
        return reply(
          200,
          (await progress.load(id)) ?? { completed: [], viewed: {} },
        );
      if (
        request.headers.get("content-type")?.split(";")[0] !==
        "application/json"
      )
        return reply(415);
      // The site's request body limit should also be set to 64 KiB.
      const reader = request.body?.getReader();
      if (!reader) return reply(400);
      const bytes = new Uint8Array(65536);
      let offset = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (offset + value.length > bytes.length) {
          await reader.cancel();
          return reply(413);
        }
        bytes.set(value, offset);
        offset += value.length;
      }
      let data;
      try {
        data = JSON.parse(new TextDecoder().decode(bytes.subarray(0, offset)));
      } catch {
        return reply(400);
      }
      const { completed, viewed } = data ?? {};
      if (
        !Array.isArray(completed) ||
        completed.length > 16 ||
        !completed.every((n) => Number.isInteger(n) && n >= 1 && n <= 16) ||
        !viewed ||
        typeof viewed !== "object" ||
        Array.isArray(viewed) ||
        !Object.entries(viewed).every(
          ([key, time]) =>
            /^(?:[1-9]|1[0-6])\/[\w/-]{1,128}$/.test(key) &&
            typeof time === "string" &&
            time.length <= 32 &&
            Number.isFinite(Date.parse(time)),
        )
      )
        return reply(400);
      await progress.save(id, { completed: [...new Set(completed)], viewed });
      return reply(204);
    } catch {
      return reply(503);
    }
  };
}
