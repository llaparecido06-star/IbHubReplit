/** Server payloads also serve the web, whose direct-message URL is different. */
export function nativeNotificationDestination(data: Record<string, unknown>): string | null {
  if (data.type === "corporate_invitation") return "/corporate-invitations";
  const link = data.deepLink;
  if (typeof link !== "string" || !link.startsWith("/") || link.startsWith("//")) return null;
  const direct = link.match(/^\/mensagens\/([^/?#]+)$/);
  return direct ? `/chat/${direct[1]}` : link;
}
