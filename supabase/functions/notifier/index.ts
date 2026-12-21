// Envoie une notification (Web Push) aux appareils du responsable.
// Appelée uniquement par la base (trigger docs_notifier), qui fournit les clés et les abonnements.
import webpush from "npm:web-push@3.6.7";

Deno.serve(async (req) => {
  const b = await req.json().catch(() => ({}));
  if (!b.vapid_public || !b.vapid_private || !Array.isArray(b.abos)) return new Response("refuse", { status: 400 });
  webpush.setVapidDetails("https://planning.cafedelahalle.fr", b.vapid_public, b.vapid_private);
  const msg = JSON.stringify({ title: b.titre || "Planning", body: b.texte || "Nouvelle demande", url: b.url || "./?demandes" });
  const res: unknown[] = [];
  for (const abo of b.abos.slice(0, 40)) {
    try { await webpush.sendNotification(abo, msg, { TTL: 86400 }); res.push("ok"); }
    catch (e) { res.push((e as { statusCode?: number }).statusCode || String(e)); }
  }
  return Response.json({ res });
});
