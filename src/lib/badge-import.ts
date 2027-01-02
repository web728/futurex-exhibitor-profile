export type BadgePerson = { name: string; designation: string };
export type BadgeImportGroup = { company: string; persons: BadgePerson[] };

const normalize = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();
const key = (person: BadgePerson) => JSON.stringify([normalize(person.name), normalize(person.designation)]);

/** Append only new rows; keep existing names/designations and discard empty placeholders. */
export function mergeBadgePersons(current: BadgePerson[], incoming: BadgePerson[]) {
  const result = current.filter(p => p.name.trim() || p.designation.trim());
  const seen = new Set(result.map(key));
  for (const p of incoming) {
    const id = key(p);
    if (seen.has(id)) continue;
    seen.add(id);
    result.push({ name: p.name.trim(), designation: p.designation.trim() });
  }
  return result;
}

export function groupBadgeRows(rows: { company: string; name: string; designation: string }[]): BadgeImportGroup[] {
  const groups = new Map<string, BadgeImportGroup>();
  for (const row of rows) {
    const company = row.company.trim();
    const id = normalize(company);
    const group = groups.get(id) ?? { company, persons: [] };
    groups.set(id, group);
    group.persons = mergeBadgePersons(group.persons, [{ name: row.name, designation: row.designation }]);
  }
  return [...groups.values()];
}
