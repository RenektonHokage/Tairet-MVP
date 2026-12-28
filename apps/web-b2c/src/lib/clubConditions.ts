export function clubProfileNotes(info: string[]) {
  const tickets: string[] = [],
    tables: string[] = [],
    additional: string[] = [];
  let previousWasTable = false;
  for (const line of info) {
    const extra = /^Beneficio de mesa:\s*(.+)$/i.exec(line.trim());
    if (previousWasTable && extra) {
      tables[tables.length - 1] += " · " + extra[1];
      continue;
    }
    const match = /^(entradas|mesas):\s*(.+)$/i.exec(line.trim());
    previousWasTable = match?.[1].toLowerCase() === "mesas";
    if (!match && !extra) {
      additional.push(line.trim());
    } else if (match)
      (match[1].toLowerCase() === "entradas" ? tickets : tables).push(match[2]);
  }
  return { tickets, tables, additional };
}

// Public admission and table policies only. Contacts, offers and benefits
// continue to use their existing parsers.
export function clubConditions(info: readonly string[], section: "Entradas" | "Mesas", minAge?: number | null) {
  const groups = new Map<string, string[]>();
  for (const raw of new Set(info.map(line => line.trim()))) {
    const match = /^(Vestimenta|Documentación|Horarios de reserva): (.+)$/.exec(raw);
    if (match) {
      const [, label, text] = match;
      if ((label === "Horarios de reserva") !== (section === "Mesas")) continue;
      const age = minAge == null ? "" : "Ingreso desde los " + minAge + ".";
      const value = label === "Documentación" && age && text.endsWith(age)
        ? text.slice(0, -age.length).trim() : text;
      if (value) groups.set(label, [...(groups.get(label) ?? []), value]);
    } else if (section === "Mesas" && raw.startsWith("Reservas de mesas por WhatsApp solo para ")) {
      // This restriction applies to all announced dates, not a specific table.
      groups.set("", [...(groups.get("") ?? []), raw]);
    }
  }
  return groups;
}
