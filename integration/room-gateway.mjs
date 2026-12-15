// Optional adapter for a site's server. Mount before its generic /wave2d/ proxy.
// readSession(request) comes from the site and must verify the user's session.
export function wave2dRoomGateway({
  publicBase,
  upstream,
  readSession,
  identityKey,
}) {
  const site = new URL(publicBase);
  const target = new URL(upstream);
  for (const url of [site, target]) {
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      !url.pathname.endsWith("/")
    )
      throw new Error("Expected base URLs ending in /");
    // Both the public session and the upstream identity key require TLS
    // beyond the same machine. Keep loopback for the local nginx listener.
    if (
      url.protocol === "http:" &&
      !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    )
      throw new Error("The identity gateway requires HTTPS outside loopback");
  }
  if (
    typeof readSession !== "function" ||
    !/^[!-~]{32,256}$/.test(identityKey ?? "")
  )
    throw new Error("Expected readSession and a private WAVE2D_IDENTITY_KEY");

  // Return null for other site routes. Pass those to the normal handler.
  return async function rooms(request) {
    const url = new URL(request.url);
    if (url.origin !== site.origin || !url.pathname.startsWith(site.pathname))
      return null;
    const path = url.pathname.slice(site.pathname.length);
    if (
      !/^api\/(?:classroom\/rooms(?:\/[0-9A-F]{6}(?:\/(?:join|answer|action|results))?)?|slides\/(?:media\/(?:upload|read|check)|status|rooms|editor-legacy|editor-example|(?:editor(?:-courses)?|public|courses|practice|present)(?:\/[a-z0-9-]{1,64}){0,3}))$/.test(
        path,
      )
    )
      return null;
    const reject = (status, error) =>
      Response.json(
        { error },
        { status, headers: { "Cache-Control": "no-store" } },
      );
    if (
      !(
        path.startsWith("api/slides/")
          ? ["GET", "POST", "PUT", "DELETE"]
          : ["GET", "POST"]
      ).includes(request.method)
    )
      return reject(405, "Метод не поддерживается.");
    const origin = request.headers.get("origin");
    if ((origin || request.method !== "GET") && origin !== site.origin)
      return reject(403, "Нужен запрос с сайта курса.");
    const write = request.method !== "GET";
    const upload = path === "api/slides/media/upload";
    const readImage = path === "api/slides/media/read";
    const content = upload ? "application/octet-stream" : "application/json";
    if (
      write &&
      request.headers.get("content-type")?.split(";")[0].trim() !== content
    )
      return reject(
        415,
        upload ? "Нужен файл изображения." : "Требуется JSON.",
      );
    if (
      upload &&
      Number(request.headers.get("content-length")) > 8 * 1024 * 1024
    )
      return reject(413, "Изображение больше 8 МиБ.");
    try {
      const session = await readSession(request);
      // Build fresh headers. Never pass through cookies, client-supplied
      // X-Wave2D-* values or identity claims from the request body.
      const headers = new Headers({
        Accept: "application/json",
        Origin: target.origin,
      });
      if (write) headers.set("Content-Type", content);
      const auth = request.headers.get("authorization");
      if (auth) headers.set("Authorization", auth);
      if (session) {
        if (
          !/^[0-9]{5,10}$/.test(String(session.isu)) ||
          !["student", "teacher", "admin"].includes(session.role)
        )
          return reject(403, "Уточните номер ИСУ и роль в профиле сайта.");
        headers.set("X-Wave2D-Identity-Key", identityKey);
        headers.set("X-Wave2D-ISU", String(session.isu));
        headers.set("X-Wave2D-Role", session.role);
      }
      const result = await fetch(new URL(path, target), {
        method: request.method,
        headers,
        redirect: "error",
        cache: "no-store",
        credentials: "omit",
        signal: AbortSignal.any([
          request.signal,
          AbortSignal.timeout(upload || readImage ? 25000 : 11000),
        ]),
        ...(write ? { body: request.body, duplex: "half" } : {}),
      });
      const type = result.headers.get("content-type");
      const image =
        readImage &&
        result.ok &&
        /^image\/(?:jpeg|png|gif|webp)$/.test(type ?? "");
      if (!image && !type?.startsWith("application/json"))
        return reject(502, "Сервис курса временно недоступен.");
      return new Response(result.body, {
        status: result.status,
        headers: {
          "Content-Type": image ? type : "application/json; charset=utf-8",
          "Cross-Origin-Resource-Policy": "same-origin",
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "private, no-store",
        },
      });
    } catch {
      return reject(503, "Сервис курса временно недоступен.");
    }
  };
}
