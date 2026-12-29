/**
 * Utility functions for REWiND Evidence Atlas
 */

const TITLE_HONORIFIC_PREFIX_REGEX =
  /^(King|Queen|Prince|Princess|Duke|Duchess|Grand\s+Duke|Grand\s+Duchess|Count|Countess|Pope|Archbishop|Infanta|Infante|Rabbi|Father|Pastor|Sheikh|Ayatollah|President|Prime\s+Minister|Senator|Governor|Ambassador|General|Admiral|Justice|Judge|Secretary|Director|Sir|Lord|Lady|Dame|Dr|Dr\.)\s+/i;

const REGNAL_ORDINAL_REGEX =
  /^(?:X{1,3}(?:IX|IV|V?I{0,3})|IX|IV|V?I{1,3}|1st|2nd|3rd|4th|5th|6th|7th|8th|9th|10th)$/;

/**
 * Generates a 2-character uppercase monogram for a person or entity name.
 * Strips titles, honorifics, and regnal ordinals so e.g. "King Charles III" -> "CH", "Queen Elizabeth II" -> "EL", "Pope John Paul II" -> "JP".
 * Preserves personal names such as "Xi Jinping" -> "XJ" and "Malcolm X" -> "MX".
 * e.g. "Benjamin Netanyahu" -> "BN", "David Ben-Gurion" -> "DB", "Churchill" -> "CH"
 */
export function getMonogram(name: string): string;
export function getMonogram(name?: string | null): string;
export function getMonogram(name?: string | null): string {
  if (!name || typeof name !== "string") return "—";
  const trimmed = name.trim();
  if (!trimmed) return "—";

  // Handle comma-separated royal/titular styles: "Margareta, Custodian of the Crown of Romania" -> "Margareta Romania"
  let workingName = trimmed;
  if (workingName.includes(",")) {
    const [firstPart, rest] = workingName.split(",").map((s) => s.trim());
    const cleanFirst = firstPart.replace(TITLE_HONORIFIC_PREFIX_REGEX, "").trim();
    const ofTokens = rest.split(/\bof\s+/i);
    const place = ofTokens.length > 1 ? ofTokens[ofTokens.length - 1].trim() : rest;
    workingName = `${cleanFirst} ${place}`;
  }

  const tokens = workingName.split(/\s+/).filter(Boolean);
  const hasTitle = tokens.some((t) =>
    /^(King|Queen|Prince|Princess|Duke|Duchess|Grand|Tsar|Emperor|Empress|Archbishop|Pope|Sir|Lord|Lady|Dame|Infanta|Infante|Rabbi|Father|Pastor|Sheikh|Ayatollah|President|Prime|Minister|Senator|Governor|Ambassador|General|Admiral|Justice|Judge|Secretary|Director|Dr|Dr\.)$/i.test(
      t
    )
  );
  const cleanTokens = tokens.filter(
    (t, idx) =>
      !/^(King|Queen|Prince|Princess|Duke|Duchess|Grand|Tsar|Emperor|Empress|Archbishop|Pope|Sir|Lord|Lady|Dame|Infanta|Infante|Rabbi|Father|Pastor|Sheikh|Ayatollah|President|Prime|Minister|Senator|Governor|Ambassador|General|Admiral|Justice|Judge|Secretary|Director|Dr|Dr\.)$/i.test(
        t
      ) && !(idx > 0 && REGNAL_ORDINAL_REGEX.test(t) && (t !== "X" || hasTitle))
  );

  const effectiveTokens = cleanTokens.length > 0 ? cleanTokens : tokens;
  if (effectiveTokens.length === 0) return "—";
  if (effectiveTokens.length === 1) return effectiveTokens[0].slice(0, 2).toUpperCase() || "—";

  const first = effectiveTokens[0][0] || "";
  const last = effectiveTokens[effectiveTokens.length - 1][0] || "";
  const res = (first + last).toUpperCase();
  return res || "—";
}

/**
 * Formats the venue and subvenue details for display across UI components and PDF exports.
 * E.g., venue: "The White House", subvenue: "East Room" => "The White House (East Room)"
 */
export function formatEventVenue(event: { venueName?: string | null; subvenue?: string | null; city?: string | null }): string {
  const venue = event.venueName?.trim();
  const sub = event.subvenue?.trim();
  const city = event.city?.trim() || "";

  if (venue && sub) {
    if (venue.toLowerCase().includes(sub.toLowerCase())) {
      return venue;
    }
    return `${venue} (${sub})`;
  }
  return venue || city || "Unspecified Location";
}

/**
 * Formats the complete event location including venue, subvenue, city, and country.
 */
export function formatEventLocation(event: { venueName?: string | null; subvenue?: string | null; city?: string | null; country?: string | null }): string {
  const venueStr = formatEventVenue(event);
  const cityStr = event.city?.trim();
  const countryStr = event.country?.trim();

  const parts: string[] = [];
  if (venueStr) {
    parts.push(venueStr);
  }

  if (
    cityStr &&
    cityStr.toLowerCase() !== venueStr.toLowerCase() &&
    !venueStr.toLowerCase().endsWith(`, ${cityStr.toLowerCase()}`)
  ) {
    parts.push(cityStr);
  }

  if (
    countryStr &&
    countryStr.toLowerCase() !== venueStr.toLowerCase() &&
    countryStr.toLowerCase() !== cityStr?.toLowerCase() &&
    !venueStr.toLowerCase().endsWith(`, ${countryStr.toLowerCase()}`)
  ) {
    parts.push(countryStr);
  }

  return parts.filter(Boolean).join(", ") || "Recorded Location";
}

export interface EventDisplayLocation {
  primaryVenueLabel: string;
  linkedVenueLabel: string | null;
  fullLocationLabel: string;
}

/**
 * Resolves the primary documented position for an event, separating an explicit
 * street/formatted address override from the linked venue when they diverge.
 */
export function resolveEventDisplayLocation(event: {
  venueName?: string | null;
  subvenue?: string | null;
  address?: string | null;
  city?: string | null;
  country?: string | null;
  locationIsFallback?: boolean;
  addressInheritedFromVenue?: boolean;
}): EventDisplayLocation {
  const venueLabel = formatEventVenue(event);
  const explicitAddress =
    !event.locationIsFallback && !event.addressInheritedFromVenue
      ? event.address?.trim() || ""
      : "";
  const rawVenue = event.venueName?.trim() || "";

  const normalize = (value: string) =>
    value
      .toLowerCase()
      .normalize("NFKC")
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .replace(/\s+/g, " ")
      .trim();

  const normAddr = normalize(explicitAddress);
  const normVenue = normalize(rawVenue);
  const knownLocalities = [event.city, event.country];
  const hasDistinctExplicitAddress =
    Boolean(normAddr) &&
    (
      !normVenue ||
      (
        normAddr !== normVenue &&
        !matchesStreetAddressIdentity(explicitAddress, rawVenue, knownLocalities)
      )
    );

  if (hasDistinctExplicitAddress) {
    const cityStr = event.city?.trim() || "";
    const countryStr = event.country?.trim() || "";
    const parts: string[] = [explicitAddress];
    const localityComponents = new Set(
      explicitAddress
        .split(",")
        .map((seg) => normalizeAddressLocalityIdentity(seg))
        .filter(Boolean)
    );
    const hasLocalityComponent = (value: string): boolean => {
      const id = normalizeAddressLocalityIdentity(value);
      return Boolean(id) && localityComponents.has(id);
    };
    if (cityStr && !hasLocalityComponent(cityStr)) {
      parts.push(cityStr);
    }
    if (
      countryStr &&
      countryStr.toLowerCase() !== cityStr.toLowerCase() &&
      !hasLocalityComponent(countryStr)
    ) {
      parts.push(countryStr);
    }
    return {
      primaryVenueLabel: explicitAddress,
      linkedVenueLabel: rawVenue ? venueLabel : null,
      fullLocationLabel: parts.join(", "),
    };
  }

  return {
    primaryVenueLabel: venueLabel,
    linkedVenueLabel: null,
    fullLocationLabel: formatEventLocation(event),
  };
}

const ROYAL_NAME_OVERRIDES: Record<string, string> = {
  "charles-iii": "King Charles III",
  "king-charles-iii": "King Charles III",
  "david-armstrong-jones-snowdon": "David Armstrong-Jones",
  "peter-phillips": "Peter Phillips",
  "zara-tindall": "Zara Tindall",
  "lady-sarah-chatto": "Lady Sarah Chatto",
  "lady-louise-windsor": "Lady Louise Windsor",
  "james-earl-of-wessex": "James Mountbatten-Windsor",
  "prince-edward-duke-of-kent": "Prince Edward of Kent",
  "nicholas-medforth-mills": "Nicholas Medforth-Mills",
  "karl-von-habsburg": "Karl von Habsburg",
  "georg-von-habsburg": "Georg von Habsburg",
  "ferdinand-zvonimir-habsburg": "Ferdinand Zvonimir von Habsburg",
  "archduke-eduard-of-austria": "Archduke Eduard",
  "archduke-lorenz-of-austria-este": "Archduke Lorenz",
  "archduke-martin-of-austria-este": "Archduke Martin",
  "joan-enric-vives-sicilia": "Joan-Enric Vives i Sicília",
  "margareta-custodian-of-the-crown-romania": "Princess Margareta",
  "heinrich-donatus-landgrave-of-hesse": "Landgrave Donatus",
  "bernhard-margrave-of-baden": "Margrave Bernhard",
  "jean-count-of-paris": "Prince Jean d'Orléans",
  "philomena-countess-of-paris": "Countess Philomena d'Orléans",
  "prince-gaston-of-orleans": "Prince Gaston d'Orléans",
  "louis-alphonse-duke-of-anjou": "Prince Louis Alphonse",
  "marie-marguerite-duchess-of-anjou": "Duchess Marie-Marguerite",
  "jean-christophe-prince-napoleon": "Prince Jean-Christophe Napoléon",
  "olympia-princess-napoleon": "Princess Olympia Napoléon",
  "franz-duke-of-bavaria": "Duke Franz of Bavaria",
  "duarte-pio-duke-of-braganza": "Duke Duarte Pio",
  "isabel-duchess-of-braganza": "Duchess Isabel",
  "afonso-prince-of-beira": "Prince Afonso",
  "camilla-duchess-of-castro": "Princess Camilla of Bourbon-Two Sicilies",
  "carlo-duke-of-castro": "Prince Carlo of Bourbon-Two Sicilies",
  "pedro-duke-of-calabria": "Prince Pedro of Bourbon-Two Sicilies",
  "carlos-duke-of-parma": "Prince Carlos of Bourbon-Parma",
  "aimone-duke-of-aosta": "Prince Aimone of Savoy",
  "princess-olga-of-savoy-aosta": "Princess Olga of Savoy",
  "emanuele-filiberto-of-savoy": "Prince Emanuele Filiberto of Savoy",
  "sophie-princess-of-prussia": "Princess Sophie of Prussia",
  "sophie-hereditary-princess-liechtenstein": "Hereditary Princess Sophie",
};

const ROYAL_TITLE_START_REGEX =
  /^(King|Queen|Crown\s+Prince|Crown\s+Princess|Hereditary\s+Grand\s+Duke|Hereditary\s+Grand\s+Duchess|Hereditary\s+Prince|Hereditary\s+Princess|Grand\s+Duke|Grand\s+Duchess|Prince|Princess|Infanta|Infante|Archduke|Archduchess|Duke|Duchess|Count|Countess|Margrave|Landgrave|Tsar)\b/i;

/**
 * Formats a person's display name according to the REWiND Universal Naming Standard:
 * - Standard figures use clean personal + surname ("Benjamin Netanyahu", "David Armstrong-Jones").
 * - Royal family members ("monarch-royal") use a single uniform "[Primary Title] [Given Name]" format
 *   without comma-chained subsidiary titles, married styles ("Mrs ..."), or lengthy territorial suffixes,
 *   preserving fuller titles and styles for their profile page biography and aliases.
 */
export function formatStandardPersonName(person: {
  slug?: string;
  id?: string;
  name?: string;
  displayName?: string;
  canonicalName?: string;
  classification?: string;
}): string {
  const key = (person.slug || person.id || "").trim();
  if (key && Object.hasOwn(ROYAL_NAME_OVERRIDES, key)) {
    return ROYAL_NAME_OVERRIDES[key];
  }

  let raw = (person.displayName || person.canonicalName || person.name || "").trim();
  if (!raw) return "";

  const isRoyal =
    person.classification === "monarch-royal" ||
    ROYAL_TITLE_START_REGEX.test(raw) ||
    /,\s*(King|Queen|Crown\s+Prince|Crown\s+Princess|Hereditary\s+Grand\s+Duke|Hereditary\s+Grand\s+Duchess|Hereditary\s+Prince|Hereditary\s+Princess|Grand\s+Duke|Grand\s+Duchess|Prince|Princess|Duchess|Duke|Countess|Count|Margrave|Landgrave|Earl|Custodian)\b/i.test(
      raw
    );

  if (!isRoyal) return raw;

  if (raw.includes(",")) {
    const [firstPart, secondPart] = raw.split(",").map((s) => s.trim());
    if (ROYAL_TITLE_START_REGEX.test(firstPart)) {
      raw = firstPart;
    } else {
      const titleMatch = secondPart.match(
        /^(King|Queen|Crown\s+Princess|Crown\s+Prince|Hereditary\s+Grand\s+Duchess|Hereditary\s+Grand\s+Duke|Hereditary\s+Princess|Hereditary\s+Prince|Grand\s+Duchess|Grand\s+Duke|Princess|Prince|Duchess|Duke|Countess|Count|Margrave|Landgrave|Earl|Custodian)\b/i
      );
      if (!titleMatch) {
        return firstPart;
      }
      const title =
        titleMatch[1].toLowerCase() === "custodian"
          ? "Princess"
          : titleMatch[1];
      raw = `${title} ${firstPart}`;
    }
  }

  return raw.replace(/\s+of\s+.+$/i, "").trim();
}

/**
 * Extracts first name, last name, and display name for sorting and display.
 * Handles titular suffixes, commas, and royal honorifics.
 * For royal family members without a civil family surname, both firstName and lastName
 * resolve to their personal given name so they sort predictably under their known name.
 */
export function extractPersonNameParts(person: {
  slug?: string;
  id?: string;
  name?: string;
  canonicalName?: string;
  displayName?: string;
  fullBirthName?: string | null;
  classification?: string;
}): { firstName: string; lastName: string; displayName: string } {
  const displayName = (person.displayName || person.canonicalName || person.name || "").trim();

  if (displayName.includes(",")) {
    const [firstPart, rest] = displayName.split(",").map((s) => s.trim());
    const firstName = firstPart.replace(
      /^(King|Queen|Prince|Princess|Duke|Duchess|Grand Duke|Grand Duchess|Count|Countess|Pope|Archbishop|Infanta|Infante|Rabbi|Sir|Lord|Lady|Dame)\s+/i,
      ""
    );
    const ofTokens = rest.split(/\bof\s+/i);
    const lastName = ofTokens.length > 1 ? ofTokens[ofTokens.length - 1].trim() : rest;
    return { firstName, lastName, displayName };
  }

  // Strip trailing "of <Territory>" on royal title names (e.g. "Prince Edward of Kent" -> "Prince Edward")
  const isRoyal = person.classification === "monarch-royal";
  const hasRoyalTitlePrefix =
    ROYAL_TITLE_START_REGEX.test(displayName) ||
    (Boolean(isRoyal) && /^Earl\b/i.test(displayName));

  const baseForTokens = (isRoyal || hasRoyalTitlePrefix)
    ? displayName.replace(/\s+of\s+.+$/i, "").trim()
    : displayName;

  const tokens = baseForTokens.split(/\s+/).filter(Boolean);

  // Strip leading honorific/title tokens ONLY from the start of the token array.
  // When person is not classified as royal, "Earl" is treated as a personal given name (e.g. "Earl Warren"),
  // and tokens at later positions are preserved (e.g. "Sam Earl" -> lastName: "Earl").
  let startIndex = 0;
  while (startIndex < tokens.length - 1) {
    const t = tokens[startIndex];
    if (startIndex > 0 && REGNAL_ORDINAL_REGEX.test(t) && (isRoyal || hasRoyalTitlePrefix)) {
      startIndex++;
      continue;
    }
    if (/^Earl$/i.test(t)) {
      if (isRoyal) {
        startIndex++;
        continue;
      }
      break;
    }
    if (
      /^(King|Queen|Prince|Princess|Duke|Duchess|Grand|Crown|Hereditary|Tsar|Emperor|Empress|Archduke|Archduchess|Margrave|Landgrave|Count|Countess|Archbishop|Pope|Sir|Lord|Lady|Dame|Infanta|Infante|Rabbi|Father|Pastor|Sheikh|Ayatollah|President|Prime|Minister|Senator|Governor|Ambassador|General|Admiral|Justice|Judge|Secretary|Director|Dr|Dr\.)$/i.test(
        t
      )
    ) {
      startIndex++;
      continue;
    }
    break;
  }

  // Also strip trailing regnal ordinals from the end of name tokens (e.g. "King Charles III" -> "Charles")
  // Preserve "X" on non-royal/non-titled names (e.g. "Malcolm X").
  let endIndex = tokens.length;
  while (endIndex > startIndex + 1) {
    const last = tokens[endIndex - 1];
    if (REGNAL_ORDINAL_REGEX.test(last) && (last !== "X" || isRoyal || hasRoyalTitlePrefix || /^Pope$/i.test(tokens[0] || ""))) {
      endIndex--;
    } else {
      break;
    }
  }

  // When sorting royals or royal-titled figures, remove regnal ordinal tokens wherever they occur (e.g. "King Carl XVI Gustaf" -> "Carl Gustaf")
  const cleanTokens = tokens
    .slice(startIndex, endIndex)
    .filter((tok) => !(isRoyal || hasRoyalTitlePrefix) || !REGNAL_ORDINAL_REGEX.test(tok));

  if (cleanTokens.length === 0) {
    return { firstName: tokens[0] || displayName, lastName: tokens[tokens.length - 1] || displayName, displayName };
  }

  if (cleanTokens.length === 1) {
    return { firstName: cleanTokens[0], lastName: cleanTokens[0], displayName };
  }

  // Royals with a title prefix (unless bearing an explicit dynastic or civil surname)
  // use compound given names ("King Juan Carlos I", "King Carl XVI Gustaf", "Princess Ingrid Alexandra")
  // and should sort by their given name under both First Name and Last Name sort modes.
  // Royals without a title prefix (or with civil surnames like Joan-Enric Vives i Sicília, David Armstrong-Jones)
  // retain their civil surname under Last Name mode.
  const lastToken = cleanTokens[cleanTokens.length - 1];
  const hasDynasticSurname = /^(d'Orléans|Napoléon|Windsor|Mountbatten-Windsor|Chatto|Phillips|Tindall|Armstrong-Jones|Habsburg|Medforth-Mills|Sicília)$/i.test(
    lastToken
  );
  if (hasRoyalTitlePrefix && !hasDynasticSurname) {
    const givenName = cleanTokens.join(" ");
    return { firstName: givenName, lastName: givenName, displayName };
  }

  const firstName = cleanTokens[0];
  const lastName = cleanTokens[cleanTokens.length - 1];

  return { firstName, lastName, displayName };
}

import type { EventRecord, PersonAward, PersonRecord } from "./types";

const GENERIC_HONOR_STOPWORDS = new Set([
  "academic", "achievement", "achievements", "alliance", "american", "and",
  "architectural", "architecture", "award", "awarded", "awards", "bravery",
  "british", "ceremony", "citation", "civil", "civilian", "commander",
  "commendation", "committee", "companion", "conferred", "congress",
  "congressional", "contributions", "cooperation", "council", "counter",
  "courage", "cross", "cultural", "culture", "decorated", "decoration",
  "defense", "democratic", "department", "diplomacy", "diplomatic",
  "director", "distinguished", "during", "economic", "economics",
  "education", "educational", "efforts", "engineering", "environment",
  "environmental", "excellence", "extraordinary", "fellow", "fellowship",
  "first", "flight", "for", "foreign", "foundation", "freedom", "from",
  "friendship", "gallantry", "global", "gold", "government", "grand",
  "great", "highest", "historic", "historical", "honor", "honors", "honour",
  "honours", "hostage", "hostages", "human", "humanitarian", "institute",
  "international", "israel", "israeli", "journalism", "justice", "knight",
  "leader", "leadership", "liberty", "liberties", "lifetime", "literary",
  "literature", "medal", "medals", "medical", "medicine", "member", "merit",
  "middle", "military", "minister", "ministry", "modern", "most", "nation",
  "national", "nations", "noble", "operation", "operations", "order",
  "orders", "peace", "people", "political", "present", "presented", "press",
  "president", "presidential", "prime", "prize", "prizes", "public",
  "received", "recipient", "recognition", "republic", "rescue", "rights",
  "royal", "scholarship", "science", "scientific", "security", "senior",
  "service", "services", "society", "special", "state", "statecraft",
  "states", "statesmanship", "support", "supreme", "terrorist", "terrorism",
  "the", "trophy", "united", "valor", "valour", "visionary", "with",
  "world", "years",
]);

function normalizeAwardText(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .trim();
}

function isNonYearNumericDesignator(tok: string): boolean {
  if (!/^\d{2,}$/.test(tok)) return false;
  if (/^\d{4}$/.test(tok)) {
    const n = Number(tok);
    if (n >= 1800 && n <= 2100) return false;
  }
  return true;
}

function extractAwardClassNouns(text: string): Set<string> {
  const classes = new Set<string>();
  const words = normalizeAwardText(text).replace(/[^a-z0-9\s]/g, " ").split(/\s+/);
  for (const w of words) {
    if (w === "award" || w === "awards") classes.add("award");
    else if (w === "medal" || w === "medals") classes.add("medal");
    else if (w === "prize" || w === "prizes") classes.add("prize");
    else if (w === "order" || w === "orders") classes.add("order");
    else if (w === "cross" || w === "crosses") classes.add("cross");
    else if (w === "trophy" || w === "trophies") classes.add("trophy");
    else if (w === "fellowship" || w === "fellowships") classes.add("fellowship");
    else if (w === "scholarship" || w === "scholarships") classes.add("scholarship");
  }
  return classes;
}

/**
 * Filters structured awards to exclude honors already represented in milestones,
 * preventing double-counting of identical decorations across Record Summary and workspace tabs.
 */
export function filterDistinctAwards<T extends Partial<PersonAward> & { title?: string; yearReceived?: string | number; citation?: string }>(
  milestones: Array<{
    id?: string | number;
    awardIds?: Array<string | number>;
    title: string;
    category?: string;
    date?: string | null;
    year?: number | null;
    description?: string | null;
  }>,
  awards?: T[] | null
): T[] {
  if (!awards || awards.length === 0) return [];
  if (!milestones || milestones.length === 0) return [...awards];

  return awards.filter((award) => {
    const aName = normalizeAwardText(award.awardName || award.title || "");
    const aYear = String(award.awardYear ?? award.yearReceived ?? "").trim().slice(0, 4);
    const hasValidAwardYear = /^\d{4}$/.test(aYear);
    const aCitation = normalizeAwardText(award.citationReason || award.citation || "");
    const awardNameWords = aName.replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean);
    const awardNameTokens = awardNameWords.filter(
      (tok) => tok.length >= 4 && !GENERIC_HONOR_STOPWORDS.has(tok)
    );
    const awardSpecificTokens = `${aName} ${aCitation}`
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((tok) => (tok.length >= 4 || isNonYearNumericDesignator(tok)) && !GENERIC_HONOR_STOPWORDS.has(tok));
    const escapedNameRegex =
      awardNameWords.length >= 2 && (awardNameTokens.length >= 1 || awardNameWords.length >= 3)
        ? new RegExp(`(^|[^a-z0-9])${aName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`, "i")
        : null;

    return !milestones.some((m) => {
      if (award.id && m.id && String(award.id) === String(m.id)) return true;
      if (
        award.id &&
        Array.isArray(m.awardIds) &&
        m.awardIds.some((linkedId) => String(linkedId) === String(award.id))
      ) {
        return true;
      }

      const mYear = m.year ? String(m.year).slice(0, 4) : (m.date || "").slice(0, 4);
      const hasValidMilestoneYear = /^\d{4}$/.test(mYear);
      // Require both years to be present and equal before matching by title, phrase, or honor tokens
      if (!hasValidAwardYear || !hasValidMilestoneYear || aYear !== mYear) {
        return false;
      }

      const mTitle = normalizeAwardText(m.title || "");
      if (aName && mTitle === aName) return true;

      // Match same-year composite honor milestone titles that explicitly name a full decoration verbatim
      if (m.category === "honor" && escapedNameRegex && escapedNameRegex.test(mTitle)) {
        return true;
      }

      // Require specific decoration-name or named-incident evidence (never two shared generic words alone)
      if (m.category === "honor" && awardSpecificTokens.length > 0) {
        const awardClasses = extractAwardClassNouns(aName);
        const milestoneClasses = extractAwardClassNouns(mTitle);
        if (awardClasses.size > 0 && milestoneClasses.size > 0) {
          let sharesAwardClass = false;
          for (const cls of awardClasses) {
            if (milestoneClasses.has(cls)) {
              sharesAwardClass = true;
              break;
            }
          }
          if (!sharesAwardClass) {
            return false;
          }
        }

        const mTitleTokenSet = new Set(
          mTitle
            .replace(/[^a-z0-9\s]/g, " ")
            .split(/\s+/)
            .filter((tok) => (tok.length >= 4 || isNonYearNumericDesignator(tok)) && !GENERIC_HONOR_STOPWORDS.has(tok))
        );
        const uniqueAwardNameTokens = new Set(awardNameTokens);
        let sharedDecorationNameCount = 0;
        for (const tok of uniqueAwardNameTokens) {
          if (mTitleTokenSet.has(tok)) sharedDecorationNameCount++;
        }
        // Only treat shared decoration-name tokens as identical when the two titles share the complete
        // non-stopword decoration identity (prevents "Order of Saint George" matching "Order of Saint Michael and Saint George").
        if (
          uniqueAwardNameTokens.size >= 2 &&
          sharedDecorationNameCount === uniqueAwardNameTokens.size &&
          mTitleTokenSet.size === uniqueAwardNameTokens.size
        ) {
          return true;
        }
        let sharedSpecificCount = 0;
        let hasNumericDesignatorMatch = false;
        for (const tok of new Set(awardSpecificTokens)) {
          if (mTitleTokenSet.has(tok)) {
            sharedSpecificCount++;
            if (isNonYearNumericDesignator(tok)) hasNumericDesignatorMatch = true;
          }
        }
        if (sharedSpecificCount >= 2 && hasNumericDesignatorMatch) {
          return true;
        }
      }
      return false;
    });
  });
}

/**
 * Checks whether a participant's attendance record qualifies as verified physical presence.
 * Filters out remote/virtual attendance, written statements, proxy attendance, and disputed presence.
 */
export function isPhysicalConfirmedParticipant(p: {
  attendanceMode?: string;
  presenceConfidence?: string;
  fromMismatchedMerge?: boolean;
  notes?: string | null;
  remoteLocation?: unknown;
}): boolean {
  if (p.fromMismatchedMerge || p.notes === "merged-candidate-mismatch") {
    return false;
  }
  if (p.remoteLocation) {
    return false;
  }
  const isPhysical = !p.attendanceMode || p.attendanceMode === "physical";
  const isNotDisputed = !p.presenceConfidence || p.presenceConfidence !== "disputed";
  return isPhysical && isNotDisputed;
}

/**
 * Discovers the top physical, undisputed co-attendee for a primary figure across verified historical events.
 *
 * Edge cases handled:
 * - Empty events or empty people list: returns fallback (next person or undefined)
 * - Self-pairs: strictly excludes Person A by id and slug from being selected as Person B
 * - Disputed or remote presences: filtered out so only physical confirmed meetings count toward co-attendance
 * - Zero co-attendees: gracefully falls back to the next distinct person in the register (or undefined)
 */
export interface FindTopCoAttendeeOptions {
  target?: string | PersonRecord | null;
  people: PersonRecord[];
  events: EventRecord[];
}

export function findTopCoAttendee(options: FindTopCoAttendeeOptions): string | undefined;
export function findTopCoAttendee(
  target: string | PersonRecord | undefined | null,
  people?: PersonRecord[],
  events?: EventRecord[]
): string | undefined;
export function findTopCoAttendee(
  optionsOrTarget: FindTopCoAttendeeOptions | string | PersonRecord | undefined | null,
  arg2?: PersonRecord[] | EventRecord[],
  arg3?: PersonRecord[] | EventRecord[]
): string | undefined {
  let target: string | PersonRecord | undefined | null;
  let people: PersonRecord[] = [];
  let events: EventRecord[] = [];

  if (
    optionsOrTarget &&
    typeof optionsOrTarget === "object" &&
    "people" in optionsOrTarget &&
    "events" in optionsOrTarget
  ) {
    target = optionsOrTarget.target;
    people = Array.isArray(optionsOrTarget.people) ? optionsOrTarget.people : [];
    events = Array.isArray(optionsOrTarget.events) ? optionsOrTarget.events : [];
  } else {
    target = optionsOrTarget as string | PersonRecord | undefined;
    const isArg2People =
      Array.isArray(arg2) &&
      arg2.length > 0 &&
      ("canonicalName" in (arg2[0] as object) || "notabilityBasis" in (arg2[0] as object));
    const isArg3People =
      Array.isArray(arg3) &&
      arg3.length > 0 &&
      ("canonicalName" in (arg3[0] as object) || "notabilityBasis" in (arg3[0] as object));

    people = isArg2People
      ? (arg2 as PersonRecord[])
      : isArg3People
        ? (arg3 as PersonRecord[])
        : ((arg2 as PersonRecord[]) || []);

    events = isArg2People
      ? (arg3 as EventRecord[])
      : isArg3People
        ? ((arg2 as EventRecord[]) || [])
        : ((arg3 as EventRecord[]) || (arg2 as EventRecord[]) || []);
  }

  if (!target || events.length === 0) {
    const targetSlug = typeof target === "string" ? target : target?.slug;
    const targetId = typeof target === "string" ? target : target?.id;
    return people.length > 1 ? people.find((p) => p.slug !== targetSlug && p.id !== targetId)?.slug : undefined;
  }

  const targetSlug = typeof target === "string" ? target : target.slug;
  const targetId = typeof target === "string" ? target : target.id;
  const coCounts = new Map<string, number>();

  for (const e of events) {
    const participants = (e.participants || []).filter(isPhysicalConfirmedParticipant);
    const hasTarget = participants.some(
      (p) => p.personId === targetId || p.personId === targetSlug || p.slug === targetSlug || p.slug === targetId
    );

    if (hasTarget) {
      for (const p of participants) {
        const pId = p.personId;
        const pSlug = p.slug;
        const isSelf =
          pId === targetId ||
          pId === targetSlug ||
          pSlug === targetSlug ||
          pSlug === targetId;

        if (!isSelf && (pSlug || pId)) {
          const key = pSlug || pId;
          coCounts.set(key, (coCounts.get(key) || 0) + 1);
        }
      }
    }
  }

  if (coCounts.size > 0) {
    const personLookup = new Map<string, PersonRecord>();
    for (const p of people) {
      if (p.slug && !personLookup.has(p.slug)) personLookup.set(p.slug, p);
      if (p.id && !personLookup.has(p.id)) personLookup.set(p.id, p);
    }

    const sortedCoAttendees = Array.from(coCounts.entries()).sort((a, b) => b[1] - a[1]);
    for (const [candidateKey] of sortedCoAttendees) {
      const matched = personLookup.get(candidateKey);
      if (matched && matched.slug !== targetSlug && matched.id !== targetId) {
        return matched.slug;
      }
    }
  }

  // Graceful fallback: return the next distinct person in the register if no co-attendees exist
  return people.find((p) => p.slug !== targetSlug && p.id !== targetId)?.slug;
}

/**
 * Deterministically sanitizes place, city, and country strings into URL-safe canonical slugs.
 */
export function sanitizePlaceSlug(str: string): string {
  return (
    str
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "") || "unknown"
  );
}

function foldLocationDiacritics(str: string): string {
  return str
    .toLowerCase()
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ð/g, "d")
    .replace(/þ/g, "th")
    .replace(/æ/g, "ae")
    .replace(/œ/g, "oe")
    .replace(/ß/g, "ss")
    .replace(/ø/g, "o")
    .replace(/ł/g, "l")
    .replace(/đ/g, "d")
    .replace(/ı/g, "i");
}

const MULTI_WORD_STATE_SUFFIX_RE =
  /,\s*(?:new\s+york|north\s+carolina|south\s+carolina|new\s+jersey|new\s+mexico|new\s+hampshire|west\s+virginia|rhode\s+island|north\s+dakota|south\s+dakota|district\s+of\s+columbia|[a-z]{2}|[a-z]+)$/i;

/**
 * Deterministically computes the canonical city slug for a given country and city.
 * Normalizes city aliases (e.g. "Washington", "Washington DC", "Washington, D.C." -> "washington-d-c")
 * and folds diacritics (e.g. "Zürich" and "Zurich" -> "switzerland-zurich")
 * so client filters and server hierarchy nodes produce identical slugs.
 */
export function getCanonicalCitySlug(country?: string | null, city?: string | null): string {
  const rawCountry = foldLocationDiacritics(country || "unknown");
  const countrySlug = sanitizePlaceSlug(rawCountry);
  const rawCity = (city || "unknown").trim();
  const strippedSuffix = rawCity.replace(MULTI_WORD_STATE_SUFFIX_RE, "").trim();
  let normalizedCity = foldLocationDiacritics(strippedSuffix || "unknown");
  const cleanedAliasKey = normalizedCity.replace(/[.,]/g, " ").replace(/\s+/g, " ").trim();

  if (
    normalizedCity === "washington" ||
    cleanedAliasKey === "washington dc" ||
    cleanedAliasKey === "washington d c" ||
    cleanedAliasKey === "district of columbia"
  ) {
    normalizedCity = "washington-d-c";
  } else if (normalizedCity === "reykjavik") {
    normalizedCity = "reykjavik";
  } else if (normalizedCity === "keflavik") {
    normalizedCity = "keflavik";
  } else if (cleanedAliasKey === "lod area") {
    normalizedCity = "lod";
  } else if (normalizedCity === "wye") {
    normalizedCity = "queenstown";
  } else if (
    normalizedCity === "nyc" ||
    cleanedAliasKey === "new york" ||
    cleanedAliasKey === "new york city"
  ) {
    normalizedCity = "new-york-city";
  } else if (normalizedCity === "la" || cleanedAliasKey === "los angeles") {
    normalizedCity = "los-angeles";
  } else if (normalizedCity === "westminster" || cleanedAliasKey === "city of westminster") {
    normalizedCity = "london";
  } else if (
    cleanedAliasKey === "the hague" ||
    normalizedCity === "'s-gravenhage" ||
    cleanedAliasKey === "s-gravenhage" ||
    cleanedAliasKey === "den haag"
  ) {
    normalizedCity = "the-hague";
  }
  return `${countrySlug}-${sanitizePlaceSlug(normalizedCity)}`;
}

const BARE_UNIT_DESIGNATOR_RE =
  /^(?:(?:suite|ste|apt|apartment|unit|floor|room|rm|flat|building|bldg|wing|tower|block|lot|no\.?|po\s*box|p\.o\.\s*box|box)(?:\s*#)?|#)$/i;

const US_STATE_ABBR_SET = new Set([
  "al", "ak", "az", "ar", "ca", "co", "ct", "de", "fl", "ga",
  "hi", "id", "il", "in", "ia", "ks", "ky", "la", "me", "md",
  "ma", "mi", "mn", "ms", "mo", "mt", "ne", "nv", "nh", "nj",
  "nm", "ny", "nc", "nd", "oh", "ok", "or", "pa", "ri", "sc",
  "sd", "tn", "tx", "ut", "vt", "va", "wa", "wv", "wi", "wy", "dc",
]);

function stripTrailingPostalSuffix(segment: string): string {
  const trimmed = segment.trim();
  // Strip European leading 4-5 digit postcode on city locality segments (e.g. "75008 Paris" -> "Paris")
  // Never strip 4-5 digit street numbers from road names (e.g. "1100 S Ocean Blvd").
  const leadingEuro = trimmed.match(/^\d{4,5}\s+([a-z\u00c0-\u024f][a-z\u00c0-\u024f\s'-]{1,})$/i);
  if (leadingEuro && !/\b(?:st|ave|avenue|rd|road|blvd|boulevard|dr|drive|ln|lane|way|pl|place|street|pkwy|parkway|ct|court|cir|circle|ter|terrace|sq|square|hwy|highway|nw|ne|sw|se|rue|strasse|platz|allee|via|calle|quai|corso|viale)\b/i.test(leadingEuro[1])) {
    return leadingEuro[1].trim();
  }
  const m = trimmed.match(/^(.+?)\s+(?:[a-z]{1,2}\d[a-z\d]?\s*\d[a-z]{2}|\d{5}(?:-\d{4})?)$/i);
  if (!m) return trimmed;
  const prefix = m[1].trim();
  const isUsStateZip = US_STATE_ABBR_SET.has(prefix.toLowerCase()) && /\d{5}(?:-\d{4})?$/.test(trimmed);
  if (!isUsStateZip) {
    if (!/[a-z]/i.test(prefix) || BARE_UNIT_DESIGNATOR_RE.test(prefix)) {
      return trimmed;
    }
    // Preserve trailing 5-digit house/building number when it is the sole number in a street segment
    // (e.g. "Bahnhofstrasse 10001" vs "Bahnhofstrasse 10002"), except for UK postcodes or city+state suffixes.
    const suffix = trimmed.slice(prefix.length).trim();
    if (/^\d{5}(?:-\d{4})?$/.test(suffix) && !/\d/.test(prefix) && !/\s/.test(prefix)) {
      return trimmed;
    }
  }
  return prefix;
}

const SUB_UNIT_DESIGNATOR_RE =
  /^(?:(?:suite|apt|apartment|unit|floor|room|flat|building|bldg)\b\.?|ste\b(?!-)\.?|(?:#(?:\s+(?=\S)|\b))|(?:fl|rm|no)\b\.?\s+(?:(?:#\s*)?\d+[a-z0-9-]*|[a-z](?:\d+[a-z0-9-]*)?|[ivx]{1,4})(?:\s|$)|(?:wing|tower|block|lot)\b\.?\s+(?:(?:#\s*)?\d+[a-z0-9-]*|[a-z](?:\d+[a-z0-9-]*)?|[ivx]{1,4}|north|south|east|west|central)(?:\s|$))/i;

const KNOWN_COUNTRY_LOCALITY_IDS = new Set([
  "united-states",
  "united-kingdom",
  "loc-israel",
  "loc-france",
  "loc-germany",
  "loc-spain",
  "loc-italy",
  "loc-canada",
  "loc-australia",
  "loc-switzerland",
  "loc-netherlands",
  "loc-belgium",
  "loc-russia",
  "loc-china",
  "loc-japan",
  "loc-egypt",
  "loc-jordan",
  "loc-saudi-arabia",
  "loc-qatar",
  "loc-iran",
  "loc-turkey",
  "loc-poland",
  "loc-austria",
  "loc-sweden",
  "loc-norway",
  "loc-denmark",
  "loc-iceland",
  "loc-ireland",
  "loc-uae",
  "loc-united-arab-emirates",
  "loc-lebanon",
  "loc-syria",
  "loc-iraq",
  "loc-palestine",
]);

function splitStreetAndLocalitySegments(normalized: string): {
  core: string;
  trailingSegments: string[];
} {
  const parts = normalized.split(",").map((p) => p.trim()).filter(Boolean);
  const firstSegment = parts[0] || normalized;
  return {
    core: stripTrailingPostalSuffix(firstSegment),
    trailingSegments: parts.slice(1).map((p) => stripTrailingPostalSuffix(p)).filter(Boolean),
  };
}

/**
 * Extracts the core street segment (before comma-delimited locality/postal suffixes)
 * for prefix-based database candidate queries while keeping street numbers intact.
 */
export function extractStreetAddressCore(address?: string | null): string {
  if (!address) return "";
  const trimmed = address.replace(/\s+/g, " ").trim();
  if (!trimmed) return "";
  const firstCommaIdx = trimmed.indexOf(",");
  const head = firstCommaIdx === -1 ? trimmed : trimmed.slice(0, firstCommaIdx).trim();
  return stripTrailingPostalSuffix(head) || trimmed;
}

function normalizeAddressLocalityIdentity(rawSeg: string): string {
  const cleaned = stripTrailingPostalSuffix(rawSeg.replace(/\s+/g, " ").trim());
  if (!cleaned) return "";
  const folded = foldLocationDiacritics(cleaned);
  const key = folded.replace(/[.,]/g, " ").replace(/\s+/g, " ").trim();
  if (
    key === "us" ||
    key === "usa" ||
    key === "u s" ||
    key === "u s a" ||
    key === "united states" ||
    key === "united states of america"
  ) {
    return "united-states";
  }
  if (
    key === "uk" ||
    key === "u k" ||
    key === "great britain" ||
    key === "united kingdom"
  ) {
    return "united-kingdom";
  }
  const canonical = getCanonicalCitySlug("loc", folded);
  if (canonical === "loc-unknown" || /[^\u0020-\u007e]/.test(folded)) {
    const unicodeKey = folded
      .normalize("NFKC")
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-|-$/g, "");
    if (unicodeKey) {
      return `loc-u-${unicodeKey}`;
    }
  }
  return canonical;
}

/**
 * Compares two street address strings by normalized street identity rather than substring containment,
 * keeping distinct street numbers (e.g. "10" vs "110", "Bahnhofstrasse 1" vs "Bahnhofstrasse 10") separate
 * while symmetrically supporting bare streets against comma- or postcode-suffixed locality records.
 */
export function matchesStreetAddressIdentity(
  candidateAddress?: string | null,
  targetStreetAddress?: string | null,
  knownLocalities?: Array<string | null | undefined>
): boolean {
  if (!candidateAddress || !targetStreetAddress) return false;
  const normCandFull = foldLocationDiacritics(candidateAddress).replace(/\s+/g, " ").trim();
  const normTargetFull = foldLocationDiacritics(targetStreetAddress).replace(/\s+/g, " ").trim();
  if (!normCandFull || !normTargetFull) return false;

  if (normCandFull === normTargetFull) return true;

  const candParts = splitStreetAndLocalitySegments(normCandFull);
  const targetParts = splitStreetAndLocalitySegments(normTargetFull);

  if (!candParts.core || !targetParts.core || candParts.core !== targetParts.core) {
    return false;
  }

  const localitySet = new Set<string>();
  if (Array.isArray(knownLocalities)) {
    for (const loc of knownLocalities) {
      if (!loc || typeof loc !== "string") continue;
      const foldedFull = stripTrailingPostalSuffix(foldLocationDiacritics(loc).replace(/\s+/g, " ").trim());
      if (foldedFull) localitySet.add(foldedFull);
      for (const piece of loc.split(",")) {
        const foldedPiece = stripTrailingPostalSuffix(foldLocationDiacritics(piece).replace(/\s+/g, " ").trim());
        if (foldedPiece) localitySet.add(foldedPiece);
      }
    }
  }

  const isSubUnitSegment = (seg: string): boolean => {
    const cleaned = seg.replace(/\s+/g, " ").trim();
    if (!cleaned || localitySet.has(cleaned)) return false;
    return SUB_UNIT_DESIGNATOR_RE.test(cleaned);
  };

  const candSubUnits = candParts.trailingSegments.filter(isSubUnitSegment);
  const targetSubUnits = targetParts.trailingSegments.filter(isSubUnitSegment);

  if (candSubUnits.length !== targetSubUnits.length) {
    return false;
  }

  if (!candSubUnits.every((seg, idx) => seg === targetSubUnits[idx])) {
    return false;
  }

  const candRawLocalities = candParts.trailingSegments
    .filter((seg) => !isSubUnitSegment(seg))
    .map((seg) => stripTrailingPostalSuffix(foldLocationDiacritics(seg).replace(/\s+/g, " ").trim()).toLowerCase())
    .filter(Boolean);
  const targetRawLocalities = targetParts.trailingSegments
    .filter((seg) => !isSubUnitSegment(seg))
    .map((seg) => stripTrailingPostalSuffix(foldLocationDiacritics(seg).replace(/\s+/g, " ").trim()).toLowerCase())
    .filter(Boolean);

  const candUsStates = candRawLocalities.filter((seg) => US_STATE_ABBR_SET.has(seg));
  const targetUsStates = targetRawLocalities.filter((seg) => US_STATE_ABBR_SET.has(seg));
  if (candUsStates.length > 0 && targetUsStates.length > 0 && !candUsStates.some((st) => targetUsStates.includes(st))) {
    return false;
  }

  const candLocalities = candRawLocalities
    .map(normalizeAddressLocalityIdentity)
    .filter(Boolean);
  const targetLocalities = targetRawLocalities
    .map(normalizeAddressLocalityIdentity)
    .filter(Boolean);

  if (candLocalities.length > 0 && targetLocalities.length > 0) {
    const candNonCountry = candLocalities.filter((cl) => !KNOWN_COUNTRY_LOCALITY_IDS.has(cl));
    const targetNonCountry = targetLocalities.filter((tl) => !KNOWN_COUNTRY_LOCALITY_IDS.has(tl));
    if (candNonCountry.length > 0 && targetNonCountry.length > 0) {
      return candNonCountry.some((cl) => targetNonCountry.some((tl) => cl === tl));
    }
    return candLocalities.some((cl) => targetLocalities.some((tl) => cl === tl));
  }

  return true;
}
