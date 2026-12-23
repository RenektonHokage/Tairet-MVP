import { MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { buildPublicWhatsAppUrl, buildWhatsAppContactMessage } from "@/lib/whatsapp";
import { measureWhatsApp } from "../prelaunch/analyticsRuntime";

export default function LocalWhatsAppContact({ number, venueName }: { number: string | null; venueName?: string }) {
  const href = buildPublicWhatsAppUrl(number, buildWhatsAppContactMessage(venueName));
  if (!href) return null;
  return (
    <Button asChild variant="outline">
      <a href={href} target="_blank" rel="noopener noreferrer" onClick={() => measureWhatsApp("profile_contact")}>
        <MessageCircle size={18} aria-hidden="true" /> Contactar por WhatsApp
      </a>
    </Button>
  );
}
