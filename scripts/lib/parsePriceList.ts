// Parsing for the government price list. Anything not parsed with confidence is left
// out: a missing price is visible, a wrong one is not.
import type {
  Composition,
  DosageForm,
  PriceListEntry,
  StrengthUnit,
} from "@/domain/types";

const FORMS: readonly (readonly [RegExp, DosageForm])[] = [
  [/\b(?:tablets?|tabs?)\b/i, "tablet"],
  [/\b(?:capsules?|caps?)\b/i, "capsule"],
  [/\b(?:syrup|oral suspension|suspension|oral solution|dry syrup)\b/i, "syrup"],
  [/\b(?:injection|infusion)\b/i, "injection"],
  [/\b(?:cream|ointment|gel)\b/i, "cream"],
  [/\bdrops?\b/i, "drops"],
  [/\binhaler\b/i, "inhaler"],
];

const UNIT = "(?:mg|mcg|µg|gm|g|ml|iu|%)";
const STRENGTH = new RegExp(
  `(\\d+(?:\\.\\d+)?)\\s*(${UNIT})(?:\\s*w\\s*\\/\\s*[wv])?(?![a-z])`,
  "gi",
);
const PER_VOLUME = new RegExp(`(?:\\bper\\b|\\/)\\s*(\\d+(?:\\.\\d+)?)?\\s*ml\\b`, "i");

const NOISE = [
  /\b(?:IP|BP|USP|I\.P\.|B\.P\.)(?![a-z])/gi,
  /\b(?:prolonged|sustained|extended|controlled|modified)[\s-]*release\b/gi,
  /\b(?:gastro[\s-]*resistant|enteric[\s-]*coated|film[\s-]*coated)\b/gi,
  /\b(?:dispersible|chewable|paediatric|pediatric|oral|dry|sugar[\s-]*free)\b/gi,
  /\b(?:SR|PR|XR|ER|CR|MR)\b/g,
  /\b(?:eye|ear|nasal)\b/gi,
  /\bdelayed[\s-]*release\b/gi,
  /\b(?:soft[\s-]*gelatin|softgel)\b/gi,
  /\b(?:per vial|with wfi|for intravenous)\b/gi,
];

const INGREDIENT = /^[a-z][a-z -]{1,80}$/;

function unitOf(written: string): StrengthUnit {
  const unit = written.toLowerCase();
  if (unit === "%") return "percent";
  if (unit === "gm") return "g";
  if (unit === "µg") return "mcg";
  if (unit === "mg" || unit === "g" || unit === "mcg" || unit === "ml") return unit;
  return "iu";
}

function cleanIngredient(raw: string, form: RegExp): string | null {
  let text = raw;
  for (const pattern of [...NOISE, new RegExp(form.source, "gi")]) {
    text = text.replace(pattern, " ");
  }
  text = text
    .replace(/[()]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s,-]+|[\s,.-]+$/g, "")
    .toLowerCase();
  return INGREDIENT.test(text) ? text : null;
}

/** Returns null unless every part of the name is understood. */
export function parseCompositions(published: string): Composition[] | null {
  const found = FORMS.filter(([pattern]) => pattern.test(published));
  const [match, ...others] = found;
  if (!match || others.length > 0) return null;
  const [formPattern, form] = match;

  let name = published.replace(/\s+/g, " ").trim();
  const volume = PER_VOLUME.exec(name);
  if (volume) {
    // A syrup per 5 ml is the standard dose measure. Any other concentration cannot be
    // told apart by a composition that has no volume, so it is not shipped.
    if (form !== "syrup" || volume[1] !== "5") return null;
    name = name.replace(PER_VOLUME, " ");
  }

  const parts = name
    .split(/\s*(?:\+|,|\band\b|&)\s*/i)
    .filter((part) => part.trim() !== "");
  const compositions: Composition[] = [];
  let shared = "";
  for (const part of parts) {
    const strengths = [...part.matchAll(STRENGTH)];
    const [strength, ...extra] = strengths;
    if (!strength || extra.length > 0) {
      // "Amoxycillin and Clavulanate Tablets": a part without a strength is unusable.
      return null;
    }
    const [whole, value = "", unit = ""] = strength;
    const rest = part.replace(whole, " ");
    const ingredient = cleanIngredient(rest, formPattern);
    if (ingredient === null) return null;
    shared = ingredient;
    const strengthValue = Number(value);
    if (!(strengthValue > 0)) return null;
    compositions.push({ ingredient, strengthValue, strengthUnit: unitOf(unit), form });
  }
  return shared === "" ? null : compositions;
}

export function parseUnitCount(unitSize: string): number | null {
  const match = /^\s*(\d+)\s*['’]?\s*s\s*$/i.exec(unitSize);
  return match?.[1] ? Number(match[1]) : null;
}

/** Rupees as written to integer paise, without floating point arithmetic. */
export function parsePaise(written: string): number | null {
  const cleaned = written.replace(/[₹,\s]|Rs\.?/gi, "");
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match?.[1]) return null;
  const paise = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return paise > 0 ? paise : null;
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const source = text.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  for (let i = 0; i < source.length; i += 1) {
    const char = source.charAt(i);
    if (quoted) {
      if (char !== '"') cell += char;
      else if (source.charAt(i + 1) === '"') {
        cell += '"';
        i += 1;
      } else quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n") {
      rows.push([...row, cell]);
      row = [];
      cell = "";
    } else cell += char;
  }
  if (cell !== "" || row.length > 0) rows.push([...row, cell]);
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

const COLUMNS = {
  drugCode: /drug\s*code/i,
  name: /generic\s*name|name of the product|product\s*name/i,
  unitSize: /unit\s*size/i,
  mrp: /mrp/i,
  group: /group|categor/i,
} as const;

export interface ParseReport {
  readonly entries: PriceListEntry[];
  readonly unparsed: string[];
  readonly total: number;
}

export function parsePriceList(csv: string): ParseReport {
  const [header = [], ...rows] = parseCsv(csv);
  const column = (pattern: RegExp) => header.findIndex((h) => pattern.test(h));
  const at = {
    drugCode: column(COLUMNS.drugCode),
    name: column(COLUMNS.name),
    unitSize: column(COLUMNS.unitSize),
    mrp: column(COLUMNS.mrp),
    group: column(COLUMNS.group),
  };
  if ([at.drugCode, at.name, at.unitSize, at.mrp].includes(-1)) {
    throw new Error(`Missing a required column. Header read: ${header.join(" | ")}`);
  }
  const entries: PriceListEntry[] = [];
  const unparsed: string[] = [];
  for (const row of rows) {
    const read = (index: number) => (row[index] ?? "").trim();
    const compositions = parseCompositions(read(at.name));
    const mrpPaise = parsePaise(read(at.mrp));
    if (!compositions || mrpPaise === null || read(at.drugCode) === "") {
      unparsed.push(row.join(","));
      continue;
    }
    entries.push({
      drugCode: read(at.drugCode),
      genericNameAsPublished: read(at.name),
      compositions,
      unitSize: read(at.unitSize),
      unitCount: parseUnitCount(read(at.unitSize)),
      mrpPaise,
      therapeuticGroup: at.group === -1 ? null : read(at.group) || null,
    });
  }
  return { entries, unparsed, total: rows.length };
}
