import { getFreePassNight, validFreePassDate } from "../services/clubFreePass";
import { Router } from "express";
import { z } from "zod";
import { supabase } from "../services/supabase";
import {
  applyDailyOverride,
  computeOperationalDate,
  getTodayHoursDisplay,
  isOpenOnOperationalDate,
  normalizeLegacyHours,
  type OpeningHoursV1,
  validateOpeningHoursV1,
} from "../services/openingHours";
import { evaluateReservationSchedule } from "../services/barReservationSchedule";
import { logger } from "../utils/logger";
import { allowsCommercialTools, NOT_HIDDEN_FROM_CATALOG, PUBLIC_LOCAL_FILTER, REVIEWABLE_LOCAL_FILTER } from "../services/localPublication";

export const publicRouter = Router();

// Schema para validar slug
const slugSchema = z.string().min(1).max(100).regex(/^[a-z0-9-]+$/);

// Schema para validar parámetros de listado
const listLocalsQuerySchema = z.object({
  type: z.enum(["bar", "club"]).optional(),
  discovery: z.literal("1").optional(),
  limit: z.coerce.number().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

function resolveTodayScheduleState(
  rawOpeningHours: unknown,
  operationalDate: string,
  dailyIsOpen: boolean | undefined,
): { openingHours: OpeningHoursV1 | null; isOpenToday: boolean | null; todayHours: string | null } {
  const openingHoursValidation =
    rawOpeningHours && typeof rawOpeningHours === "object"
      ? validateOpeningHoursV1(rawOpeningHours)
      : null;
  const openingHours = openingHoursValidation?.ok ? openingHoursValidation.value : null;
  const baseIsOpenToday = isOpenOnOperationalDate(openingHours, operationalDate);
  const baseTodayHours = getTodayHoursDisplay(openingHours, operationalDate);
  const { isOpenToday, todayHours } = applyDailyOverride(baseIsOpenToday, baseTodayHours, dailyIsOpen);

  return { openingHours, isOpenToday, todayHours };
}

// Five bounded counts per venue give an exact average without transferring comments
// or individual ratings. Keep the same publication and review gates as GET /reviews.
async function discoveryRatings(ids: string[]) {
  const ratings = new Map<string, number>();
  if (!ids.length) return ratings;
  const { data, error } = await supabase.from("locals")
    .select("id,one:reviews(count),two:reviews(count),three:reviews(count),four:reviews(count),five:reviews(count)")
    .in("id", ids).or(PUBLIC_LOCAL_FILTER).match(NOT_HIDDEN_FROM_CATALOG).or(REVIEWABLE_LOCAL_FILTER)
    .eq("one.rating", 1).eq("two.rating", 2).eq("three.rating", 3).eq("four.rating", 4).eq("five.rating", 5);
  if (error) {
    logger.warn("Discovery ratings unavailable", { error: error.message });
    return ratings;
  }
  for (const row of data ?? []) {
    const counts = [row.one, row.two, row.three, row.four, row.five].map(group => group[0]?.count ?? 0);
    const total = counts.reduce((n, count) => n + count, 0);
    if (total) ratings.set(row.id, Number((counts.reduce((n, count, index) => n + count * (index + 1), 0) / total).toFixed(1)));
  }
  return ratings;
}

// Only the dates of ranges that contain the current instant can open a venue.
async function discoveryOverrides(ids: string[], dates: string[]) {
  const result = new Map<string, boolean>();
  if (!ids.length) return result;
  const { data, error } = await supabase.from("local_daily_ops").select("local_id, day, is_open")
    .in("local_id", ids).in("day", dates);
  if (error) {
    logger.warn("Discovery schedule overrides unavailable", { error: error.message });
    return null;
  }
  for (const row of data ?? []) result.set(row.day + "/" + row.local_id, row.is_open);
  return result;
}

async function fetchDailyOverrides(
  localIds: string[],
  operationalDate: string,
  context: string,
): Promise<Map<string, boolean>> {
  const overrides = new Map<string, boolean>();

  if (localIds.length === 0) {
    return overrides;
  }

  const { data: dailyOps, error } = await supabase
    .from("local_daily_ops")
    .select("local_id, is_open")
    .eq("day", operationalDate)
    .in("local_id", localIds);

  if (error) {
    logger.warn(`Error fetching local_daily_ops for ${context}`, {
      error: error.message,
      operationalDate,
    });
    return overrides;
  }

  for (const op of dailyOps ?? []) {
    if (typeof op.local_id === "string" && typeof op.is_open === "boolean") {
      overrides.set(op.local_id, op.is_open);
    }
  }

  return overrides;
}

/**
 * GET /public/locals
 * Endpoint público para listar locales con información básica.
 * Incluye cover image de gallery para usar en cards del listado.
 */
publicRouter.get("/locals", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const queryResult = listLocalsQuerySchema.safeParse(req.query);
    if (!queryResult.success) {
      return res.status(400).json({
        error: "INVALID_QUERY",
        message: "Parámetros inválidos",
      });
    }

    const { type, limit, offset, discovery } = queryResult.data;
    const now = new Date();
    const columns = "id, slug, name, type, location, city, latitude, longitude, gallery, attributes, min_age, opening_hours, is_published, commercial_mode" as const;
    const discoveryColumns = `${columns}, promotions:promos(id,title,description,image_url,start_date,end_date)` as const;
    const table = supabase.from("locals");
    let query = (discovery ? table.select(discoveryColumns) : table.select(columns))
      .or(PUBLIC_LOCAL_FILTER)
      .match(NOT_HIDDEN_FROM_CATALOG)
      .order("name", { ascending: true })
      .order("id", { ascending: true })
      .range(offset, offset + limit - 1);

    if (discovery) {
      const at = now.toISOString(), child = { referencedTable: "promotions" };
      query = query.eq("promotions.is_active", true)
        .or(`start_date.is.null,start_date.lte.${at}`, child)
        .or(`end_date.is.null,end_date.gte.${at}`, child)
        .order("sort_order", { ...child, ascending: true }).order("id", { ...child, ascending: true })
        .limit(20, child);
    }

    // Filtrar por tipo si se especifica
    if (type) {
      query = query.eq("type", type);
    }

    const { data: locals, error } = await query;

    if (error) {
      logger.error("Error fetching locals list", { error: error.message });
      return res.status(500).json({
        error: "INTERNAL_ERROR",
        message: "Error al listar locales",
      });
    }

    const operationalDate = computeOperationalDate(now);
    const localIds = (locals ?? [])
      .map((local) => (typeof local.id === "string" ? local.id : null))
      .filter((localId): localId is string => localId !== null);

    const schedules = new Map((discovery ? locals ?? [] : []).map(local => {
      const scheduleType = local.type === "club" && local.commercial_mode === "informational"
        ? "informational-club" : "civil";
      return [local.id, evaluateReservationSchedule(local.opening_hours, now, scheduleType)] as const;
    }));
    const dates = new Set([operationalDate]);
    for (const schedule of schedules.values()) if (schedule.ok) schedule.openingDates.forEach(d => dates.add(d));
    const [overrides, ratings] = discovery ? await Promise.all([
      discoveryOverrides(localIds, [...dates]),
      discoveryRatings((locals ?? []).filter(l => l.commercial_mode !== "informational").map(l => l.id)),
    ]) : [null, null];
    const dailyOverrides = discovery ? null : await fetchDailyOverrides(localIds, operationalDate, "/public/locals");

    // Transformar respuesta: extraer cover_url de gallery, normalizar attributes + horarios de hoy
    const result = (locals || []).map((local) => {
      const gallery = Array.isArray(local.gallery) ? local.gallery : [];
      const coverItem = gallery.find((g: { kind?: string }) => g.kind === "cover");
      const dailyIsOpen = dailyOverrides?.get(local.id) ?? overrides?.get(operationalDate + "/" + local.id);
      const schedule = schedules.get(local.id);
      const openNow = !schedule || !overrides ? null : schedule.ok
        ? schedule.openingDates.some(day => overrides.get(day + "/" + local.id) !== false)
        : schedule.code === "SCHEDULE_UNAVAILABLE" ? null : false;
      const { isOpenToday, todayHours } = resolveTodayScheduleState(
        local.opening_hours,
        operationalDate,
        dailyIsOpen,
      );
      
      return {
        id: local.id,
        slug: local.slug,
        commercial_mode: local.commercial_mode,
        name: local.name,
        type: local.type,
        ...(local.type === "bar" ? { is_published: local.is_published === true } : {}),
        location: local.location || null,
        city: local.city || null,
        latitude: typeof local.latitude === "number" ? local.latitude : null,
        longitude: typeof local.longitude === "number" ? local.longitude : null,
        cover_url: coverItem?.url || null,
        ...(local.commercial_mode !== "informational" && ratings?.has(local.id) ? { average_rating: ratings.get(local.id) } : {}),
        ...(discovery ? { is_open_now: openNow, promotions: "promotions" in local ? local.promotions : [] } : {}),
        attributes: Array.isArray(local.attributes) ? local.attributes : [],
        min_age: typeof local.min_age === "number" ? local.min_age : null,
        is_open_today: isOpenToday,
        today_hours: todayHours,
        operational_date: operationalDate,
      };
    });

    return res.status(200).json(result);
  } catch (error) {
    logger.error("Unexpected error in GET /public/locals", { error });
    return res.status(500).json({
      error: "INTERNAL_ERROR",
      message: "Error inesperado",
    });
  }
});

/**
 * GET /public/locals/by-slug/:slug
 * Endpoint público (sin auth) para obtener un local por su slug.
 * Usado por B2C para resolver slug → local_id.
 */
publicRouter.get("/locals/by-slug/:slug", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const { slug } = req.params;

    // Validar slug con Zod
    const validationResult = slugSchema.safeParse(slug);
    if (!validationResult.success) {
      return res.status(400).json({
        error: "INVALID_SLUG",
        message: "Slug inválido. Debe contener solo letras minúsculas, números y guiones.",
      });
    }

    const validSlug = validationResult.data;

    // Buscar local por slug
    const { data: local, error } = await supabase
      .from("locals")
      .select("id, slug, name, address, location, city, latitude, longitude, hours, opening_hours, additional_info, phone, whatsapp, ticket_price, type, gallery, attributes, min_age, is_published, commercial_mode, description")
      .eq("slug", validSlug)
      .or(PUBLIC_LOCAL_FILTER)
      .match(NOT_HIDDEN_FROM_CATALOG)
      .single();

    if (error) {
      // Si no se encuentra, retornar 404
      if (error.code === "PGRST116") {
        // PGRST116 = no rows returned
        return res.status(404).json({
          error: "LOCAL_NOT_FOUND",
          message: `No se encontro un local con slug "${validSlug}"`,
        });
      }

      logger.error("Error fetching local by slug", {
        error: error.message,
        slug: validSlug,
      });
      return res.status(500).json({
        error: "INTERNAL_ERROR",
        message: "Error al buscar el local",
      });
    }

    if (!local) {
      return res.status(404).json({
        error: "LOCAL_NOT_FOUND",
        message: `No se encontro un local con slug "${validSlug}"`,
      });
    }

    // Both reads depend on the verified public venue, not on one another.
    const now = new Date();
    const at = now.toISOString();
    const operationalDate = computeOperationalDate(now);
    const [{ data: promotions, error: promosError }, dailyOverrides] = await Promise.all([
      supabase
        .from("promos")
        .select("id, title, description, image_url, start_date, end_date")
        .eq("local_id", local.id)
        .eq("is_active", true)
        .or(`start_date.is.null,start_date.lte.${at}`)
        .or(`end_date.is.null,end_date.gte.${at}`)
        .order("sort_order", { ascending: true })
        .limit(20),
      fetchDailyOverrides([local.id], operationalDate, "/public/locals/by-slug/:slug"),
    ]);

    if (promosError) {
      logger.error("Error fetching promotions for local", {
        error: promosError.message,
        localId: local.id,
      });
      // Don't fail the request, just return empty promotions
    }

    const dailyIsOpen = dailyOverrides.get(local.id);
    const { openingHours, isOpenToday, todayHours } = resolveTodayScheduleState(
      local.opening_hours,
      operationalDate,
      dailyIsOpen,
    );

    // Retornar solo los campos necesarios para B2C
    return res.status(200).json({
      id: local.id,
      slug: local.slug,
      commercial_mode: local.commercial_mode,
      name: local.name,
      ...(local.commercial_mode != null ? { description: local.description || null } : {}),
      address: local.address || null,
      location: local.location || null,
      city: local.city || null,
      latitude: typeof local.latitude === "number" ? local.latitude : null,
      longitude: typeof local.longitude === "number" ? local.longitude : null,
      hours: normalizeLegacyHours(local.hours),
      opening_hours: openingHours,
      is_open_today: isOpenToday,
      today_hours: todayHours,
      operational_date: operationalDate,
      additional_info: Array.isArray(local.additional_info) ? local.additional_info : [],
      phone: local.phone || null,
      whatsapp: local.whatsapp || null,
      ticket_price: Number(local.ticket_price) || 0,
      type: local.type as "bar" | "club",
      ...(local.type === "bar" ? { is_published: local.is_published === true } : {}),
      gallery: Array.isArray(local.gallery) ? local.gallery : [],
      attributes: Array.isArray(local.attributes) ? local.attributes : [],
      min_age: typeof local.min_age === "number" ? local.min_age : null,
      promotions: promotions ?? [],
    });
  } catch (error) {
    logger.error("Unexpected error in GET /public/locals/by-slug/:slug", { error });
    return res.status(500).json({
      error: "INTERNAL_ERROR",
      message: "Error inesperado",
    });
  }
});

/**
 * GET /public/orders?email=...
 * Lookup público de órdenes por email deshabilitado.
 * "Mis Entradas" no es contrato activo del corte actual.
 */
publicRouter.get("/orders", (_req, res) => {
  return res.status(410).json({
    error: "Public order lookup by email is no longer available",
  });
});

publicRouter.get("/locals/:id/free-pass", async (req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  const date = req.query.intended_date;
  if (!z.string().uuid().safeParse(req.params.id).success || !validFreePassDate(date)) {
    return res.status(400).json({ error: "Local o noche inválidos." });
  }
  try {
    const { data: local, error: localError } = await supabase.from("locals")
      .select("commercial_mode")
      .eq("id", req.params.id)
      .eq("type", "club")
      .match(NOT_HIDDEN_FROM_CATALOG)
      .maybeSingle();
    if (localError) throw localError;
    if (!local || !allowsCommercialTools(local.commercial_mode)) {
      return res.status(404).json({ error: "LOCAL_NOT_FOUND", message: "Catálogo no disponible." });
    }
    const { data, error } = await getFreePassNight(req.params.id, date, true);
    if (error) throw error;
    if (!data) return res.status(404).json({ error: "Local no encontrado." });
    const { is_active, remaining, valid_from, valid_to } = data;
    return res.json({ is_active, remaining, valid_from, valid_to });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /public/locals/by-slug/:slug/catalog
 * Endpoint público para obtener el catálogo de un club (tickets y mesas).
 * Solo retorna items con is_active = true.
 * Solo funciona para locales tipo "club".
 */
publicRouter.get("/locals/by-slug/:slug/catalog", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const { slug } = req.params;

    // Validar slug
    const validationResult = slugSchema.safeParse(slug);
    if (!validationResult.success) {
      return res.status(400).json({
        error: "INVALID_SLUG",
        message: "Slug inválido. Debe contener solo letras minúsculas, números y guiones.",
      });
    }

    const validSlug = validationResult.data;

    // Buscar local por slug y verificar que sea club
    const { data: local, error: localError } = await supabase
      .from("locals")
      .select("id, type, commercial_mode")
      .eq("slug", validSlug)
      .match(NOT_HIDDEN_FROM_CATALOG)
      .single();

    if (localError || !local) {
      if (localError?.code === "PGRST116") {
        return res.status(404).json({
          error: "LOCAL_NOT_FOUND",
          message: `No se encontró un local con slug "${validSlug}"`,
        });
      }
      logger.error("Error fetching local for catalog", { error: localError?.message, slug: validSlug });
      return res.status(500).json({
        error: "INTERNAL_ERROR",
        message: "Error al buscar el local",
      });
    }

    // Verificar que sea club
    if (!allowsCommercialTools(local.commercial_mode)) {
      return res.status(404).json({ error: "LOCAL_NOT_FOUND", message: "Catálogo no disponible." });
    }
    if (local.type !== "club") {
      return res.status(400).json({
        error: "NOT_A_CLUB",
        message: "El catálogo de entradas y mesas solo está disponible para discotecas",
      });
    }

    // Obtener tickets activos (ordenados por precio ASC)
    const { data: tickets, error: ticketsError } = await supabase
      .from("ticket_types")
      .select("id, name, price, description, sort_order, is_free_pass")
      .eq("local_id", local.id)
      .eq("is_active", true)
      .order("price", { ascending: true })
      .order("sort_order", { ascending: true });

    if (ticketsError) {
      logger.error("Error fetching ticket types for catalog", { error: ticketsError.message, localId: local.id });
      return res.status(500).json({
        error: "INTERNAL_ERROR",
        message: "Error al obtener entradas",
      });
    }

    // Obtener mesas activas (ordenadas por precio ASC, NULLS LAST)
    const { data: tables, error: tablesError } = await supabase
      .from("table_types")
      .select("id, name, price, capacity, includes, sort_order")
      .eq("local_id", local.id)
      .eq("is_active", true)
      .order("price", { ascending: true, nullsFirst: false })
      .order("sort_order", { ascending: true });

    if (tablesError) {
      logger.error("Error fetching table types for catalog", { error: tablesError.message, localId: local.id });
      return res.status(500).json({
        error: "INTERNAL_ERROR",
        message: "Error al obtener mesas",
      });
    }

    // Transformar precios a number para consistencia
    const formattedTickets = (tickets || []).map((t) => ({
      id: t.id,
      name: t.name,
      price: Number(t.price),
      description: t.description || null,
      is_free_pass: t.is_free_pass,
    }));

    const formattedTables = (tables || []).map((t) => ({
      id: t.id,
      name: t.name,
      price: t.price !== null ? Number(t.price) : null,
      capacity: t.capacity || null,
      includes: t.includes || null,
    }));

    return res.status(200).json({
      local_id: local.id,
      tickets: formattedTickets,
      tables: formattedTables,
    });
  } catch (error) {
    logger.error("Unexpected error in GET /public/locals/by-slug/:slug/catalog", { error });
    return res.status(500).json({
      error: "INTERNAL_ERROR",
      message: "Error inesperado",
    });
  }
});

/**
 * GET /public/locals/by-slug/:slug/access-catalog
 * Catálogo público de entradas pagas Access Core para checkout Bancard.
 * No reemplaza el catálogo legacy de /catalog.
 */
publicRouter.get("/locals/by-slug/:slug/access-catalog", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const { slug } = req.params;

    const validationResult = slugSchema.safeParse(slug);
    if (!validationResult.success) {
      return res.status(400).json({
        error: "INVALID_SLUG",
        message: "Slug inválido. Debe contener solo letras minúsculas, números y guiones.",
      });
    }

    const validSlug = validationResult.data;

    const { data: local, error: localError } = await supabase
      .from("locals")
      .select("id, type, commercial_mode")
      .eq("slug", validSlug)
      .single();

    if (localError || !local) {
      if (localError?.code === "PGRST116") {
        return res.status(404).json({
          error: "LOCAL_NOT_FOUND",
          message: `No se encontró un local con slug "${validSlug}"`,
        });
      }

      logger.error("Error fetching local for access catalog", {
        error: localError?.message,
        slug: validSlug,
      });
      return res.status(500).json({
        error: "INTERNAL_ERROR",
        message: "Error al buscar el local",
      });
    }

    if (!allowsCommercialTools(local.commercial_mode)) {
      return res.status(404).json({ error: "LOCAL_NOT_FOUND", message: "Catálogo no disponible." });
    }
    if (local.type !== "club") {
      return res.status(400).json({
        error: "NOT_A_CLUB",
        message: "El catálogo de entradas pagas solo está disponible para discotecas",
      });
    }

    const { data: tickets, error: ticketsError } = await supabase
      .from("access_ticket_types")
      .select("id, name, description, price_gs, currency, payment_kind, entries_per_unit, sort_order")
      .eq("source_type", "local")
      .eq("local_id", local.id)
      .eq("active", true)
      .eq("payment_kind", "paid")
      .eq("currency", "PYG")
      .gt("price_gs", 0)
      .order("price_gs", { ascending: true })
      .order("sort_order", { ascending: true });

    if (ticketsError) {
      logger.error("Error fetching access ticket types for access catalog", {
        error: ticketsError.message,
        localId: local.id,
      });
      return res.status(500).json({
        error: "INTERNAL_ERROR",
        message: "Error al obtener entradas pagas",
      });
    }

    const formattedTickets = (tickets || []).map((ticket) => ({
      access_ticket_type_id: ticket.id,
      name: ticket.name,
      description: ticket.description || null,
      price_gs: Number(ticket.price_gs),
      currency: "PYG",
      payment_kind: "paid",
      entries_per_unit: Number(ticket.entries_per_unit),
    }));

    return res.status(200).json({
      local_id: local.id,
      tickets: formattedTickets,
    });
  } catch (error) {
    logger.error("Unexpected error in GET /public/locals/by-slug/:slug/access-catalog", { error });
    return res.status(500).json({
      error: "INTERNAL_ERROR",
      message: "Error inesperado",
    });
  }
});
