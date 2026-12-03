import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  ArrowLeft,
  CalendarDays,
  User,
  MapPin,
  X,
  ShoppingBag,
  CheckCircle,
  Copy,
  Check,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Calendar } from "@/components/ui/calendar";
import { getCalendarClassNames } from "@/components/shared/calendarClassNames";
import { AccessPaidCheckout } from "@/components/shared/AccessPaidCheckout";
import { formatPYG } from "@/lib/format";
import { useCart } from "@/context/CartContext";
import { useToast } from "@/hooks/use-toast";
import { createOrder, type Order, type OrderItemPayload } from "@/lib/orders";
import { isUuidLike, type CartItem } from "@/lib/types";
import { getFreePassAvailability, isOpenOnWeekdayFromOpeningHours } from "@/lib/locals";
import { useLocalOpeningHoursBySlug } from "@/hooks/useLocalOpeningHoursBySlug";
import {
  AccessBancardSingleBuyError,
  createAccessBancardSingleBuy,
  getAccessBancardSingleBuyErrorMessage,
  type AccessBancardSingleBuySuccess,
} from "@/lib/accessPayments";
import { es } from "date-fns/locale";

interface CheckoutBaseProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  venue?: string;
}

const ASUNCION_TZ = "America/Asuncion";
const windowFormatter = new Intl.DateTimeFormat("es-PY", {
  timeZone: ASUNCION_TZ, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
const NIGHT_CUTOFF_HOUR = 6;

type PaidCheckoutState = Pick<
  AccessBancardSingleBuySuccess,
  "public_ref" | "process_id" | "iframe"
>;

const pad2 = (value: number): string => value.toString().padStart(2, "0");

const parseIsoDate = (iso: string): Date | null => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [year, month, day] = iso.split("-").map(Number);
  const utcDate = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));

  if (
    utcDate.getUTCFullYear() !== year ||
    utcDate.getUTCMonth() + 1 !== month ||
    utcDate.getUTCDate() !== day
  ) {
    return null;
  }

  return utcDate;
};

const dateToIsoFromLocal = (date: Date): string =>
  `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;

const isoFromUtcDate = (date: Date): string =>
  `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;

const addDaysToIso = (iso: string, days: number): string => {
  const parsed = parseIsoDate(iso);
  if (!parsed) return iso;
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return isoFromUtcDate(parsed);
};

const getAsuncionDateParts = (date: Date): { iso: string; hour: number } => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: ASUNCION_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const year = parts.find((part) => part.type === "year")?.value ?? "1970";
  const month = parts.find((part) => part.type === "month")?.value ?? "01";
  const day = parts.find((part) => part.type === "day")?.value ?? "01";
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? "0");

  return { iso: `${year}-${month}-${day}`, hour };
};

const getAsuncionOperationalDayIso = (): string => {
  const { iso, hour } = getAsuncionDateParts(new Date());
  if (!Number.isFinite(hour) || hour >= NIGHT_CUTOFF_HOUR) return iso;
  return addDaysToIso(iso, -1);
};

const isIsoWithinRange = (iso: string, minIso: string, maxIso: string): boolean =>
  iso >= minIso && iso <= maxIso;

function canScrollCheckoutContainer(container: HTMLDivElement, deltaY: number) {
  if (container.scrollHeight <= container.clientHeight) {
    return false;
  }

  if (deltaY < 0) {
    return container.scrollTop > 0;
  }

  if (deltaY > 0) {
    return container.scrollTop + container.clientHeight < container.scrollHeight - 1;
  }

  return true;
}

const isTicketCartItem = (item: CartItem): boolean =>
  item.kind === "ticket" || item.type === "ticket";

const isPaidTicketCartItem = (item: CartItem): boolean =>
  isTicketCartItem(item) && typeof item.price === "number" && item.price > 0;

const isFreeTicketCartItem = (item: CartItem): boolean =>
  isTicketCartItem(item) && typeof item.price === "number" && item.price <= 0;

const generateAccessBancardIdempotencyKey = (): string =>
  `b2c-access-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

const isValidBuyerEmail = (value: string): boolean =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

const CheckoutBase = ({ isOpen, onClose, title = "Finalizar Compra", venue }: CheckoutBaseProps) => {
  const location = useLocation();
  const { state: cartState, clearCart, removeFromCart } = useCart();
  const { toast } = useToast();
  const modalViewportRef = useRef<HTMLDivElement | null>(null);
  const modalScrollContainerRef = useRef<HTMLDivElement | null>(null);
  const scrollLockSnapshotRef = useRef<{
    scrollY: number;
    bodyOverflow: string;
    bodyPosition: string;
    bodyTop: string;
    bodyLeft: string;
    bodyRight: string;
    bodyWidth: string;
    bodyPaddingRight: string;
    htmlOverflow: string;
  } | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const [formData, setFormData] = useState({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    cedula: ""
  });

  const [isProcessing, setIsProcessing] = useState(false);
  const submittingFreePass = useRef(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [orderCreated, setOrderCreated] = useState<Order | null>(null);
  const [paidCheckout, setPaidCheckout] = useState<PaidCheckoutState | null>(null);
  const [copied, setCopied] = useState(false);
  const hasOrderCreatedView = Boolean(orderCreated);
  const hasPaidCheckoutView = Boolean(paidCheckout);

  const operationalDayIso = useMemo(() => getAsuncionOperationalDayIso(), []);
  const maxSelectableIso = useMemo(
    () => addDaysToIso(operationalDayIso, 30),
    [operationalDayIso]
  );
  const [selectedDate, setSelectedDate] = useState(operationalDayIso);
  const [hasCalendarInteraction, setHasCalendarInteraction] = useState(false);

  const selectedDateAsDate = useMemo(() => parseIsoDate(selectedDate), [selectedDate]);
  const minSelectableDate = useMemo(
    () => parseIsoDate(operationalDayIso),
    [operationalDayIso]
  );
  const maxSelectableDate = useMemo(() => parseIsoDate(maxSelectableIso), [maxSelectableIso]);
  const hasTicketItems = useMemo(
    () => cartState.items.some((item) => item.kind === "ticket" || item.type === "ticket"),
    [cartState.items]
  );
  const freePassClub = cartState.items.length > 0 && cartState.items.every(isFreeTicketCartItem)
    ? cartState.items[0].localId : undefined;
  const availability = useQuery({
    queryKey: ["free-pass-night", freePassClub, selectedDate],
    enabled: Boolean(isOpen && freePassClub && selectedDate),
    queryFn: ({ signal }) => getFreePassAvailability(freePassClub!, selectedDate, signal),
    retry: false,
  });
  const night = availability.data;
  const localSlug = useMemo(() => {
    const segments = location.pathname.split("/").filter(Boolean);
    if (segments.length < 2) return null;
    const [entity, slug] = segments;
    if ((entity === "club" || entity === "bar") && slug) return slug;
    return null;
  }, [location.pathname]);
  const { openingHours: localOpeningHours } = useLocalOpeningHoursBySlug(
    localSlug,
    isOpen && hasTicketItems
  );
  const disabledByOpeningHours = useMemo(() => {
    if (!hasTicketItems || localOpeningHours == null) {
      return (date: Date) => false;
    }
    return (date: Date) => isOpenOnWeekdayFromOpeningHours(localOpeningHours, date) === false;
  }, [hasTicketItems, localOpeningHours]);

  const selectedDateDisplay = useMemo(() => {
    const parsed = parseIsoDate(selectedDate);
    if (!parsed) return "Sin fecha seleccionada";
    return new Intl.DateTimeFormat("es-PY", {
      timeZone: ASUNCION_TZ,
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(parsed);
  }, [selectedDate]);
  const cutoffDateDisplay = useMemo(() => {
    const cutoffIso = addDaysToIso(selectedDate, 1);
    const parsed = parseIsoDate(cutoffIso);
    if (!parsed) return selectedDateDisplay;
    return new Intl.DateTimeFormat("es-PY", {
      timeZone: ASUNCION_TZ,
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(parsed);
  }, [selectedDate, selectedDateDisplay]);

  useEffect(() => {
    if (!isOpen || typeof window === "undefined") {
      return;
    }

    const body = document.body;
    const html = document.documentElement;
    const scrollY = window.scrollY;
    const scrollbarWidth = Math.max(0, window.innerWidth - html.clientWidth);

    scrollLockSnapshotRef.current = {
      scrollY,
      bodyOverflow: body.style.overflow,
      bodyPosition: body.style.position,
      bodyTop: body.style.top,
      bodyLeft: body.style.left,
      bodyRight: body.style.right,
      bodyWidth: body.style.width,
      bodyPaddingRight: body.style.paddingRight,
      htmlOverflow: html.style.overflow,
    };

    body.style.overflow = "hidden";
    body.style.position = "fixed";
    body.style.top = `-${scrollY}px`;
    body.style.left = "0";
    body.style.right = "0";
    body.style.width = "100%";
    if (scrollbarWidth > 0) {
      body.style.paddingRight = `${scrollbarWidth}px`;
    }
    html.style.overflow = "hidden";

    return () => {
      const snapshot = scrollLockSnapshotRef.current;
      if (!snapshot) {
        return;
      }

      body.style.overflow = snapshot.bodyOverflow;
      body.style.position = snapshot.bodyPosition;
      body.style.top = snapshot.bodyTop;
      body.style.left = snapshot.bodyLeft;
      body.style.right = snapshot.bodyRight;
      body.style.width = snapshot.bodyWidth;
      body.style.paddingRight = snapshot.bodyPaddingRight;
      html.style.overflow = snapshot.htmlOverflow;

      window.scrollTo({ top: snapshot.scrollY, behavior: "auto" });
      scrollLockSnapshotRef.current = null;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const viewport = modalViewportRef.current;
    if (!viewport) {
      return;
    }

    const getScrollContainer = () => modalScrollContainerRef.current;

    const eventCameFromScrollContainer = (target: EventTarget | null) => {
      const container = getScrollContainer();
      return container && target instanceof Node ? container.contains(target) : false;
    };

    const handleWheel = (event: WheelEvent) => {
      const container = getScrollContainer();
      if (!container) {
        event.preventDefault();
        return;
      }

      if (!eventCameFromScrollContainer(event.target)) {
        event.preventDefault();
        return;
      }

      if (!canScrollCheckoutContainer(container, event.deltaY)) {
        event.preventDefault();
      }
    };

    const handleTouchStart = (event: TouchEvent) => {
      touchStartYRef.current = event.touches[0]?.clientY ?? null;
    };

    const handleTouchMove = (event: TouchEvent) => {
      const container = getScrollContainer();
      const nextTouchY = event.touches[0]?.clientY ?? null;
      const previousTouchY = touchStartYRef.current;
      touchStartYRef.current = nextTouchY;

      if (!container) {
        event.preventDefault();
        return;
      }

      if (!eventCameFromScrollContainer(event.target)) {
        event.preventDefault();
        return;
      }

      if (nextTouchY === null || previousTouchY === null) {
        return;
      }

      const deltaY = previousTouchY - nextTouchY;
      if (!canScrollCheckoutContainer(container, deltaY)) {
        event.preventDefault();
      }
    };

    viewport.addEventListener("wheel", handleWheel, {
      passive: false,
      capture: true,
    });
    viewport.addEventListener("touchstart", handleTouchStart, {
      passive: true,
      capture: true,
    });
    viewport.addEventListener("touchmove", handleTouchMove, {
      passive: false,
      capture: true,
    });

    return () => {
      viewport.removeEventListener("wheel", handleWheel, true);
      viewport.removeEventListener("touchstart", handleTouchStart, true);
      viewport.removeEventListener("touchmove", handleTouchMove, true);
      touchStartYRef.current = null;
    };
  }, [isOpen, hasOrderCreatedView, hasPaidCheckoutView]);

  const handleInputChange = (field: string, value: string) => {
    setFormData(prev => ({
      ...prev,
      [field]: value
    }));
  };

  const handleRemoveItem = (index: number) => {
    removeFromCart(index);
    toast({
      title: "Item eliminado",
      description: "El item fue removido del carrito",
    });
  };

  const copyToken = (token: string) => {
    navigator.clipboard.writeText(token);
    setCopied(true);
    toast({ title: "Token copiado", description: "El código fue copiado al portapapeles" });
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isProcessing || submittingFreePass.current) return;
    
    if (!acceptedTerms) {
      toast({
        title: "Error",
        description: "Debes aceptar los términos y condiciones para continuar",
        variant: "destructive",
      });
      return;
    }

    if (
      !formData.firstName.trim() ||
      !formData.lastName.trim() ||
      !formData.email.trim() ||
      !formData.phone.trim() ||
      !formData.cedula.trim()
    ) {
      toast({
        title: "Error",
        description: "Completá todos los datos del comprador para continuar.",
        variant: "destructive",
      });
      return;
    }

    if (!isValidBuyerEmail(formData.email)) {
      toast({
        title: "Error",
        description: "Ingresá un email válido para recibir tus entradas.",
        variant: "destructive",
      });
      return;
    }

    // Bloquear si hay items inválidos (legacy sin UUID)
    if (cartState.hasInvalidItems) {
      toast({
        title: "Error",
        description: "Tu carrito tiene items desactualizados. Vacía el carrito y vuelve a seleccionar tus entradas.",
        variant: "destructive",
      });
      return;
    }

    // Validar que haya items
    if (cartState.items.length === 0) {
      toast({
        title: "Error",
        description: "El carrito está vacío",
        variant: "destructive",
      });
      return;
    }

    // Obtener localId del primer item
    const firstItem = cartState.items[0];
    if (!firstItem.localId) {
      toast({
        title: "Error",
        description: "No se pudo identificar el local. Por favor, vuelve a seleccionar tu entrada.",
        variant: "destructive",
      });
      return;
    }

    const ticketItems = cartState.items.filter(
      (item) => isTicketCartItem(item)
    );
    const hasTicketItems = ticketItems.length > 0;
    const paidTicketItems = ticketItems.filter(isPaidTicketCartItem);
    const freeTicketItems = ticketItems.filter(isFreeTicketCartItem);
    const nonTicketItems = cartState.items.filter((item) => !isTicketCartItem(item));
    const isPaidCheckout = paidTicketItems.length > 0;

    if (isPaidCheckout && (freeTicketItems.length > 0 || nonTicketItems.length > 0)) {
      toast({
        title: "Error",
        description: "Elegí entradas gratuitas o pagas por separado para continuar.",
        variant: "destructive",
      });
      return;
    }

    if (!isPaidCheckout && cartState.total !== 0) {
      toast({
        title: "Error",
        description: "Este checkout solo procesa Free Pass o entradas pagas por Bancard.",
        variant: "destructive",
      });
      return;
    }

    if (hasTicketItems) {
      if (!selectedDate) {
        toast({
          title: "Error",
          description: "Debes seleccionar una fecha para continuar.",
          variant: "destructive",
        });
        return;
      }

      const parsedSelectedDate = parseIsoDate(selectedDate);
      if (
        !parsedSelectedDate ||
        !isIsoWithinRange(selectedDate, operationalDayIso, maxSelectableIso)
      ) {
        toast({
          title: "Error",
          description: "La fecha seleccionada está fuera del rango permitido.",
          variant: "destructive",
        });
        return;
      }
    }

    const invalidPaidAccessTickets = paidTicketItems.filter(
      (item) => !item.access_ticket_type_id || !isUuidLike(item.access_ticket_type_id)
    );
    if (invalidPaidAccessTickets.length > 0) {
      toast({
        title: "Error",
        description: "Esta entrada todavía no está disponible para compra online.",
        variant: "destructive",
      });
      return;
    }

    const invalidFreeTicketIds = freeTicketItems.filter(
      (item) => !item.ticket_type_id || !isUuidLike(item.ticket_type_id)
    );
    if (invalidFreeTicketIds.length > 0) {
      toast({
        title: "Error",
        description: "Algunos tickets no tienen ID válido. Por favor, vuelve a seleccionar tus entradas.",
        variant: "destructive",
      });
      return;
    }

    // Validación 2: todos los items deben tener quantity > 0
    const invalidQty = ticketItems.filter(
      (item) => typeof item.quantity !== "number" || item.quantity <= 0
    );
    if (invalidQty.length > 0) {
      toast({
        title: "Error",
        description: "Algunos items tienen cantidad inválida.",
        variant: "destructive",
      });
      return;
    }

    // Validación 3: todos los items deben tener price como número
    const invalidPrice = ticketItems.filter(
      (item) => typeof item.price !== "number"
    );
    if (invalidPrice.length > 0) {
      toast({
        title: "Error",
        description: "Algunos items tienen precio inválido.",
        variant: "destructive",
      });
      return;
    }
    
    if (!isPaidCheckout && (freeTicketItems.length !== 1 || freeTicketItems[0].quantity !== 1 || nonTicketItems.length > 0)) {
      toast({ title: "El Free Pass es individual", description: "Seleccioná una sola entrada.", variant: "destructive" });
      return;
    }
    submittingFreePass.current = !isPaidCheckout;
    setIsProcessing(true);
    
    try {
      if (isPaidCheckout) {
        const checkout = await createAccessBancardSingleBuy({
          source_type: "local",
          local_id: firstItem.localId,
          event_id: null,
          access_date: selectedDate,
          buyer: {
            name: formData.firstName.trim(),
            last_name: formData.lastName.trim(),
            email: formData.email.trim(),
            phone: formData.phone.trim(),
            document: formData.cedula.trim(),
          },
          items: paidTicketItems.map((item) => ({
            access_ticket_type_id: item.access_ticket_type_id!,
            quantity: Number(item.quantity),
          })),
          idempotency_key: generateAccessBancardIdempotencyKey(),
        });

        setPaidCheckout({
          public_ref: checkout.public_ref,
          process_id: checkout.process_id,
          iframe: checkout.iframe,
        });
        clearCart();
        toast({
          title: "Checkout iniciado",
          description: "Completá el pago en Bancard para confirmar tus entradas.",
        });
        return;
      }

      // Construir items con formato del contrato legacy: { ticket_type_id, quantity }
      const orderItems: OrderItemPayload[] = ticketItems.map((item) => ({
        ticket_type_id: item.ticket_type_id!,
        quantity: Number(item.quantity),
      }));

      if (orderItems.length === 0) {
        toast({
          title: "Error",
          description: "No hay entradas válidas en el carrito.",
          variant: "destructive",
        });
        return;
      }

      const order = await createOrder({
        local_id: firstItem.localId,
        quantity: 1,
        total_amount: cartState.total,
        currency: "PYG",
        payment_method: "free_pass",
        intended_date: selectedDate,
        customer_email: formData.email.trim(),
        customer_name: formData.firstName.trim(),
        customer_last_name: formData.lastName.trim(),
        customer_phone: formData.phone.trim(),
        customer_document: formData.cedula.trim(),
        items: orderItems, // Siempre enviar items (ya validados)
      });

      setOrderCreated(order);
      clearCart();
      
      toast({
        title: "¡Listo!",
        description: "Tu Free Pass está listo.",
      });
    } catch (err) {
      const description =
        err instanceof AccessBancardSingleBuyError
          ? getAccessBancardSingleBuyErrorMessage(err.code)
          : err instanceof Error
            ? err.message
            : "No se pudo completar la compra";

      toast({
        title: "Error",
        description,
        variant: "destructive",
      });
    } finally {
      submittingFreePass.current = false;
      setIsProcessing(false);
    }
  };

  if (!isOpen) return null;

  if (paidCheckout) {
    return (
      <AccessPaidCheckout
        publicRef={paidCheckout.public_ref}
        processId={paidCheckout.iframe.process_id || paidCheckout.process_id}
        onClose={() => {
          setPaidCheckout(null);
          onClose();
        }}
      />
    );
  }

  // Vista de confirmación después de compra exitosa
  if (orderCreated) {
    return (
      <div
        ref={modalViewportRef}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overscroll-none"
      >
        <div
          ref={modalScrollContainerRef}
          className="bg-background max-w-md w-full max-h-[90vh] overflow-y-auto overscroll-contain rounded-lg shadow-lg"
        >
          <div className="p-6 space-y-6 text-center">
            <CheckCircle className="h-16 w-16 mx-auto text-green-500" />
            <h2 className="text-2xl font-bold text-foreground">Tu Free Pass está listo</h2>
            <p className="text-muted-foreground">
              Guardá este QR o código para ingresar.
            </p>
            
            {/* QR Code */}
            <div className="bg-white p-6 rounded-lg inline-block mx-auto">
              <QRCodeSVG value={orderCreated.checkin_token} size={200} level="M" />
            </div>
            
            {/* Token con botón copiar */}
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">Tu código de entrada:</p>
              <div className="flex items-center gap-2 justify-center">
                <code className="flex-1 max-w-xs p-2 bg-muted rounded text-xs break-all font-mono text-left">
                  {orderCreated.checkin_token}
                </code>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => copyToken(orderCreated.checkin_token)}
                >
                  {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                </Button>
              </div>
            </div>
            
            <div className="flex gap-3 justify-center pt-4">
              <Button variant="outline" onClick={() => { setOrderCreated(null); onClose(); }}>
                Cerrar
              </Button>
              <Button asChild>
                <Link to="/">Volver al inicio</Link>
              </Button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={modalViewportRef}
      className="fixed inset-0 z-50 flex items-center justify-center overflow-x-hidden bg-black/70 p-3 sm:p-4 overscroll-none"
    >
      <div
        ref={modalScrollContainerRef}
        className="max-h-[95vh] w-full max-w-6xl overflow-x-hidden overflow-y-auto overscroll-contain rounded-2xl border border-white/10 bg-[#101010] text-white shadow-2xl"
      >
        <div className="min-w-0 space-y-6 p-4 sm:p-6 lg:p-8">
          <div className="grid grid-cols-[auto_1fr] items-center gap-3 sm:gap-4">
            <Button
              variant="ghost"
              size="sm"
              onClick={onClose}
              className="justify-start px-2 text-white/80 hover:bg-white/10 hover:text-white"
            >
              <ArrowLeft className="mr-2 h-4 w-4" />
              Volver
            </Button>
            <h2 className="pl-1 text-left text-2xl font-bold leading-tight text-white sm:pl-2 sm:text-3xl">{title}</h2>
          </div>

          <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1fr)_340px] xl:gap-6">
            {/* Order Summary */}
            <div className="min-w-0 xl:order-2">
              <Card className="sticky top-4 border border-white/10 bg-[#171717]">
                <CardHeader className="border-b border-white/10 bg-white/[0.03]">
                  <CardTitle className="flex items-center gap-2 text-lg text-white sm:text-xl">
                    <ShoppingBag className="h-5 w-5 text-white/80" />
                    Resumen del Pedido
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4 pt-6">
                  {venue && (
                    <>
                      <div className="flex items-center gap-3 rounded-lg border border-white/10 bg-[#111111] p-3">
                        <MapPin className="h-5 w-5 flex-shrink-0 text-white/75" />
                        <div>
                          <p className="font-semibold text-white">{venue}</p>
                          <p className="text-xs text-white/55">Local</p>
                        </div>
                      </div>
                      <Separator className="bg-white/10" />
                    </>
                  )}

                  {cartState.hasInvalidItems && (
                    <div className="space-y-3 rounded-lg border border-destructive/40 bg-destructive/10 p-4">
                      <p className="text-sm font-medium text-destructive">
                        Tu carrito tiene items desactualizados que no se pueden procesar.
                      </p>
                      <p className="text-xs text-white/70">
                        Por favor, vacía el carrito y vuelve a seleccionar tus entradas.
                      </p>
                      <Button
                        variant="destructive"
                        size="sm"
                        onClick={() => {
                          clearCart();
                          toast({
                            title: "Carrito vaciado",
                            description: "Ahora puedes seleccionar nuevas entradas.",
                          });
                        }}
                      >
                        Vaciar carrito
                      </Button>
                    </div>
                  )}

                  {cartState.items.length === 0 ? (
                    <div className="py-8 text-center">
                      <ShoppingBag className="mx-auto mb-2 h-12 w-12 text-white/45" />
                      <p className="text-sm text-white/55">No hay items en el carrito</p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {cartState.items.map((item, index) => {
                        const displayDate = item.type === "ticket" ? selectedDate : item.date;

                        return (
                          <div
                            key={`${item.type}-${item.id}-${index}`}
                            className={`group relative rounded-lg border p-3 transition-colors ${
                              item._invalid
                                ? "border-destructive/50 bg-destructive/5"
                                : "border-white/10 bg-[#121212] hover:bg-[#1c1c1c]"
                            }`}
                          >
                            <Button
                              variant="ghost"
                              size="icon"
                              className="absolute right-1 top-1 h-6 w-6 rounded-full bg-destructive text-destructive-foreground opacity-0 transition-opacity hover:bg-destructive/90 group-hover:opacity-100"
                              onClick={() => handleRemoveItem(index)}
                            >
                              <X className="h-3 w-3" />
                            </Button>

                            <div className="flex items-start justify-between gap-3">
                              <div className="flex-1 space-y-1.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <p className="text-sm font-semibold text-white">{item.name}</p>
                                  {item.type === "table" && (
                                    <Badge variant="secondary" className="text-xs">
                                      Mesa
                                    </Badge>
                                  )}
                                  {item.type === "ticket" && (
                                    <Badge className="bg-white text-xs text-[#0f131b] hover:bg-white">Entrada</Badge>
                                  )}
                                  {item._invalid && (
                                    <Badge variant="destructive" className="text-xs">
                                      Inválido
                                    </Badge>
                                  )}
                                </div>
                                <div className="flex flex-col gap-0.5 text-xs text-white/72">
                                  <span>Cantidad: {item.quantity}</span>
                                  {displayDate && <span>Fecha: {displayDate}</span>}
                                </div>
                              </div>
                              <div className="flex-shrink-0 text-right">
                                <p className="text-sm font-bold text-white">{formatPYG(item.totalPrice)}</p>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <Separator className="my-4 bg-white/10" />

                  <div className="flex items-center justify-between rounded-xl border-2 border-white/20 bg-white/[0.03] p-4">
                    <p className="text-base font-semibold text-white">Total</p>
                    <p className="text-4xl font-bold text-white sm:text-3xl">{formatPYG(cartState.total)}</p>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Checkout Form */}
            <div className="min-w-0 xl:order-1">
              <form onSubmit={handleSubmit} className="space-y-6">
                {/* Date Selection */}
                <Card className="border border-white/10 bg-[#171717]">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-white">
                      <CalendarDays className="h-5 w-5 text-white/80" />
                      Elegí tu fecha
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="mx-auto w-full max-w-[22rem] rounded-2xl border border-white/10 bg-[#131313] p-3 sm:max-w-[26rem] sm:p-4">
                      <Calendar
                        mode="single"
                        locale={es}
                        selected={selectedDateAsDate ?? undefined}
                        defaultMonth={selectedDateAsDate ?? minSelectableDate ?? undefined}
                        fromDate={minSelectableDate ?? undefined}
                        toDate={maxSelectableDate ?? undefined}
                        onSelect={(date) => {
                          if (!date) {
                            setSelectedDate("");
                            return;
                          }
                          setHasCalendarInteraction(true);
                          const nextIso = dateToIsoFromLocal(date);
                          if (isIsoWithinRange(nextIso, operationalDayIso, maxSelectableIso)) {
                            setSelectedDate(nextIso);
                          }
                        }}
                        disabled={(date) => {
                          const iso = dateToIsoFromLocal(date);
                          if (!isIsoWithinRange(iso, operationalDayIso, maxSelectableIso)) {
                            return true;
                          }
                          return disabledByOpeningHours(date);
                        }}
                        className="mx-auto w-full bg-transparent p-0"
                        components={{
                          IconLeft: () => <ChevronLeft className="h-4 w-4" />,
                          IconRight: () => <ChevronRight className="h-4 w-4" />,
                        }}
                        classNames={getCalendarClassNames({
                          hideInitialSelectedVisual: !hasCalendarInteraction,
                        })}
                      />
                    </div>

                    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs leading-tight text-white/70 sm:text-sm">
                      <p>
                        {freePassClub ? "Noche del Free Pass" : "Fecha de tu compra"}:{" "}
                        <span className="font-semibold text-white">{selectedDateDisplay}</span>
                      </p>
                      {freePassClub ? (
                        <div aria-live="polite" className="mt-1 space-y-1">
                          {night ? <>
                            <p>{!night.is_active ? "Free Pass desactivado." : night.remaining === null ? "Cupo ilimitado." :
                              night.remaining === 0 ? "Cupo agotado para esta noche." : `Disponibles para esta noche: ${night.remaining}.`}</p>
                            <p>Válido desde {windowFormatter.format(new Date(night.valid_from))} hasta antes de {windowFormatter.format(new Date(night.valid_to))} (Asunción).</p>
                          </> : <p>{availability.isError ? "La disponibilidad se confirmará al solicitar el pase." : "Consultando disponibilidad…"}</p>}
                        </div>
                      ) : (
                        <>
                          <p className="mt-1">
                            Esta fecha cuenta hasta:{" "}
                            <span className="font-semibold text-white">06:00 AM del {cutoffDateDisplay}</span>
                            {" "}(hora Asunción)
                          </p>
                          <p className="mt-1 text-[11px] text-white/55 sm:text-xs">
                            Después de esa hora, la entrada ya no es válida para el check-in.
                          </p>
                        </>
                      )}
                    </div>
                  </CardContent>
                </Card>

                {/* Personal Information */}
                <Card className="border border-white/10 bg-[#171717]">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-white">
                      <User className="h-5 w-5 text-white/80" />
                      Información Personal
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor="firstName" className="text-white/90">
                          Nombre *
                        </Label>
                        <Input
                          id="firstName"
                          value={formData.firstName}
                          onChange={(e) => handleInputChange("firstName", e.target.value)}
                          className="h-12 border-white/10 bg-[#111111] text-white placeholder:text-white/35"
                          required
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="lastName" className="text-white/90">
                          Apellido *
                        </Label>
                        <Input
                          id="lastName"
                          value={formData.lastName}
                          onChange={(e) => handleInputChange("lastName", e.target.value)}
                          className="h-12 border-white/10 bg-[#111111] text-white placeholder:text-white/35"
                          required
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="email" className="text-white/90">
                        Email *
                      </Label>
                      <Input
                        id="email"
                        type="email"
                        value={formData.email}
                        onChange={(e) => handleInputChange("email", e.target.value)}
                        className="h-12 border-white/10 bg-[#111111] text-white placeholder:text-white/35"
                        required
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="phone" className="text-white/90">
                        Teléfono *
                      </Label>
                      <Input
                        id="phone"
                        type="tel"
                        value={formData.phone}
                        onChange={(e) => handleInputChange("phone", e.target.value)}
                        className="h-12 border-white/10 bg-[#111111] text-white placeholder:text-white/35"
                        required
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="cedula" className="text-white/90">
                        Cédula *
                      </Label>
                      <Input
                        id="cedula"
                        value={formData.cedula}
                        onChange={(e) => handleInputChange("cedula", e.target.value)}
                        className="h-12 border-white/10 bg-[#111111] text-white placeholder:text-white/35"
                        required
                      />
                    </div>
                  </CardContent>
                </Card>

                {/* Terms and Conditions */}
                <Card className="border border-white/10 bg-[#171717]">
                  <CardContent className="pt-6">
                    <div className="flex items-start gap-3">
                      <Checkbox
                        id="terms"
                        checked={acceptedTerms}
                        onCheckedChange={(checked) => setAcceptedTerms(checked as boolean)}
                        className="mt-1 border-white/40 data-[state=checked]:border-white data-[state=checked]:bg-white data-[state=checked]:text-[#0f131b]"
                      />
                      <div className="space-y-1">
                        <label htmlFor="terms" className="cursor-pointer text-sm font-medium leading-none text-white">
                          Acepto los términos y condiciones *
                        </label>
                        <p className="text-xs text-white/70">
                          Al continuar, aceptas nuestros{" "}
                          <Link
                            to="/informacion/terminos-condiciones"
                            className="text-white/85 hover:text-white hover:underline"
                            target="_blank"
                          >
                            Términos y Condiciones
                          </Link>
                          {" "}y nuestra{" "}
                          <Link
                            to="/informacion/politica-privacidad"
                            className="text-white/85 hover:text-white hover:underline"
                            target="_blank"
                          >
                            Política de Privacidad
                          </Link>
                        </p>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                {/* Submit Button */}
                <Button
                  type="submit"
                  className="h-12 w-full rounded-lg bg-white/60 text-[#111827] hover:bg-white/80"
                  size="lg"
                  disabled={
                    isProcessing || cartState.items.length === 0 || !acceptedTerms || cartState.hasInvalidItems
                  }
                >
                  {isProcessing ? "Procesando..." : freePassClub ? "Solicitar Free Pass" : `Pagar ${formatPYG(cartState.total)}`}
                </Button>
              </form>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CheckoutBase;
