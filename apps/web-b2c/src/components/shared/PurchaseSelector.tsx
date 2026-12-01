import { useState, type ReactNode } from "react";
import { Users, ChevronDown, Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { isUuidLike, type TicketType, type TableType, type PurchaseSelectorProps, type SelectedItem, type CartItem } from "@/lib/types";
import CheckoutBase from "@/components/shared/CheckoutBase";
import { formatPYG } from "@/lib/format";
import { useCart } from "@/context/CartContext";
import { useToast } from "@/hooks/use-toast";
import { trackWhatsappClick, type WhatsappClickMetadata } from "@/lib/api";
import { measureWhatsApp } from "../prelaunch/analyticsRuntime";
import {
  buildWhatsAppReservationMessage,
  buildWhatsAppUrl,
  hasWhatsAppNumber,
  resolveWhatsAppNumber,
} from "@/lib/whatsapp";

const MAX_PAID_TICKET_QUANTITY = 10;

const PurchaseSelector = ({
  tickets = [],
  tables = [],
  onCheckout,
  title = "Compra de Entradas y Mesas",
  subtitle = "Selecciona las opciones que deseas",
  mode = "both",
  contactInfo,
  localId,
  venueName,
  ticketInformation,
  tableInformation,
}: PurchaseSelectorProps & { ticketInformation?: ReactNode; tableInformation?: ReactNode }) => {
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [openCollapsibles, setOpenCollapsibles] = useState<Record<string, boolean>>({});
  const [showCheckout, setShowCheckout] = useState(false);
  const { addItem } = useCart();
  const { toast } = useToast();
  const updateQuantity = (itemId: string, change: number) => {
    setQuantities(prev => ({
      ...prev,
      [itemId]: Math.min(
        MAX_PAID_TICKET_QUANTITY,
        Math.max(0, (prev[itemId] || 0) + change)
      )
    }));
  };
  const toggleCollapsible = (itemId: string, open: boolean) => {
    setOpenCollapsibles(prev => ({
      ...prev,
      [itemId]: open
    }));
    // Removido el scroll automático que causaba el problema
  };
  const getTotalAmount = () => {
    return Object.entries(quantities).reduce((total, [itemId, quantity]) => {
      const ticket = tickets.find(t => t.id === itemId);
      const table = tables.find(t => t.id === itemId);
      const item = ticket || table;
      return total + (item?.price ?? 0) * quantity;
    }, 0);
  };
  const hasItems = Object.values(quantities).some(q => q > 0);
  const getSelectedItems = (): SelectedItem[] => {
    return Object.entries(quantities).filter(([_, quantity]) => quantity > 0).map(([itemId, quantity]) => {
      const ticket = tickets.find(t => t.id === itemId);
      const table = tables.find(t => t.id === itemId);
      return {
        item: ticket || table!,
        quantity,
        type: ticket ? 'ticket' : 'table'
      } as SelectedItem;
    });
  };
  const handleCheckout = () => {
    // Add items to cart
    const selectedItems = getSelectedItems();

    // Validar que todos los items tengan UUIDs válidos del catálogo
    const invalidItems = selectedItems.filter(({ item, type }) => {
      if (type === 'ticket') {
        const ticket = item as TicketType;
        if (ticket.price > 0) {
          return !ticket.access_ticket_type_id || !isUuidLike(ticket.access_ticket_type_id);
        }
        return !ticket.ticket_type_id || !isUuidLike(ticket.ticket_type_id);
      }
      if (type === 'table') {
        return item.price == null || !isUuidLike(item.id);
      }
      return false;
    });

    if (invalidItems.length > 0) {
      toast({
        title: "Error",
        description: "Catálogo no disponible. Por favor, intenta más tarde.",
        variant: "destructive",
      });
      return;
    }

    selectedItems.forEach(({
      item,
      quantity,
      type
    }) => {
      if (item.price == null) return;
      const isPaidAccessTicket = type === 'ticket' && item.price > 0;
      const ticket = type === 'ticket' ? (item as TicketType) : null;
      const cartItem: CartItem = {
        id: `${type}-${item.id}-${Date.now()}`, // ID compuesto interno
        kind: type as 'ticket' | 'table', // Tipo explícito para backend
        type: type as 'ticket' | 'table', // Legacy, mantener por compatibilidad
        name: item.name,
        venue: venueName || "Local",
        localId, // UUID del local para crear orders
        quantity,
        price: item.price,
        totalPrice: item.price * quantity,
        date: new Date().toISOString().split('T')[0],
        time: "21:00",
        // Setear UUID puro del catálogo según tipo
        ticket_type_id: type === 'ticket' && !isPaidAccessTicket ? ticket?.ticket_type_id : undefined,
        access_ticket_type_id: isPaidAccessTicket ? ticket?.access_ticket_type_id : undefined,
        table_type_id: type === 'table' ? item.id : undefined,
      };
      addItem(cartItem);
    });

    // Reset quantities
    setQuantities({});

    // Open unified checkout
    setShowCheckout(true);
  };

  // Seleccionar free pass (quantity = 1 fijo)
  const selectFreePass = (ticketId: string) => {
    setQuantities(prev => ({
      ...prev,
      [ticketId]: prev[ticketId] ? 0 : 1 // Toggle: si tiene 1, poner 0; si tiene 0, poner 1
    }));
  };
  return <section className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-foreground mb-2">{title}</h2>
        <p className="text-muted-foreground">{subtitle}</p>
      </div>

      <div className="space-y-6">
        {/* Tickets Section */}
        {tickets.length > 0 && (mode === "tickets" || mode === "both") && <div className="space-y-4">
            <h3 className="text-lg font-semibold text-foreground">Entradas</h3>
            <div className="grid gap-4">
              {tickets.map(ticket => <Card key={ticket.id} className="border border-border">
                  <CardHeader className="py-4 md:py-5">
                    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                      <div>
                        <CardTitle className="text-base sm:text-lg font-semibold">
                          {ticket.name}
                        </CardTitle>
                        {/* Description ya no se muestra como subtítulo fijo */}
                      </div>

                      <div className="flex flex-col gap-2 md:flex-row md:items-center md:gap-3 md:justify-end">
                        {ticket.price === 0 ? (
                          // Free pass: sin +/-, solo toggle
                          <>
                            <span className="text-base md:text-lg font-bold text-green-600">
                              FREE PASS
                            </span>
                            <Button 
                              variant={quantities[ticket.id] ? "default" : "outline"} 
                              size="sm" 
                              onClick={() => selectFreePass(ticket.id)}
                            >
                              {quantities[ticket.id] ? "Seleccionado ✓" : "Seleccionar"}
                            </Button>
                          </>
                        ) : (
                          // Ticket con precio: checkout pago Bancard
                          <>
                            <span className="text-base md:text-lg font-bold text-foreground">
                              {formatPYG(ticket.price)}
                            </span>
                            <div className="flex items-center gap-2">
                              <Button
                                variant="outline"
                                size="icon"
                                className="h-9 w-9"
                                disabled={!quantities[ticket.id]}
                                onClick={() => updateQuantity(ticket.id, -1)}
                                aria-label={`Quitar ${ticket.name}`}
                              >
                                <Minus className="h-4 w-4" />
                              </Button>
                              <span className="flex h-9 min-w-10 items-center justify-center rounded-md border border-border px-3 text-sm font-semibold">
                                {quantities[ticket.id] || 0}
                              </span>
                              <Button
                                variant="outline"
                                size="icon"
                                className="h-9 w-9"
                                disabled={(quantities[ticket.id] || 0) >= MAX_PAID_TICKET_QUANTITY}
                                onClick={() => updateQuantity(ticket.id, 1)}
                                aria-label={`Agregar ${ticket.name}`}
                              >
                                <Plus className="h-4 w-4" />
                              </Button>
                            </div>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Mostrar "Ver beneficios" solo si hay beneficios con contenido */}
                    {ticket.benefits && ticket.benefits.length > 0 && <Collapsible open={openCollapsibles[ticket.id]} onOpenChange={open => toggleCollapsible(ticket.id, open)}>
                        <CollapsibleTrigger asChild>
                          <div className="flex items-center gap-2 cursor-pointer mt-2">
                            <span className="text-sm text-muted-foreground">Ver beneficios</span>
                            <ChevronDown className={`h-4 w-4 transition-transform ${openCollapsibles[ticket.id] ? 'rotate-180' : ''}`} />
                          </div>
                        </CollapsibleTrigger>
                        <CollapsibleContent className="pt-3" id={`item-details-${ticket.id}`}>
                          <ul className="list-disc pl-5 space-y-1">
                            {ticket.benefits.map((benefit, index) => (
                              <li key={index} className="text-sm text-muted-foreground">
                                {benefit}
                              </li>
                            ))}
                          </ul>
                        </CollapsibleContent>
                      </Collapsible>}
                  </CardHeader>
                </Card>)}
              {ticketInformation}
            </div>
          </div>}

        {/* Tables Section */}
        {tables.length > 0 && (mode === "tables" || mode === "both") && <div className="space-y-4">
            <h3 className="text-lg font-semibold text-foreground">Mesas</h3>
            <div className="grid gap-4">
              {tables.map(table => <Card key={table.id} className="border border-border">
                  <CardHeader className="py-4 md:py-5">
                    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                      <div className="flex items-center gap-2">
                        <CardTitle className="text-base sm:text-lg font-semibold">
                          {table.name}
                        </CardTitle>
                        {table.capacity != null && <div className="flex items-center gap-1 text-sm text-muted-foreground">
                          <Users className="h-4 w-4" />
                          {table.capacity}
                        </div>}
                      </div>

                      <div className="flex flex-col gap-2 md:flex-row md:items-center md:gap-3 md:justify-end">
                        {table.price !== undefined && (
                          <span className="text-base md:text-lg font-bold text-foreground">
                            {table.price.toLocaleString("es-PY")} Gs
                          </span>
                        )}
                        <Button 
                          size="lg" 
                          disabled={!hasWhatsAppNumber(contactInfo)}
                          onClick={() => {
                            const destinationPhone = resolveWhatsAppNumber(contactInfo);
                            if (!destinationPhone) return;

                            // Tracking fire-and-forget: no bloquear navegación
                            if (localId && contactInfo) {
                              // Construir metadata de mesa para analytics
                              const tableMetadata: WhatsappClickMetadata = {
                                table_name: table.name,
                              };
                              // Solo enviar table_type_id si parece UUID válido
                              if (isUuidLike(table.id)) {
                                tableMetadata.table_type_id = table.id;
                              }
                              // Solo enviar precio si existe
                              if (table.price != null && !isNaN(Number(table.price))) {
                                tableMetadata.table_price = Number(table.price);
                              }

                              void trackWhatsappClick(
                                localId, 
                                destinationPhone,
                                "club_table_reservation",
                                tableMetadata
                              );
                            }
                            const message = buildWhatsAppReservationMessage({
                              venueType: "club",
                              venueName: venueName || "el club",
                              tableType: table.name,
                            });
                            const url = buildWhatsAppUrl(destinationPhone, message);
                            if (!url) return;
                            measureWhatsApp("club_table");
                            window.open(url, "_blank", "noopener,noreferrer");
                          }} 
                          className="w-full md:w-auto mt-2"
                        >
                          Reservar
                        </Button>
                      </div>
                    </div>

                    {/* Mostrar "Ver beneficios" solo si hay benefits o drinks con contenido */}
                    {((table.benefits && table.benefits.length > 0) || (table.drinks && table.drinks.length > 0)) && <Collapsible open={openCollapsibles[table.id]} onOpenChange={open => toggleCollapsible(table.id, open)}>
                        <CollapsibleTrigger asChild>
                          <div className="flex items-center gap-2 cursor-pointer mt-2">
                            <span className="text-sm text-muted-foreground">Ver beneficios</span>
                            <ChevronDown className={`h-4 w-4 transition-transform ${openCollapsibles[table.id] ? 'rotate-180' : ''}`} />
                          </div>
                        </CollapsibleTrigger>
                        <CollapsibleContent className="pt-3" id={`item-details-${table.id}`}>
                          <ul className="list-disc pl-5 space-y-1">
                            {table.benefits?.map((benefit, index) => (
                              <li key={`benefit-${index}`} className="text-sm text-muted-foreground">
                                {benefit}
                              </li>
                            ))}
                            {table.drinks?.map((drink, index) => (
                              <li key={`drink-${index}`} className="text-sm text-muted-foreground">
                                {drink}
                              </li>
                            ))}
                          </ul>
                        </CollapsibleContent>
                      </Collapsible>}
                  </CardHeader>
                </Card>)}
              {tableInformation}
            </div>
          </div>}
      </div>

      {hasItems && <div data-purchase-summary className="fixed bottom-4 left-4 right-4 bg-card border border-border rounded-lg p-4 shadow-lg z-40">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-sm text-muted-foreground">Total de tu compra</div>
              <div className="text-lg font-bold text-foreground">
                {formatPYG(getTotalAmount())}
              </div>
            </div>
            <Button onClick={handleCheckout}>
              Proceder al pago
            </Button>
          </div>
        </div>}

      {/* Unified Checkout Modal */}
      <CheckoutBase
        isOpen={showCheckout}
        onClose={() => setShowCheckout(false)}
        title="Finalizar Compra"
        venue={venueName}
      />
    </section>;
};
export default PurchaseSelector;
