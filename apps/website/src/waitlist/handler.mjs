const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

export const onRequestPost = async ({ request, env }) => {
  const origin = request.headers.get("Origin");
  const requestOrigin = new URL(request.url).origin;
  if (origin && origin !== requestOrigin) return json({ message: "Invalid request origin." }, 403);
  if (!request.headers.get("content-type")?.includes("application/json")) return json({ message: "Invalid request." }, 415);

  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > 2_000) return json({ message: "Invalid request." }, 413);

  let payload;
  try {
    const body = await request.text();
    if (new TextEncoder().encode(body).length > 2000) return json({ message: "Invalid request." }, 413);
    payload = JSON.parse(body);
  } catch {
    return json({ message: "Invalid request." }, 400);
  }

  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return json({ message: "Invalid request." }, 400);
  const name = typeof payload.name === "string" ? payload.name.trim().replace(/\s+/g, " ") : "";
  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  const honeypot = typeof payload.website === "string" ? payload.website.trim() : "";
  const elapsedMs = typeof payload.elapsedMs === "number" ? payload.elapsedMs : 0;

  if (honeypot) return json({ message: "Thanks — we’ll be in touch." });
  if (!Number.isFinite(elapsedMs) || elapsedMs < 900) return json({ message: "Please wait a moment and try again." }, 429);
  if (name.length > 100 || email.length > 254 || !emailPattern.test(email)) return json({ message: "Enter a valid email address." }, 400);

  if (!env?.WAITLIST_DB) return json({ message: "Waitlist temporarily unavailable. Please try again." }, 503);
  try {
    await env.WAITLIST_DB
      .prepare("INSERT INTO waitlist (name, email) VALUES (?, ?)")
      .bind(name || null, email)
      .run();
    return json({ message: "You’re on the list — thank you!" }, 201);
  } catch (error) {
    const message = error instanceof Error ? error.message.toLowerCase() : "";
    if (message.includes("unique") || message.includes("constraint")) {
      return json({ message: "This email is already on the waitlist." }, 409);
    }
    console.error("Waitlist submission failed");
    return json({ message: "We couldn’t join you right now. Please try again." }, 500);
  }
};

export function serveWaitlist(request, env) {
  if (request.method !== "POST") return new Response(null, {status:405,headers:{Allow:"POST","Cache-Control":"no-store"}});
  return onRequestPost({request,env});
}
