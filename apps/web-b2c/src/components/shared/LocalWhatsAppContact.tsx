import { MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { buildWhatsAppUrl } from "@/lib/whatsapp";

export default function LocalWhatsAppContact({ number }: { number: string | null }) {
  if (!number || !/^\+?[1-9]\d{7,14}$/.test(number)) return null;
  return (
    <Button asChild variant="outline">
      <a href={buildWhatsAppUrl(number, "")} target="_blank" rel="noopener noreferrer">
        <MessageCircle size={18} aria-hidden="true" /> Contactar por WhatsApp
      </a>
    </Button>
  );
}
