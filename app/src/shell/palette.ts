export interface PaletteItem {
  id: string;
  label: string;
  hint?: string;
  group: "Pages" | "Roles" | "Developer";
  run: () => void;
}

export function filterItems(items: PaletteItem[], query: string): PaletteItem[] {
  const words = query.toLowerCase().split(/\s+/).filter((w) => w.length > 0);
  if (words.length === 0) return items;
  return items.filter((i) => {
    const hay = `${i.label} ${i.hint ?? ""}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}
