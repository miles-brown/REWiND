import { createClient } from "@/lib/supabase/server";
import { getEvents, getEventsByIds } from "./events";
import type {
  AddressNode,
  CityNode,
  CountryNode,
  EventRecord,
  GeographicHierarchySummary,
  GeographicHierarchyTree,
  PlaceRecord,
  VenueNode,
} from "./types";

/**
 * Authoritative WGS-84 coordinate gazetteer for verified cities, diplomatic venues, and geographical landmarks.
 * Format: [latitude, longitude]
 */
export const GLOBAL_GAZETTEER_COORDINATES: Record<string, [number, number]> = {
  // Diplomatic & Governmental Venues
  "the white house": [38.8977, -77.0365],
  "white house": [38.8977, -77.0365],
  "united states capitol": [38.8899, -77.0090],
  "us capitol": [38.8899, -77.0090],
  "united nations headquarters": [40.7499, -73.9674],
  "un headquarters": [40.7499, -73.9674],
  "the knesset": [31.7766, 35.2052],
  "knesset": [31.7766, 35.2052],
  "prime minister's office": [31.7818, 35.2012],
  "prime minister’s office": [31.7818, 35.2012],
  "camp david": [39.6483, -77.4639],
  "wye river conference center": [38.9440, -76.0810],
  "mar-a-lago club": [26.6771, -80.0370],
  "mar-a-lago": [26.6771, -80.0370],
  "royal palace of madrid": [40.4179, -3.7143],
  "royal palace of madrid (palacio real)": [40.4179, -3.7143],
  "palacio real de madrid": [40.4179, -3.7143],
  "palacio real": [40.4179, -3.7143],
  "palacio de la zarzuela": [40.4808, -3.8017],
  "palacio de las cortes": [40.4165, -3.6968],
  "palacio de las cortes (congreso de los diputados)": [40.4165, -3.6968],
  "10 downing street": [51.5034, -0.1276],
  "foreign and commonwealth office": [51.5028, -0.1281],
  "foreign, commonwealth & development office": [51.5028, -0.1281],
  "foreign office, whitehall": [51.5028, -0.1281],
  "buckingham palace": [51.5014, -0.1419],
  "clarence house": [51.5042, -0.1386],
  "windsor castle": [51.4839, -0.6044],
  "westminster abbey": [51.4993, -0.1273],
  "palace of westminster": [51.4995, -0.1248],
  "elysee palace": [48.8704, 2.3168],
  "palace of versailles": [48.8049, 2.1204],
  "palais du luxembourg": [48.8482, 2.3371],
  "cathedrale saint-louis des invalides": [48.8550, 2.3125],
  "arc de triomphe": [48.8738, 2.2950],
  "omaha beach memorial tribune": [49.3697, -0.8711],
  "bellevue palace": [52.5175, 13.3533],
  "bellevue palace (schloss bellevue)": [52.5175, 13.3533],
  "reichstag building": [52.5186, 13.3762],
  "reichstag building (bundestag)": [52.5186, 13.3762],
  "palace of justice": [49.4547, 11.0478],
  "royal palace of brussels": [50.8417, 4.3625],
  "royal palace of brussels (palais royal)": [50.8417, 4.3625],
  "chateau de laeken": [50.8863, 4.3601],
  "chateau du belvedere": [50.8872, 4.3547],
  "palace of the nation": [50.8466, 4.3644],
  "palace of the nation (belgian federal parliament)": [50.8466, 4.3644],
  "adelaide cottage": [51.4822, -0.5894],
  "adelaide cottage, windsor home park": [51.4822, -0.5894],
  "paleis huis ten bosch": [52.0931, 4.3439],
  "kasteel drakensteyn": [52.1794, 5.2239],
  "peace palace": [52.0866, 4.2956],
  "international criminal court": [52.1064, 4.3168],
  "de nieuwe kerk": [52.3738, 4.8917],
  "de nieuwe kerk amsterdam": [52.3738, 4.8917],
  "amalienborg palace": [55.6841, 12.5931],
  "christiansborg palace": [55.6761, 12.5805],
  "royal palace of stockholm": [59.3268, 18.0717],
  "royal palace of stockholm (stockholms slott)": [59.3268, 18.0717],
  "drottningholm palace": [59.3217, 17.8869],
  "drottningholm palace (drottningholms slott)": [59.3217, 17.8869],
  "stockholm concert hall": [59.3347, 18.0628],
  "stockholm concert hall (konserthuset)": [59.3347, 18.0628],
  "stockholm city hall": [59.3275, 18.0543],
  "stockholm city hall (stadshuset)": [59.3275, 18.0543],
  "palais princier de monaco": [43.7311, 7.4206],
  "palais princier": [43.7311, 7.4206],
  "prince's palace of monaco": [43.7311, 7.4206],
  "cour d'honneur du palais princier": [43.7311, 7.4206],
  "schloss vaduz": [47.1394, 9.5244],
  "schloss vaduz (vaduz castle)": [47.1394, 9.5244],
  "notre-dame cathedral of luxembourg": [49.6097, 6.1314],
  "royal palace of bucharest": [44.4395, 26.0963],
  "royal palace of bucharest (palatul regal)": [44.4395, 26.0963],
  "elisabeta palace": [44.4721, 26.0792],
  "elisabeta palace (palatul elisabeta)": [44.4721, 26.0792],
  "curtea de arges royal cathedral": [45.1569, 24.6750],
  "national palace of mafra": [38.9372, -9.3267],
  "national palace of mafra (basilica of mafra)": [38.9372, -9.3267],
  "metropolitan cathedral of athens": [37.9753, 23.7301],
  "metropolitan cathedral of athens (mitropoli)": [37.9753, 23.7301],
  "saint isaac's cathedral": [59.9341, 30.3061],
  "the royal palace (kraljevski dvor)": [44.7633, 20.4503],
  "royal compound (kraljevski dvor)": [44.7633, 20.4503],
  "royal palace of belgrade": [44.7633, 20.4503],
  "royal palace of belgrade (kraljevski dvor)": [44.7633, 20.4503],
  "kraljevski dvor": [44.7633, 20.4503],
  "oslo city hall": [59.9118, 10.7335],
  "oslo city hall (oslo radhus)": [59.9118, 10.7335],
  "university of oslo": [59.9157, 10.7369],
  "hofdi house": [64.1465, -21.9066],
  "villa fleur d'eau": [46.2410, 6.1950],
  "palais des nations": [46.2266, 6.1408],
  "palais coburg": [48.2057, 16.3768],
  "diaoyutai state guesthouse": [39.9167, 116.3264],
  "great hall of the people": [39.9028, 116.3872],
  "food and agriculture organization (fao) headquarters": [41.8833, 12.4908],
  "phoenicia intercontinental hotel": [33.9011, 35.4958],
  "independence hall (dizengoff house)": [32.0628, 34.7709],
  "gerard bechar center (beit ha'am)": [31.7808, 35.2144],
  "kedma hotel isrotel": [30.8715, 34.7892],
  "united states naval academy": [38.9822, -76.4839],
  "new york city building (flushing meadows)": [40.7458, -73.8467],
  "mount herzl": [31.7744, 35.1806],
  "yad vashem": [31.7742, 35.1754],
  "weizmann institute of science": [31.9056, 34.8094],
  "770 eastern parkway": [40.6689, -73.9427],
  "national press club": [38.8972, -77.0315],
  "ben gurion international airport": [32.0005, 34.8707],
  "ben-gurion international airport": [32.0005, 34.8707],
  "joint base andrews": [38.8108, -76.8670],
  "king hussein international airport": [29.6116, 35.0181],
  "king khalid international airport": [24.9576, 46.6988],
  "cairo international airport": [30.1219, 31.4056],
  "wadi araba border crossing": [29.5786, 34.9781],

  // Cities & Districts
  "jerusalem": [31.7683, 35.2137],
  "tel aviv": [32.0853, 34.7818],
  "lod area": [31.9870, 34.8860],
  "lod": [31.9514, 34.8881],
  "rehovot": [31.8928, 34.8113],
  "erez": [31.5608, 34.5678],
  "gaza": [31.5017, 34.4668],
  "maale adumim": [31.7772, 35.2979],
  "ma'ale adumim": [31.7772, 35.2979],
  "haifa": [32.7940, 34.9896],
  "beersheba": [31.2529, 34.7915],
  "ramallah": [31.9038, 35.2034],
  "sde boker": [30.8715, 34.7892],
  "new york": [40.7128, -74.0060],
  "brooklyn": [40.6782, -73.9442],
  "washington": [38.9072, -77.0369],
  "washington dc": [38.9072, -77.0369],
  "washington, d.c.": [38.9072, -77.0369],
  "annapolis": [38.9784, -76.4922],
  "palm beach": [26.7056, -80.0364],
  "thurmont": [39.6240, -77.4147],
  "queenstown": [38.9904, -76.1583],
  "wye": [38.9440, -76.0810],
  "london": [51.5072, -0.1276],
  "windsor": [51.4839, -0.6044],
  "paris": [48.8566, 2.3522],
  "versailles": [48.8049, 2.1204],
  "saint-laurent-sur-mer": [49.3697, -0.8711],
  "madrid": [40.4168, -3.7038],
  "cairo": [30.0444, 31.2357],
  "tokyo": [35.6762, 139.6503],
  "moscow": [55.7558, 37.6173],
  "saint petersburg": [59.9343, 30.3351],
  "bucharest": [44.4268, 26.1025],
  "curtea de arges": [45.1569, 24.6750],
  "mexico city": [19.4326, -99.1332],
  "rome": [41.9028, 12.4964],
  "berlin": [52.5200, 13.4050],
  "nuremberg": [49.4521, 11.0767],
  "geneva": [46.2044, 6.1432],
  "brussels": [50.8503, 4.3517],
  "vienna": [48.2082, 16.3738],
  "amsterdam": [52.3676, 4.9041],
  "the hague": [52.0705, 4.3007],
  "copenhagen": [55.6761, 12.5683],
  "stockholm": [59.3293, 18.0686],
  "oslo": [59.9139, 10.7522],
  "reykjavik": [64.1466, -21.9426],
  "monaco-ville": [43.7311, 7.4206],
  "vaduz": [47.1410, 9.5209],
  "luxembourg city": [49.6116, 6.1319],
  "athens": [37.9838, 23.7275],
  "mafra": [38.9372, -9.3267],
  "belgrade": [44.7866, 20.4489],
  "riyadh": [24.7136, 46.6753],
  "doha": [25.2854, 51.5310],
  "abu dhabi": [24.4539, 54.3773],
  "dubai": [25.2048, 55.2708],
  "amman": [31.9454, 35.9284],
  "aqaba": [29.5320, 35.0063],
  "beirut": [33.8938, 35.5018],
  "ankara": [39.9334, 32.8597],
  "istanbul": [41.0082, 28.9784],
  "beijing": [39.9042, 116.4074],
  "singapore": [1.3521, 103.8198],
  "seoul": [37.5665, 126.9780],
  "ottawa": [45.4215, -75.6972],
  "canberra": [-35.2809, 149.1300],
  "sydney": [-33.8688, 151.2093],
  "oxford": [51.7520, -1.2577],
  "hackensack": [40.8859, -74.0435],
  "englewood": [40.8929, -73.9726],
  "the oxford union society": [51.7533, -1.2602],
  "the oxford union": [51.7533, -1.2602],
  "oxford union": [51.7533, -1.2602],
  "bergen county board of elections": [40.8804, -74.0435],
  "dirksen senate office building": [38.8929, -77.0049],
  "dirksen building": [38.8929, -77.0049],
  "akureyri": [65.6835, -18.0878],
  "florence": [43.7696, 11.2558],
  "ferrara": [44.8381, 11.6198],
  "east rutherford": [40.8337, -74.0971],
  "miami beach": [25.7907, -80.1300],
  "dam square": [52.3731, 4.8926],
  "times square": [40.7580, -73.9855],
  "rockefeller center ice rink": [40.7587, -73.9787],
  "washington square park": [40.7308, -73.9973],
  "rockefeller plaza": [40.7587, -73.9787],
  "stephansplatz": [48.2085, 16.3731],
  "federal press conference center": [52.5222, 13.3805],
  "midtown south precinct perimeter": [40.7533, -73.9944],
  "metlife stadium": [40.8128, -74.0742],
  "pier 45 at hudson river park": [40.7336, -74.0116],
  "keflavík international airport": [63.9850, -22.6056],
  "keflavik international airport": [63.9850, -22.6056],
  "hafnarstræti pedestrian center": [65.6835, -18.0878],
  "hafnarstraeti pedestrian center": [65.6835, -18.0878],
  "bar 22": [64.1458, -21.9298],
  "bankastræti": [64.1466, -21.9340],
  "bankastraeti": [64.1466, -21.9340],
  "talktv studio": [51.5055, -0.0867],
  "talktv studio (the news building)": [51.5055, -0.0867],
  "ferrara historic synagogue complex": [44.8353, 11.6198],
  "piazza del duomo": [43.7731, 11.2560],
  "fontainebleau miami beach": [25.8178, -80.1224],
  "plaza de zocodover historic quarter": [39.8596, -4.0242],
  "coogee synagogue perimeter": [-33.9189, 151.2547],
  "sydney cbd civic center": [-33.8732, 151.2069],
  "midtown manhattan commercial corridor": [40.7549, -73.9840],
  "cnn broadcast studios (time warner center)": [40.7685, -73.9832],
  "cnn studio": [40.7685, -73.9832],
  "cnn remote studio": [40.7685, -73.9832],
  "fox news headquarters (1211 avenue of the americas)": [40.7586, -73.9818],
  "fox news studio": [40.7586, -73.9818],
  "cnn washington bureau": [38.9004, -77.0062],
  "cnn washington studio": [38.9004, -77.0062],
  "fox news washington bureau": [38.8953, -77.0094],
  "c-span washington broadcast studios": [38.8953, -77.0094],
  "c-span studio": [38.8953, -77.0094],
  "bloomberg television studios (731 lexington avenue)": [40.7616, -73.9680],
  "charlie rose studio": [40.7616, -73.9680],
  "wnet tisch studios (lincoln center)": [40.7736, -73.9822],
  "firing line studio": [40.7736, -73.9822],
  "abc news headquarters (77 west 66th street)": [40.7738, -73.9800],
  "newsmax media new york bureau": [40.7556, -73.9712],
  "full send podcast studios": [25.7617, -80.1918],
  "triggernometry broadcast studio": [51.5072, -0.1276],
  "jerusalem capital studios (jcs)": [31.7891, 35.2032],
  "israeli broadcasting authority (iba) television house": [31.7912, 35.2015],
  "kol israel broadcasting complex": [31.7820, 35.2215],
  "reshet 13 broadcast studios (ramat hahayal)": [32.1098, 34.8402],
  "herzliya studios (ulpanei herzliya)": [32.1624, 34.8447],
  "jerusalem international convention center (binyanei hauma)": [31.7865, 35.2027],
  "ministry of foreign affairs of israel": [31.7805, 35.1995],
  "ministry of finance of israel": [31.7812, 35.2025],
  "expo tel aviv (tel aviv convention center)": [32.1053, 34.8069],
  "palace of the parliament (palatul parlamentului)": [44.4275, 26.0875],
  "secretariat of foreign affairs (sre tlatelolco)": [19.4352, -99.1444],
  "ministry of foreign affairs of the russian federation": [55.7463, 37.5844],
  "ittihadiya palace (heliopolis palace)": [30.0886, 31.3194],
  "now 14 washington bureau": [38.8972, -77.0315],
  "washington hilton (international ballroom)": [38.9163, -77.0452],
  "the washington institute for near east policy": [38.9042, -77.0435],
  "zion square": [31.7828, 35.2185],
  "erez border terminal": [31.5583, 34.5444],
  "foreign correspondents' club of japan": [35.6748, 139.7618],
  "jerusalem hilton hotel": [31.7865, 35.2023],
  "lauder-reut educational complex": [44.4312, 26.1135],
  "ma'ale adumim municipal complex": [31.7917, 35.2972],
};

/**
 * Authoritative structural gazetteer metadata linking venues to physical street addresses,
 * cities, sovereign countries, and specific venue sub-areas.
 */
export interface GazetteerVenueMetadata {
  canonicalVenue: string;
  venueType: string;
  streetAddress?: string | null;
  district?: string;
  city: string;
  country: string;
  countryCode: string;
  latitude: number;
  longitude: number;
  venueAreas?: Array<{ id: string; name: string; areaType: string }>;
  isMobileVessel?: boolean;
  homeBasePlaceId?: string | null;
  vesselType?: string | null;
}

export const GLOBAL_GAZETTEER_METADATA: Record<string, GazetteerVenueMetadata> = {
  "the white house": {
    canonicalVenue: "The White House",
    venueType: "executive-residence",
    streetAddress: "1600 Pennsylvania Avenue NW",
    district: "Downtown",
    city: "Washington, D.C.",
    country: "United States",
    countryCode: "US",
    latitude: 38.8977,
    longitude: -77.0365,
    venueAreas: [
      { id: "area-wh-oval-office", name: "Oval Office", areaType: "room" },
      { id: "area-wh-state-dining", name: "State Dining Room", areaType: "hall" },
      { id: "area-wh-rose-garden", name: "Rose Garden", areaType: "outdoor" },
      { id: "area-wh-cabinet-room", name: "Cabinet Room", areaType: "room" },
      { id: "area-wh-east-room", name: "East Room", areaType: "hall" },
      { id: "area-wh-diplo-reception", name: "Diplomatic Reception Room", areaType: "room" },
      { id: "area-wh-south-lawn", name: "South Lawn", areaType: "outdoor" },
      { id: "area-wh-press-room", name: "James S. Brady Press Briefing Room", areaType: "room" },
    ],
  },
  "united states capitol": {
    canonicalVenue: "United States Capitol",
    venueType: "parliament",
    streetAddress: "First Street SE",
    district: "Capitol Hill",
    city: "Washington, D.C.",
    country: "United States",
    countryCode: "US",
    latitude: 38.8899,
    longitude: -77.0090,
    venueAreas: [
      { id: "area-capitol-house-chamber", name: "House of Representatives Chamber", areaType: "hall" },
      { id: "area-capitol-senate-chamber", name: "Senate Chamber", areaType: "hall" },
      { id: "area-capitol-rotunda", name: "Rotunda", areaType: "hall" },
      { id: "area-capitol-statuary-hall", name: "Statuary Hall", areaType: "hall" },
    ],
  },
  "united nations headquarters": {
    canonicalVenue: "United Nations Headquarters",
    venueType: "international-body",
    streetAddress: "405 East 42nd Street",
    district: "Turtle Bay, Manhattan",
    city: "New York",
    country: "United States",
    countryCode: "US",
    latitude: 40.7499,
    longitude: -73.9674,
    venueAreas: [
      { id: "area-un-ga-hall", name: "General Assembly Hall", areaType: "hall" },
      { id: "area-un-sc-chamber", name: "Security Council Chamber", areaType: "hall" },
      { id: "area-un-rostrum", name: "General Assembly Rostrum & Podium", areaType: "podium" },
      { id: "area-un-trusteeship", name: "Trusteeship Council Chamber", areaType: "hall" },
    ],
  },
  "the knesset": {
    canonicalVenue: "The Knesset",
    venueType: "parliament",
    streetAddress: "1 Kiryat Ben-Gurion",
    district: "Givat Ram",
    city: "Jerusalem",
    country: "Israel",
    countryCode: "IL",
    latitude: 31.7766,
    longitude: 35.2052,
    venueAreas: [
      { id: "area-knesset-plenary", name: "Knesset Plenary Hall", areaType: "hall" },
      { id: "area-knesset-speakers-chamber", name: "Speaker's Chamber", areaType: "room" },
    ],
  },
  "prime minister's office": {
    canonicalVenue: "Prime Minister's Office",
    venueType: "executive-residence",
    streetAddress: "3 Kaplan Street, Kiryat Ben-Gurion",
    district: "Givat Ram",
    city: "Jerusalem",
    country: "Israel",
    countryCode: "IL",
    latitude: 31.7818,
    longitude: 35.2012,
    venueAreas: [
      { id: "area-pmo-cabinet", name: "Cabinet Room", areaType: "room" },
      { id: "area-pmo-press", name: "Media Briefing Room", areaType: "room" },
    ],
  },
  "prime minister’s office": {
    canonicalVenue: "Prime Minister's Office",
    venueType: "executive-residence",
    streetAddress: "3 Kaplan Street, Kiryat Ben-Gurion",
    district: "Givat Ram",
    city: "Jerusalem",
    country: "Israel",
    countryCode: "IL",
    latitude: 31.7818,
    longitude: 35.2012,
  },
  "camp david": {
    canonicalVenue: "Camp David",
    venueType: "summit-center",
    streetAddress: "Naval Support Facility Thurmont, Catoctin Mountain Park",
    district: "Frederick County",
    city: "Thurmont",
    country: "United States",
    countryCode: "US",
    latitude: 39.6483,
    longitude: -77.4639,
    venueAreas: [
      { id: "area-cd-laurel", name: "Laurel Lodge", areaType: "room" },
      { id: "area-cd-aspen", name: "Aspen Lodge", areaType: "room" },
      { id: "area-cd-holly", name: "Holly Cabin", areaType: "room" },
    ],
  },
  "wye river conference center": {
    canonicalVenue: "Wye River Conference Center",
    venueType: "summit-center",
    streetAddress: "600 Wye River Road",
    district: "Queenstown",
    city: "Queenstown",
    country: "United States",
    countryCode: "US",
    latitude: 38.9440,
    longitude: -76.0810,
    venueAreas: [
      { id: "area-wye-houghton", name: "Houghton House", areaType: "hall" },
    ],
  },
  "mar-a-lago club": {
    canonicalVenue: "Mar-a-Lago Club",
    venueType: "executive-residence",
    streetAddress: "1100 S Ocean Blvd",
    district: "Palm Beach",
    city: "Palm Beach",
    country: "United States",
    countryCode: "US",
    latitude: 26.6771,
    longitude: -80.0370,
    venueAreas: [
      { id: "area-mal-ballroom", name: "Grand Ballroom", areaType: "hall" },
      { id: "area-mal-patio", name: "Dining Patio", areaType: "outdoor" },
    ],
  },
  "mar-a-lago": {
    canonicalVenue: "Mar-a-Lago Club",
    venueType: "executive-residence",
    streetAddress: "1100 S Ocean Blvd",
    district: "Palm Beach",
    city: "Palm Beach",
    country: "United States",
    countryCode: "US",
    latitude: 26.6771,
    longitude: -80.0370,
  },
  "royal palace of madrid": {
    canonicalVenue: "Royal Palace of Madrid (Palacio Real)",
    venueType: "official-residence",
    streetAddress: "Calle de Bailén s/n",
    district: "Centro",
    city: "Madrid",
    country: "Spain",
    countryCode: "ES",
    latitude: 40.4179,
    longitude: -3.7143,
    venueAreas: [
      { id: "area-madrid-columns", name: "Columns Room (Salón de Columnas)", areaType: "hall" },
      { id: "area-madrid-throne", name: "Throne Room (Salón del Trono)", areaType: "hall" },
      { id: "area-madrid-chapel", name: "Royal Chapel (Capilla Real)", areaType: "hall" },
    ],
  },
  "royal palace of madrid (palacio real)": {
    canonicalVenue: "Royal Palace of Madrid (Palacio Real)",
    venueType: "official-residence",
    streetAddress: "Calle de Bailén s/n",
    district: "Centro",
    city: "Madrid",
    country: "Spain",
    countryCode: "ES",
    latitude: 40.4179,
    longitude: -3.7143,
  },
  "palacio real": {
    canonicalVenue: "Royal Palace of Madrid (Palacio Real)",
    venueType: "official-residence",
    streetAddress: "Calle de Bailén s/n",
    district: "Centro",
    city: "Madrid",
    country: "Spain",
    countryCode: "ES",
    latitude: 40.4179,
    longitude: -3.7143,
  },
  "palacio de la zarzuela": {
    canonicalVenue: "Palacio de la Zarzuela",
    venueType: "official-residence",
    streetAddress: "Carretera del Pardo s/n",
    district: "Fuencarral-El Pardo",
    city: "Madrid",
    country: "Spain",
    countryCode: "ES",
    latitude: 40.4808,
    longitude: -3.8017,
    venueAreas: [
      { id: "area-zarzuela-prince-pavilion", name: "Prince's Pavilion (Pabellón del Príncipe)", areaType: "room" },
      { id: "area-zarzuela-audience-hall", name: "Royal Audience Hall", areaType: "hall" },
    ],
  },
  "palacio de las cortes": {
    canonicalVenue: "Palacio de las Cortes (Congreso de los Diputados)",
    venueType: "parliament",
    streetAddress: "Plaza de las Cortes 1",
    district: "Centro",
    city: "Madrid",
    country: "Spain",
    countryCode: "ES",
    latitude: 40.4165,
    longitude: -3.6968,
    venueAreas: [
      { id: "area-cortes-plenary", name: "Plenary Hall (Salón de Sesiones)", areaType: "hall" },
    ],
  },
  "palacio de las cortes (congreso de los diputados)": {
    canonicalVenue: "Palacio de las Cortes (Congreso de los Diputados)",
    venueType: "parliament",
    streetAddress: "Plaza de las Cortes 1",
    district: "Centro",
    city: "Madrid",
    country: "Spain",
    countryCode: "ES",
    latitude: 40.4165,
    longitude: -3.6968,
  },
  "10 downing street": {
    canonicalVenue: "10 Downing Street",
    venueType: "executive-residence",
    streetAddress: "10 Downing Street, Westminster",
    district: "Westminster",
    city: "London",
    country: "United Kingdom",
    countryCode: "GB",
    latitude: 51.5034,
    longitude: -0.1276,
    venueAreas: [
      { id: "area-downing-cabinet", name: "Cabinet Room", areaType: "room" },
      { id: "area-downing-pillared", name: "Pillared Room", areaType: "room" },
    ],
  },
  "foreign, commonwealth & development office": {
    canonicalVenue: "Foreign, Commonwealth & Development Office",
    venueType: "diplomatic-mission",
    streetAddress: "King Charles Street, Whitehall",
    district: "Westminster",
    city: "London",
    country: "United Kingdom",
    countryCode: "GB",
    latitude: 51.5028,
    longitude: -0.1281,
    venueAreas: [
      { id: "area-fcdo-locarno", name: "Locarno Suite", areaType: "hall" },
    ],
  },
  "foreign and commonwealth office": {
    canonicalVenue: "Foreign, Commonwealth & Development Office",
    venueType: "diplomatic-mission",
    streetAddress: "King Charles Street, Whitehall",
    district: "Westminster",
    city: "London",
    country: "United Kingdom",
    countryCode: "GB",
    latitude: 51.5028,
    longitude: -0.1281,
  },
  "buckingham palace": {
    canonicalVenue: "Buckingham Palace",
    venueType: "official-residence",
    streetAddress: "Buckingham Palace",
    district: "Westminster",
    city: "London",
    country: "United Kingdom",
    countryCode: "GB",
    latitude: 51.5014,
    longitude: -0.1419,
    venueAreas: [
      { id: "area-bp-throne", name: "Throne Room", areaType: "hall" },
      { id: "area-bp-ballroom", name: "Ballroom", areaType: "hall" },
      { id: "area-bp-music", name: "Music Room", areaType: "hall" },
      { id: "area-bp-balcony", name: "East Wing Balcony", areaType: "outdoor" },
    ],
  },
  "clarence house": {
    canonicalVenue: "Clarence House",
    venueType: "official-residence",
    streetAddress: "8 Cleveland Row, St. James's",
    district: "Westminster",
    city: "London",
    country: "United Kingdom",
    countryCode: "GB",
    latitude: 51.5042,
    longitude: -0.1386,
  },
  "windsor castle": {
    canonicalVenue: "Windsor Castle",
    venueType: "official-residence",
    streetAddress: "Windsor Castle",
    district: "Berkshire",
    city: "Windsor",
    country: "United Kingdom",
    countryCode: "GB",
    latitude: 51.4839,
    longitude: -0.6044,
    venueAreas: [
      { id: "area-windsor-st-georges-chapel", name: "St George's Chapel", areaType: "hall" },
      { id: "area-windsor-st-georges-hall", name: "St George's Hall", areaType: "hall" },
      { id: "area-windsor-adelaide-cottage", name: "Adelaide Cottage", areaType: "room" },
    ],
  },
  "westminster abbey": {
    canonicalVenue: "Westminster Abbey",
    venueType: "cathedral",
    streetAddress: "Dean's Yard, Westminster",
    district: "Westminster",
    city: "London",
    country: "United Kingdom",
    countryCode: "GB",
    latitude: 51.4993,
    longitude: -0.1273,
    venueAreas: [
      { id: "area-westminster-altar", name: "Coronation Theatre & High Altar", areaType: "hall" },
      { id: "area-westminster-lady-chapel", name: "Henry VII Lady Chapel", areaType: "hall" },
    ],
  },
  "palace of westminster": {
    canonicalVenue: "Palace of Westminster",
    venueType: "parliament",
    streetAddress: "Palace of Westminster, Westminster",
    district: "Westminster",
    city: "London",
    country: "United Kingdom",
    countryCode: "GB",
    latitude: 51.4995,
    longitude: -0.1248,
    venueAreas: [
      { id: "area-westminster-commons", name: "House of Commons Chamber", areaType: "hall" },
      { id: "area-westminster-lords", name: "House of Lords Chamber", areaType: "hall" },
      { id: "area-westminster-hall", name: "Westminster Hall", areaType: "hall" },
    ],
  },
  "elysee palace": {
    canonicalVenue: "Élysée Palace",
    venueType: "executive-residence",
    streetAddress: "55 Rue du Faubourg Saint-Honoré",
    district: "8th Arrondissement",
    city: "Paris",
    country: "France",
    countryCode: "FR",
    latitude: 48.8704,
    longitude: 2.3168,
    venueAreas: [
      { id: "area-elysee-murat", name: "Salon Murat", areaType: "hall" },
      { id: "area-elysee-fetes", name: "Salle des Fêtes", areaType: "hall" },
    ],
  },
  "palace of versailles": {
    canonicalVenue: "Palace of Versailles",
    venueType: "official-residence",
    streetAddress: "Place d'Armes",
    district: "Yvelines",
    city: "Versailles",
    country: "France",
    countryCode: "FR",
    latitude: 48.8049,
    longitude: 2.1204,
    venueAreas: [
      { id: "area-versailles-mirrors", name: "Hall of Mirrors (Galerie des Glaces)", areaType: "hall" },
      { id: "area-versailles-opera", name: "Royal Opera of Versailles", areaType: "hall" },
    ],
  },
  "palais du luxembourg": {
    canonicalVenue: "Palais du Luxembourg",
    venueType: "parliament",
    streetAddress: "15 Rue de Vaugirard",
    district: "6th Arrondissement",
    city: "Paris",
    country: "France",
    countryCode: "FR",
    latitude: 48.8482,
    longitude: 2.3371,
    venueAreas: [
      { id: "area-luxembourg-hemicycle", name: "Hemicycle of the Senate", areaType: "hall" },
    ],
  },
  "cathedrale saint-louis des invalides": {
    canonicalVenue: "Cathédrale Saint-Louis des Invalides",
    venueType: "cathedral",
    streetAddress: "129 Rue de Grenelle",
    district: "7th Arrondissement",
    city: "Paris",
    country: "France",
    countryCode: "FR",
    latitude: 48.8550,
    longitude: 2.3125,
  },
  "arc de triomphe": {
    canonicalVenue: "Arc de Triomphe",
    venueType: "summit-center",
    streetAddress: "Place Charles de Gaulle",
    district: "8th/16th/17th Arrondissement",
    city: "Paris",
    country: "France",
    countryCode: "FR",
    latitude: 48.8738,
    longitude: 2.2950,
    venueAreas: [
      { id: "area-arc-tomb", name: "Tomb of the Unknown Soldier", areaType: "outdoor" },
    ],
  },
  "omaha beach memorial tribune": {
    canonicalVenue: "Omaha Beach Memorial Tribune",
    venueType: "summit-center",
    streetAddress: "Avenue de la Libération",
    district: "Calvados",
    city: "Saint-Laurent-sur-Mer",
    country: "France",
    countryCode: "FR",
    latitude: 49.3697,
    longitude: -0.8711,
  },
  "bellevue palace": {
    canonicalVenue: "Bellevue Palace (Schloss Bellevue)",
    venueType: "executive-residence",
    streetAddress: "Spreeweg 1",
    district: "Tiergarten",
    city: "Berlin",
    country: "Germany",
    countryCode: "DE",
    latitude: 52.5175,
    longitude: 13.3533,
    venueAreas: [
      { id: "area-bellevue-ballroom", name: "Grand Ballroom", areaType: "hall" },
    ],
  },
  "bellevue palace (schloss bellevue)": {
    canonicalVenue: "Bellevue Palace (Schloss Bellevue)",
    venueType: "executive-residence",
    streetAddress: "Spreeweg 1",
    district: "Tiergarten",
    city: "Berlin",
    country: "Germany",
    countryCode: "DE",
    latitude: 52.5175,
    longitude: 13.3533,
  },
  "reichstag building": {
    canonicalVenue: "Reichstag Building (Bundestag)",
    venueType: "parliament",
    streetAddress: "Platz der Republik 1",
    district: "Mitte",
    city: "Berlin",
    country: "Germany",
    countryCode: "DE",
    latitude: 52.5186,
    longitude: 13.3762,
    venueAreas: [
      { id: "area-reichstag-plenary", name: "Plenary Hall", areaType: "hall" },
    ],
  },
  "reichstag building (bundestag)": {
    canonicalVenue: "Reichstag Building (Bundestag)",
    venueType: "parliament",
    streetAddress: "Platz der Republik 1",
    district: "Mitte",
    city: "Berlin",
    country: "Germany",
    countryCode: "DE",
    latitude: 52.5186,
    longitude: 13.3762,
  },
  "palace of justice": {
    canonicalVenue: "Palace of Justice",
    venueType: "judicial-court",
    streetAddress: "Fürther Str. 110",
    district: "Bärenschanze",
    city: "Nuremberg",
    country: "Germany",
    countryCode: "DE",
    latitude: 49.4547,
    longitude: 11.0478,
    venueAreas: [
      { id: "area-nuremberg-courtroom-600", name: "Courtroom 600", areaType: "hall" },
    ],
  },
  "royal palace of brussels": {
    canonicalVenue: "Royal Palace of Brussels (Palais Royal)",
    venueType: "official-residence",
    streetAddress: "Rue Brederode 16",
    district: "City of Brussels",
    city: "Brussels",
    country: "Belgium",
    countryCode: "BE",
    latitude: 50.8417,
    longitude: 4.3625,
    venueAreas: [
      { id: "area-rpb-throne", name: "Throne Room", areaType: "hall" },
      { id: "area-rpb-gallery", name: "Grand Gallery", areaType: "hall" },
    ],
  },
  "royal palace of brussels (palais royal)": {
    canonicalVenue: "Royal Palace of Brussels (Palais Royal)",
    venueType: "official-residence",
    streetAddress: "Rue Brederode 16",
    district: "City of Brussels",
    city: "Brussels",
    country: "Belgium",
    countryCode: "BE",
    latitude: 50.8417,
    longitude: 4.3625,
  },
  "chateau de laeken": {
    canonicalVenue: "Château de Laeken",
    venueType: "official-residence",
    streetAddress: "Avenue du Parc Royal",
    district: "Laeken",
    city: "Brussels",
    country: "Belgium",
    countryCode: "BE",
    latitude: 50.8863,
    longitude: 4.3601,
    venueAreas: [
      { id: "area-laeken-greenhouses", name: "Royal Greenhouses", areaType: "outdoor" },
    ],
  },
  "chateau du belvedere": {
    canonicalVenue: "Château du Belvédère",
    venueType: "official-residence",
    streetAddress: "Avenue du Parc Royal 100",
    district: "Laeken",
    city: "Brussels",
    country: "Belgium",
    countryCode: "BE",
    latitude: 50.8872,
    longitude: 4.3547,
  },
  "palace of the nation": {
    canonicalVenue: "Palace of the Nation (Belgian Federal Parliament)",
    venueType: "parliament",
    streetAddress: "Place de la Nation 1",
    district: "City of Brussels",
    city: "Brussels",
    country: "Belgium",
    countryCode: "BE",
    latitude: 50.8466,
    longitude: 4.3644,
    venueAreas: [
      { id: "area-belgian-parliament-chamber", name: "Chamber of Representatives", areaType: "hall" },
    ],
  },
  "palace of the nation (belgian federal parliament)": {
    canonicalVenue: "Palace of the Nation (Belgian Federal Parliament)",
    venueType: "parliament",
    streetAddress: "Place de la Nation 1",
    district: "City of Brussels",
    city: "Brussels",
    country: "Belgium",
    countryCode: "BE",
    latitude: 50.8466,
    longitude: 4.3644,
    venueAreas: [
      { id: "area-belgian-parliament-chamber", name: "Chamber of Representatives", areaType: "hall" },
    ],
  },
  "paleis huis ten bosch": {
    canonicalVenue: "Paleis Huis ten Bosch",
    venueType: "official-residence",
    streetAddress: "'s-Gravenhaagse Bos 10",
    district: "Haagse Hout",
    city: "The Hague",
    country: "Netherlands",
    countryCode: "NL",
    latitude: 52.0931,
    longitude: 4.3439,
    venueAreas: [
      { id: "area-htb-oranjezaal", name: "Orange Hall (Oranjezaal)", areaType: "hall" },
    ],
  },
  "kasteel drakensteyn": {
    canonicalVenue: "Kasteel Drakensteyn",
    venueType: "official-residence",
    streetAddress: "Slotlaan 9",
    district: "Lage Vuursche",
    city: "Baarn",
    country: "Netherlands",
    countryCode: "NL",
    latitude: 52.1794,
    longitude: 5.2239,
  },
  "peace palace": {
    canonicalVenue: "Peace Palace (International Court of Justice)",
    venueType: "judicial-court",
    streetAddress: "Carnegieplein 2",
    district: "Zorgvliet",
    city: "The Hague",
    country: "Netherlands",
    countryCode: "NL",
    latitude: 52.0866,
    longitude: 4.2956,
    venueAreas: [
      { id: "area-peace-hall", name: "Great Hall of Justice", areaType: "hall" },
    ],
  },
  "international criminal court": {
    canonicalVenue: "International Criminal Court",
    venueType: "judicial-court",
    streetAddress: "Oude Waalsdorperweg 10",
    district: "Scheveningen",
    city: "The Hague",
    country: "Netherlands",
    countryCode: "NL",
    latitude: 52.1064,
    longitude: 4.3168,
    venueAreas: [
      { id: "area-icc-courtroom-1", name: "Courtroom I", areaType: "hall" },
      { id: "area-icc-press", name: "Press Briefing Room", areaType: "room" },
    ],
  },
  "de nieuwe kerk": {
    canonicalVenue: "De Nieuwe Kerk",
    venueType: "cathedral",
    streetAddress: "Dam 12",
    district: "Centrum",
    city: "Amsterdam",
    country: "Netherlands",
    countryCode: "NL",
    latitude: 52.3738,
    longitude: 4.8917,
  },
  "amalienborg palace": {
    canonicalVenue: "Amalienborg Palace",
    venueType: "official-residence",
    streetAddress: "Amalienborg Slotsplads 5",
    district: "Indre By",
    city: "Copenhagen",
    country: "Denmark",
    countryCode: "DK",
    latitude: 55.6841,
    longitude: 12.5931,
    venueAreas: [
      { id: "area-amalienborg-f8", name: "Frederik VIII's Palace", areaType: "room" },
      { id: "area-amalienborg-c9", name: "Christian IX's Palace", areaType: "room" },
    ],
  },
  "christiansborg palace": {
    canonicalVenue: "Christiansborg Palace",
    venueType: "parliament",
    streetAddress: "Prins Jørgens Gård 1",
    district: "Slotsholmen",
    city: "Copenhagen",
    country: "Denmark",
    countryCode: "DK",
    latitude: 55.6761,
    longitude: 12.5805,
    venueAreas: [
      { id: "area-christiansborg-throne", name: "Throne Room", areaType: "hall" },
      { id: "area-christiansborg-great-hall", name: "Great Hall", areaType: "hall" },
    ],
  },
  "royal palace of stockholm": {
    canonicalVenue: "Royal Palace of Stockholm (Stockholms Slott)",
    venueType: "official-residence",
    streetAddress: "Kungliga Slottet",
    district: "Gamla Stan",
    city: "Stockholm",
    country: "Sweden",
    countryCode: "SE",
    latitude: 59.3268,
    longitude: 18.0717,
    venueAreas: [
      { id: "area-stockholm-rikssalen", name: "Hall of State (Rikssalen)", areaType: "hall" },
      { id: "area-stockholm-chapel", name: "Royal Chapel (Slottskyrkan)", areaType: "hall" },
    ],
  },
  "royal palace of stockholm (stockholms slott)": {
    canonicalVenue: "Royal Palace of Stockholm (Stockholms Slott)",
    venueType: "official-residence",
    streetAddress: "Kungliga Slottet",
    district: "Gamla Stan",
    city: "Stockholm",
    country: "Sweden",
    countryCode: "SE",
    latitude: 59.3268,
    longitude: 18.0717,
  },
  "drottningholm palace": {
    canonicalVenue: "Drottningholm Palace (Drottningholms Slott)",
    venueType: "official-residence",
    streetAddress: "Drottningholm",
    district: "Ekerö",
    city: "Stockholm",
    country: "Sweden",
    countryCode: "SE",
    latitude: 59.3217,
    longitude: 17.8869,
  },
  "drottningholm palace (drottningholms slott)": {
    canonicalVenue: "Drottningholm Palace (Drottningholms Slott)",
    venueType: "official-residence",
    streetAddress: "Drottningholm",
    district: "Ekerö",
    city: "Stockholm",
    country: "Sweden",
    countryCode: "SE",
    latitude: 59.3217,
    longitude: 17.8869,
  },
  "stockholm concert hall": {
    canonicalVenue: "Stockholm Concert Hall (Konserthuset)",
    venueType: "summit-center",
    streetAddress: "Hötorget 8",
    district: "Norrmalm",
    city: "Stockholm",
    country: "Sweden",
    countryCode: "SE",
    latitude: 59.3347,
    longitude: 18.0628,
    venueAreas: [
      { id: "area-konserthuset-main", name: "Main Auditorium", areaType: "hall" },
    ],
  },
  "stockholm concert hall (konserthuset)": {
    canonicalVenue: "Stockholm Concert Hall (Konserthuset)",
    venueType: "summit-center",
    streetAddress: "Hötorget 8",
    district: "Norrmalm",
    city: "Stockholm",
    country: "Sweden",
    countryCode: "SE",
    latitude: 59.3347,
    longitude: 18.0628,
  },
  "stockholm city hall": {
    canonicalVenue: "Stockholm City Hall (Stadshuset)",
    venueType: "summit-center",
    streetAddress: "Hagnar Östbergs plan 1",
    district: "Kungsholmen",
    city: "Stockholm",
    country: "Sweden",
    countryCode: "SE",
    latitude: 59.3275,
    longitude: 18.0543,
    venueAreas: [
      { id: "area-stadshuset-blue-hall", name: "Blue Hall (Blå hallen)", areaType: "hall" },
      { id: "area-stadshuset-golden-hall", name: "Golden Hall (Gyllene salen)", areaType: "hall" },
    ],
  },
  "stockholm city hall (stadshuset)": {
    canonicalVenue: "Stockholm City Hall (Stadshuset)",
    venueType: "summit-center",
    streetAddress: "Hagnar Östbergs plan 1",
    district: "Kungsholmen",
    city: "Stockholm",
    country: "Sweden",
    countryCode: "SE",
    latitude: 59.3275,
    longitude: 18.0543,
  },
  "palais princier de monaco": {
    canonicalVenue: "Palais Princier de Monaco",
    venueType: "official-residence",
    streetAddress: "Palais Princier",
    district: "Monaco-Ville",
    city: "Monaco-Ville",
    country: "Monaco",
    countryCode: "MC",
    latitude: 43.7311,
    longitude: 7.4206,
    venueAreas: [
      { id: "area-monaco-cour-honneur", name: "Cour d'Honneur", areaType: "outdoor" },
      { id: "area-monaco-throne", name: "Throne Room", areaType: "hall" },
    ],
  },
  "palais princier": {
    canonicalVenue: "Palais Princier de Monaco",
    venueType: "official-residence",
    streetAddress: "Palais Princier",
    district: "Monaco-Ville",
    city: "Monaco-Ville",
    country: "Monaco",
    countryCode: "MC",
    latitude: 43.7311,
    longitude: 7.4206,
  },
  "prince's palace of monaco": {
    canonicalVenue: "Palais Princier de Monaco",
    venueType: "official-residence",
    streetAddress: "Palais Princier",
    district: "Monaco-Ville",
    city: "Monaco-Ville",
    country: "Monaco",
    countryCode: "MC",
    latitude: 43.7311,
    longitude: 7.4206,
    venueAreas: [
      { id: "area-monaco-cour-honneur", name: "Cour d'Honneur", areaType: "outdoor" },
      { id: "area-monaco-throne", name: "Throne Room", areaType: "hall" },
    ],
  },
  "schloss vaduz": {
    canonicalVenue: "Schloss Vaduz (Vaduz Castle)",
    venueType: "official-residence",
    streetAddress: "Bergstrasse 2",
    district: "Vaduz",
    city: "Vaduz",
    country: "Liechtenstein",
    countryCode: "LI",
    latitude: 47.1394,
    longitude: 9.5244,
  },
  "schloss vaduz (vaduz castle)": {
    canonicalVenue: "Schloss Vaduz (Vaduz Castle)",
    venueType: "official-residence",
    streetAddress: "Bergstrasse 2",
    district: "Vaduz",
    city: "Vaduz",
    country: "Liechtenstein",
    countryCode: "LI",
    latitude: 47.1394,
    longitude: 9.5244,
  },
  "notre-dame cathedral of luxembourg": {
    canonicalVenue: "Notre-Dame Cathedral of Luxembourg",
    venueType: "cathedral",
    streetAddress: "Rue Notre Dame",
    district: "Ville Haute",
    city: "Luxembourg City",
    country: "Luxembourg",
    countryCode: "LU",
    latitude: 49.6097,
    longitude: 6.1314,
  },
  "royal palace of bucharest": {
    canonicalVenue: "Royal Palace of Bucharest (Palatul Regal)",
    venueType: "official-residence",
    streetAddress: "Calea Victoriei 49-53",
    district: "Sector 1",
    city: "Bucharest",
    country: "Romania",
    countryCode: "RO",
    latitude: 44.4395,
    longitude: 26.0963,
    venueAreas: [
      { id: "area-bucharest-throne", name: "Throne Hall (Sala Tronului)", areaType: "hall" },
    ],
  },
  "royal palace of bucharest (palatul regal)": {
    canonicalVenue: "Royal Palace of Bucharest (Palatul Regal)",
    venueType: "official-residence",
    streetAddress: "Calea Victoriei 49-53",
    district: "Sector 1",
    city: "Bucharest",
    country: "Romania",
    countryCode: "RO",
    latitude: 44.4395,
    longitude: 26.0963,
  },
  "elisabeta palace": {
    canonicalVenue: "Elisabeta Palace (Palatul Elisabeta)",
    venueType: "official-residence",
    streetAddress: "Șoseaua Pavel D. Kiseleff 28",
    district: "Sector 1",
    city: "Bucharest",
    country: "Romania",
    countryCode: "RO",
    latitude: 44.4721,
    longitude: 26.0792,
  },
  "elisabeta palace (palatul elisabeta)": {
    canonicalVenue: "Elisabeta Palace (Palatul Elisabeta)",
    venueType: "official-residence",
    streetAddress: "Șoseaua Pavel D. Kiseleff 28",
    district: "Sector 1",
    city: "Bucharest",
    country: "Romania",
    countryCode: "RO",
    latitude: 44.4721,
    longitude: 26.0792,
  },
  "curtea de arges royal cathedral": {
    canonicalVenue: "Curtea de Argeș Royal Cathedral",
    venueType: "cathedral",
    streetAddress: "Bulevardul Basarabilor 1",
    district: "Argeș",
    city: "Curtea de Argeș",
    country: "Romania",
    countryCode: "RO",
    latitude: 45.1569,
    longitude: 24.6750,
  },
  "national palace of mafra": {
    canonicalVenue: "National Palace of Mafra",
    venueType: "official-residence",
    streetAddress: "Terreiro D. João V",
    district: "Mafra",
    city: "Mafra",
    country: "Portugal",
    countryCode: "PT",
    latitude: 38.9372,
    longitude: -9.3267,
    venueAreas: [
      { id: "area-mafra-basilica", name: "Basilica of Mafra", areaType: "hall" },
    ],
  },
  "national palace of mafra (basilica of mafra)": {
    canonicalVenue: "National Palace of Mafra",
    venueType: "official-residence",
    streetAddress: "Terreiro D. João V",
    district: "Mafra",
    city: "Mafra",
    country: "Portugal",
    countryCode: "PT",
    latitude: 38.9372,
    longitude: -9.3267,
  },
  "metropolitan cathedral of athens": {
    canonicalVenue: "Metropolitan Cathedral of Athens (Mitropoli)",
    venueType: "cathedral",
    streetAddress: "Mitropoleos",
    district: "Plaka",
    city: "Athens",
    country: "Greece",
    countryCode: "GR",
    latitude: 37.9753,
    longitude: 23.7301,
  },
  "metropolitan cathedral of athens (mitropoli)": {
    canonicalVenue: "Metropolitan Cathedral of Athens (Mitropoli)",
    venueType: "cathedral",
    streetAddress: "Mitropoleos",
    district: "Plaka",
    city: "Athens",
    country: "Greece",
    countryCode: "GR",
    latitude: 37.9753,
    longitude: 23.7301,
  },
  "saint isaac's cathedral": {
    canonicalVenue: "Saint Isaac's Cathedral",
    venueType: "cathedral",
    streetAddress: "Isaakiyevskaya Ploshchad 4",
    district: "Admiralteysky District",
    city: "Saint Petersburg",
    country: "Russia",
    countryCode: "RU",
    latitude: 59.9341,
    longitude: 30.3061,
  },
  "the royal palace (kraljevski dvor)": {
    canonicalVenue: "The Royal Palace (Kraljevski Dvor)",
    venueType: "official-residence",
    streetAddress: "Bulevar kneza Aleksandra Karađorđevića 96",
    district: "Dedinje",
    city: "Belgrade",
    country: "Serbia",
    countryCode: "RS",
    latitude: 44.7633,
    longitude: 20.4503,
  },
  "royal compound (kraljevski dvor)": {
    canonicalVenue: "The Royal Palace (Kraljevski Dvor)",
    venueType: "official-residence",
    streetAddress: "Bulevar kneza Aleksandra Karađorđevića 96",
    district: "Dedinje",
    city: "Belgrade",
    country: "Serbia",
    countryCode: "RS",
    latitude: 44.7633,
    longitude: 20.4503,
  },
  "royal palace of belgrade": {
    canonicalVenue: "The Royal Palace (Kraljevski Dvor)",
    venueType: "official-residence",
    streetAddress: "Bulevar kneza Aleksandra Karađorđevića 96",
    district: "Dedinje",
    city: "Belgrade",
    country: "Serbia",
    countryCode: "RS",
    latitude: 44.7633,
    longitude: 20.4503,
  },
  "oslo city hall": {
    canonicalVenue: "Oslo City Hall (Oslo Rådhus)",
    venueType: "summit-center",
    streetAddress: "Rådhusplassen 1",
    district: "Sentrum",
    city: "Oslo",
    country: "Norway",
    countryCode: "NO",
    latitude: 59.9118,
    longitude: 10.7335,
    venueAreas: [
      { id: "area-oslo-central-hall", name: "Central Hall", areaType: "hall" },
    ],
  },
  "oslo city hall (oslo radhus)": {
    canonicalVenue: "Oslo City Hall (Oslo Rådhus)",
    venueType: "summit-center",
    streetAddress: "Rådhusplassen 1",
    district: "Sentrum",
    city: "Oslo",
    country: "Norway",
    countryCode: "NO",
    latitude: 59.9118,
    longitude: 10.7335,
  },
  "university of oslo": {
    canonicalVenue: "University of Oslo",
    venueType: "university",
    streetAddress: "Karl Johans gate 47",
    district: "Sentrum",
    city: "Oslo",
    country: "Norway",
    countryCode: "NO",
    latitude: 59.9157,
    longitude: 10.7369,
    venueAreas: [
      { id: "area-uio-aula", name: "Aula", areaType: "hall" },
    ],
  },
  "hofdi house": {
    canonicalVenue: "Höfði House",
    venueType: "summit-center",
    streetAddress: "Borgartún 105",
    district: "Reykjavik",
    city: "Reykjavik",
    country: "Iceland",
    countryCode: "IS",
    latitude: 64.1465,
    longitude: -21.9066,
  },
  "villa fleur d'eau": {
    canonicalVenue: "Villa Fleur d'Eau",
    venueType: "summit-center",
    streetAddress: "Chemin des Fleur d'Eau 1-3",
    district: "Chambésy",
    city: "Geneva",
    country: "Switzerland",
    countryCode: "CH",
    latitude: 46.2410,
    longitude: 6.1950,
  },
  "palais des nations": {
    canonicalVenue: "Palais des Nations (UN Geneva)",
    venueType: "international-body",
    streetAddress: "14 Avenue de la Paix",
    district: "Parc de l'Ariana",
    city: "Geneva",
    country: "Switzerland",
    countryCode: "CH",
    latitude: 46.2266,
    longitude: 6.1408,
    venueAreas: [
      { id: "area-geneva-assembly", name: "Assembly Hall", areaType: "hall" },
    ],
  },
  "palais coburg": {
    canonicalVenue: "Palais Coburg",
    venueType: "summit-center",
    streetAddress: "Coburgbastei 4",
    district: "Innere Stadt",
    city: "Vienna",
    country: "Austria",
    countryCode: "AT",
    latitude: 48.2057,
    longitude: 16.3768,
    venueAreas: [
      { id: "area-coburg-residenz", name: "Residenz Hall", areaType: "hall" },
    ],
  },
  "diaoyutai state guesthouse": {
    canonicalVenue: "Diaoyutai State Guesthouse",
    venueType: "summit-center",
    streetAddress: "2 Fucheng Road",
    district: "Haidian District",
    city: "Beijing",
    country: "China",
    countryCode: "CN",
    latitude: 39.9167,
    longitude: 116.3264,
    venueAreas: [
      { id: "area-diaoyutai-v18", name: "Villa 18", areaType: "room" },
      { id: "area-diaoyutai-v12", name: "Villa 12", areaType: "room" },
    ],
  },
  "great hall of the people": {
    canonicalVenue: "Great Hall of the People",
    venueType: "parliament",
    streetAddress: "West side of Tiananmen Square",
    district: "Dongcheng District",
    city: "Beijing",
    country: "China",
    countryCode: "CN",
    latitude: 39.9028,
    longitude: 116.3872,
    venueAreas: [
      { id: "area-ghp-auditorium", name: "Grand Auditorium", areaType: "hall" },
    ],
  },
  "food and agriculture organization (fao) headquarters": {
    canonicalVenue: "Food and Agriculture Organization (FAO) Headquarters",
    venueType: "international-body",
    streetAddress: "Viale delle Terme di Caracalla",
    district: "Ripa",
    city: "Rome",
    country: "Italy",
    countryCode: "IT",
    latitude: 41.8833,
    longitude: 12.4908,
    venueAreas: [
      { id: "area-fao-plenary", name: "Plenary Hall", areaType: "hall" },
    ],
  },
  "phoenicia intercontinental hotel": {
    canonicalVenue: "Phoenicia InterContinental Hotel",
    venueType: "summit-center",
    streetAddress: "Minet El Hosn",
    district: "Beirut Central District",
    city: "Beirut",
    country: "Lebanon",
    countryCode: "LB",
    latitude: 33.9011,
    longitude: 35.4958,
    venueAreas: [
      { id: "area-phoenicia-ballroom", name: "Grand Ballroom", areaType: "hall" },
    ],
  },
  "independence hall (dizengoff house)": {
    canonicalVenue: "Independence Hall (Dizengoff House)",
    venueType: "summit-center",
    streetAddress: "16 Rothschild Boulevard",
    district: "Lev Tel Aviv",
    city: "Tel Aviv",
    country: "Israel",
    countryCode: "IL",
    latitude: 32.0628,
    longitude: 34.7709,
    venueAreas: [
      { id: "area-indep-hall-main", name: "Declaration Ceremony Main Hall", areaType: "hall" },
    ],
  },
  "gerard bechar center (beit ha'am)": {
    canonicalVenue: "Gerard Bechar Center (Beit Ha'Am)",
    venueType: "summit-center",
    streetAddress: "11 Bezalel Street",
    district: "Nachlaot",
    city: "Jerusalem",
    country: "Israel",
    countryCode: "IL",
    latitude: 31.7808,
    longitude: 35.2144,
    venueAreas: [
      { id: "area-bechar-auditorium", name: "Main Auditorium", areaType: "hall" },
    ],
  },
  "kedma hotel isrotel": {
    canonicalVenue: "Kedma Hotel Isrotel",
    venueType: "summit-center",
    streetAddress: "Midreshet Ben-Gurion",
    district: "Ramat HaNegev",
    city: "Sde Boker",
    country: "Israel",
    countryCode: "IL",
    latitude: 30.8715,
    longitude: 34.7892,
    venueAreas: [
      { id: "area-kedma-gravesite", name: "Ben-Gurion Gravesite Pavilion", areaType: "outdoor" },
    ],
  },
  "united states naval academy": {
    canonicalVenue: "United States Naval Academy",
    venueType: "university",
    streetAddress: "121 Blake Rd",
    district: "Annapolis",
    city: "Annapolis",
    country: "United States",
    countryCode: "US",
    latitude: 38.9822,
    longitude: -76.4839,
    venueAreas: [
      { id: "area-usna-memorial-hall", name: "Memorial Hall", areaType: "hall" },
    ],
  },
  "new york city building (flushing meadows)": {
    canonicalVenue: "New York City Building (Flushing Meadows)",
    venueType: "summit-center",
    streetAddress: "Flushing Meadows-Corona Park",
    district: "Queens",
    city: "New York",
    country: "United States",
    countryCode: "US",
    latitude: 40.7458,
    longitude: -73.8467,
    venueAreas: [
      { id: "area-fm-plenary", name: "UN General Assembly Plenary Hall (1946-1952)", areaType: "hall" },
    ],
  },
  "ben gurion international airport": {
    canonicalVenue: "Ben Gurion International Airport",
    venueType: "airport",
    streetAddress: "Ben Gurion Airport Complex",
    district: "Central District",
    city: "Lod",
    country: "Israel",
    countryCode: "IL",
    latitude: 32.0005,
    longitude: 34.8707,
  },
  "ben-gurion international airport": {
    canonicalVenue: "Ben Gurion International Airport",
    venueType: "airport",
    streetAddress: "Ben Gurion Airport Complex",
    district: "Central District",
    city: "Lod",
    country: "Israel",
    countryCode: "IL",
    latitude: 32.0005,
    longitude: 34.8707,
  },
  "joint base andrews": {
    canonicalVenue: "Joint Base Andrews (Air Force One Base)",
    venueType: "airport",
    streetAddress: "1500 Perimeter Road",
    district: "Prince George's County",
    city: "Camp Springs, Maryland",
    country: "United States",
    countryCode: "US",
    latitude: 38.8108,
    longitude: -76.8670,
  },
  "king hussein international airport": {
    canonicalVenue: "King Hussein International Airport",
    venueType: "airport",
    streetAddress: "Peace Way",
    district: "Aqaba Special Economic Zone",
    city: "Aqaba",
    country: "Jordan",
    countryCode: "JO",
    latitude: 29.6116,
    longitude: 35.0181,
  },
  "king khalid international airport": {
    canonicalVenue: "King Khalid International Airport",
    venueType: "airport",
    streetAddress: "King Khalid Airport Road",
    district: "Riyadh Province",
    city: "Riyadh",
    country: "Saudi Arabia",
    countryCode: "SA",
    latitude: 24.9576,
    longitude: 46.6988,
  },
  "cairo international airport": {
    canonicalVenue: "Cairo International Airport",
    venueType: "airport",
    streetAddress: "Cairo International Airport, Heliopolis",
    district: "Cairo Governorate",
    city: "Cairo",
    country: "Egypt",
    countryCode: "EG",
    latitude: 30.1219,
    longitude: 31.4056,
  },
  "wadi araba border crossing": {
    canonicalVenue: "Wadi Araba Border Crossing",
    venueType: "summit-center",
    streetAddress: "Arava Valley Border Site",
    district: "Aqaba Governorate",
    city: "Aqaba",
    country: "Jordan",
    countryCode: "JO",
    latitude: 29.5786,
    longitude: 34.9781,
    venueAreas: [
      { id: "area-wadi-araba-pavilion", name: "Plenary Pavilion", areaType: "hall" },
    ],
  },
  "the oxford union society": {
    canonicalVenue: "The Oxford Union Society",
    venueType: "academic-institution",
    streetAddress: "Frewin Court",
    district: "City Centre",
    city: "Oxford",
    country: "United Kingdom",
    countryCode: "GB",
    latitude: 51.7533,
    longitude: -1.2602,
    venueAreas: [
      { id: "area-oxford-union-chamber", name: "Debating Chamber", areaType: "hall" },
      { id: "area-oxford-union-library", name: "Old Library", areaType: "hall" },
      { id: "area-oxford-union-macmillan", name: "Macmillan Room", areaType: "room" },
    ],
  },
  "bergen county board of elections": {
    canonicalVenue: "Bergen County Board of Elections",
    venueType: "civic-center",
    streetAddress: "1 Bergen County Plaza",
    district: "Bergen County Complex",
    city: "Hackensack",
    country: "United States",
    countryCode: "US",
    latitude: 40.8804,
    longitude: -74.0435,
    venueAreas: [
      { id: "area-bergen-elections-canvassing", name: "Canvassing & Commissioners Hearing Room", areaType: "room" },
      { id: "area-bergen-elections-plaza", name: "County Plaza Public Concourse", areaType: "hall" },
    ],
  },
  "dirksen senate office building": {
    canonicalVenue: "Dirksen Senate Office Building",
    venueType: "parliament",
    streetAddress: "Constitution Avenue & 1st Street NE",
    district: "Capitol Hill",
    city: "Washington, D.C.",
    country: "United States",
    countryCode: "US",
    latitude: 38.8929,
    longitude: -77.0049,
    venueAreas: [
      { id: "area-dirksen-sd-g50", name: "Room SD-G50 (Hearing Room)", areaType: "room" },
      { id: "area-dirksen-sd-106", name: "Room SD-106 (Judiciary Committee)", areaType: "room" },
      { id: "area-dirksen-auditorium", name: "Dirksen Auditorium", areaType: "hall" },
    ],
  },
  "dam square": {
    canonicalVenue: "Dam Square",
    venueType: "public-square",
    streetAddress: "Dam",
    district: "Centrum",
    city: "Amsterdam",
    country: "Netherlands",
    countryCode: "NL",
    latitude: 52.3731,
    longitude: 4.8926,
    venueAreas: [
      { id: "area-dam-square-plaza", name: "Dam Central Plaza", areaType: "outdoor" },
    ],
  },
  "times square": {
    canonicalVenue: "Times Square",
    venueType: "public-square",
    streetAddress: "Broadway & 7th Avenue",
    district: "Midtown Manhattan",
    city: "New York",
    country: "United States",
    countryCode: "US",
    latitude: 40.7580,
    longitude: -73.9855,
    venueAreas: [
      { id: "area-times-square-duffy", name: "Father Duffy Square", areaType: "outdoor" },
      { id: "area-times-square-concourse", name: "Broadway Pedestrian Plaza", areaType: "outdoor" },
      { id: "area-times-square-45-46", name: "Broadway between 45th and 46th Streets", areaType: "outdoor" },
    ],
  },
  "rockefeller center ice rink": {
    canonicalVenue: "Rockefeller Center Ice Rink",
    venueType: "civic-center",
    streetAddress: "600 5th Avenue",
    district: "Midtown Manhattan",
    city: "New York",
    country: "United States",
    countryCode: "US",
    latitude: 40.7587,
    longitude: -73.9787,
    venueAreas: [
      { id: "area-rockefeller-ice-rink", name: "Sunken Plaza Skating Rink", areaType: "outdoor" },
    ],
  },
  "washington square park": {
    canonicalVenue: "Washington Square Park",
    venueType: "park",
    streetAddress: "Washington Square South",
    district: "Greenwich Village",
    city: "New York",
    country: "United States",
    countryCode: "US",
    latitude: 40.7308,
    longitude: -73.9973,
    venueAreas: [
      { id: "area-wsp-south-perimeter", name: "Southwest Campus Perimeter", areaType: "outdoor" },
      { id: "area-wsp-fountain", name: "Central Fountain Plaza", areaType: "outdoor" },
    ],
  },
  "rockefeller plaza": {
    canonicalVenue: "Rockefeller Plaza",
    venueType: "summit-center",
    streetAddress: "30 Rockefeller Plaza",
    district: "Midtown Manhattan",
    city: "New York",
    country: "United States",
    countryCode: "US",
    latitude: 40.7587,
    longitude: -73.9787,
    venueAreas: [
      { id: "area-rockefeller-plaza-concourse", name: "Channel Gardens Concourse", areaType: "outdoor" },
    ],
  },
  "stephansplatz": {
    canonicalVenue: "Stephansplatz",
    venueType: "public-square",
    streetAddress: "Stephansplatz 3",
    district: "Innere Stadt",
    city: "Vienna",
    country: "Austria",
    countryCode: "AT",
    latitude: 48.2085,
    longitude: 16.3731,
    venueAreas: [
      { id: "area-stephansplatz-cathedral", name: "St. Stephen's Cathedral Plaza", areaType: "outdoor" },
    ],
  },
  "federal press conference center": {
    canonicalVenue: "Federal Press Conference Center",
    venueType: "media-center",
    streetAddress: "Schiffbauerdamm 40",
    district: "Mitte",
    city: "Berlin",
    country: "Germany",
    countryCode: "DE",
    latitude: 52.5222,
    longitude: 13.3805,
    venueAreas: [
      { id: "area-bundespresse-hall", name: "Main Briefing Hall", areaType: "hall" },
    ],
  },
  "midtown south precinct perimeter": {
    canonicalVenue: "Midtown South Precinct Perimeter",
    venueType: "police-facility",
    streetAddress: "357 W 35th Street",
    district: "Midtown Manhattan",
    city: "New York",
    country: "United States",
    countryCode: "US",
    latitude: 40.7533,
    longitude: -73.9944,
    venueAreas: [
      { id: "area-midtown-south-street", name: "35th Street Pedestrian Concourse", areaType: "outdoor" },
    ],
  },
  "metlife stadium": {
    canonicalVenue: "MetLife Stadium",
    venueType: "stadium",
    streetAddress: "1 MetLife Stadium Drive",
    district: "Meadowlands Sports Complex",
    city: "East Rutherford",
    country: "United States",
    countryCode: "US",
    latitude: 40.8128,
    longitude: -74.0742,
    venueAreas: [
      { id: "area-metlife-concourse", name: "Main Stadium Concourse", areaType: "hall" },
      { id: "area-metlife-plaza", name: "MetLife Central Entry Plaza", areaType: "outdoor" },
    ],
  },
  "pier 45 at hudson river park": {
    canonicalVenue: "Pier 45 at Hudson River Park",
    venueType: "park",
    streetAddress: "Pier 45, Hudson River Park, Foot of Christopher Street",
    district: "West Village",
    city: "New York",
    country: "United States",
    countryCode: "US",
    latitude: 40.7336,
    longitude: -74.0116,
    venueAreas: [
      { id: "area-pier-45-promenade", name: "Christopher Street Pier Promenade", areaType: "outdoor" },
    ],
  },
  "keflavík international airport": {
    canonicalVenue: "Keflavík International Airport",
    venueType: "airport",
    streetAddress: "Keflavíkurflugvöllur",
    district: "Reykjanesbaer",
    city: "Keflavík",
    country: "Iceland",
    countryCode: "IS",
    latitude: 63.9850,
    longitude: -22.6056,
    venueAreas: [
      { id: "area-keflavik-terminal", name: "Leifur Eiríksson Air Terminal", areaType: "hall" },
    ],
  },
  "hafnarstræti pedestrian center": {
    canonicalVenue: "Hafnarstræti Pedestrian Center",
    venueType: "public-forum",
    streetAddress: "Hafnarstræti 90",
    district: "Midbaer",
    city: "Akureyri",
    country: "Iceland",
    countryCode: "IS",
    latitude: 65.6835,
    longitude: -18.0878,
    venueAreas: [
      { id: "area-hafnarstraeti-plaza", name: "Akureyri Town Square Concourse", areaType: "outdoor" },
    ],
  },
  "bar 22": {
    canonicalVenue: "Bar 22",
    venueType: "venue",
    streetAddress: "Laugavegur 22",
    district: "Midborg",
    city: "Reykjavík",
    country: "Iceland",
    countryCode: "IS",
    latitude: 64.1458,
    longitude: -21.9298,
    venueAreas: [
      { id: "area-bar-22-main", name: "Main Bar & Entry Concourse", areaType: "hall" },
    ],
  },
  "bankastræti": {
    canonicalVenue: "Bankastræti",
    venueType: "public-forum",
    streetAddress: "Bankastræti 10",
    district: "Midborg",
    city: "Reykjavík",
    country: "Iceland",
    countryCode: "IS",
    latitude: 64.1466,
    longitude: -21.9340,
    venueAreas: [
      { id: "area-bankastraeti-thoroughfare", name: "Bankastræti Central Walking Concourse", areaType: "outdoor" },
    ],
  },
  "talktv studio (the news building)": {
    canonicalVenue: "TalkTV Studio (The News Building)",
    venueType: "media-center",
    streetAddress: "1 London Bridge Street",
    district: "Southwark",
    city: "London",
    country: "United Kingdom",
    countryCode: "GB",
    latitude: 51.5055,
    longitude: -0.0867,
    venueAreas: [
      { id: "area-talktv-broadcast-studio", name: "Piers Morgan Uncensored Studio", areaType: "hall" },
    ],
  },
  "ferrara historic synagogue complex": {
    canonicalVenue: "Ferrara Historic Synagogue Complex",
    venueType: "religious-sanctuary",
    streetAddress: "Via Giuseppe Mazzini 95",
    district: "Centro Storico",
    city: "Ferrara",
    country: "Italy",
    countryCode: "IT",
    latitude: 44.8353,
    longitude: 11.6198,
    venueAreas: [
      { id: "area-ferrara-synagogue-street", name: "Via Mazzini Holocaust Memorial Perimeter", areaType: "outdoor" },
      { id: "area-ferrara-synagogue-sanctuary", name: "German Synagogue Sanctuary", areaType: "hall" },
    ],
  },
  "piazza del duomo": {
    canonicalVenue: "Piazza del Duomo",
    venueType: "public-square",
    streetAddress: "Piazza del Duomo",
    district: "Centro Storico",
    city: "Florence",
    country: "Italy",
    countryCode: "IT",
    latitude: 43.7731,
    longitude: 11.2560,
    venueAreas: [
      { id: "area-florence-duomo-plaza", name: "Cathedral Central Plaza", areaType: "outdoor" },
    ],
  },
  "fontainebleau miami beach": {
    canonicalVenue: "Fontainebleau Miami Beach",
    venueType: "hotel",
    streetAddress: "4441 Collins Avenue",
    district: "Mid-Beach",
    city: "Miami Beach",
    country: "United States",
    countryCode: "US",
    latitude: 25.8178,
    longitude: -80.1224,
    venueAreas: [
      { id: "area-fontainebleau-lobby", name: "Chateau Main Lobby & Concourse", areaType: "hall" },
      { id: "area-fontainebleau-oceanfront", name: "Oceanfront Promenade", areaType: "outdoor" },
    ],
  },
  "plaza de zocodover historic quarter": {
    canonicalVenue: "Plaza de Zocodover Historic Quarter",
    venueType: "public-square",
    streetAddress: "Plaza de Zocodover",
    district: "Casco Histórico",
    city: "Toledo",
    country: "Spain",
    countryCode: "ES",
    latitude: 39.8596,
    longitude: -4.0242,
    venueAreas: [
      { id: "area-zocodover-plaza", name: "Plaza de Zocodover Central Concourse", areaType: "outdoor" },
      { id: "area-calle-comercio", name: "Calle Comercio Pedestrian Way", areaType: "outdoor" },
    ],
  },
  "coogee synagogue perimeter": {
    canonicalVenue: "Coogee Synagogue Perimeter",
    venueType: "religious-sanctuary",
    streetAddress: "121 Brook St",
    district: "Coogee",
    city: "Sydney",
    country: "Australia",
    countryCode: "AU",
    latitude: -33.9189,
    longitude: 151.2547,
    venueAreas: [
      { id: "area-coogee-brook-st", name: "Brook Street Synagogue Perimeter", areaType: "outdoor" },
    ],
  },
  "sydney cbd civic center": {
    canonicalVenue: "Sydney CBD Civic Center",
    venueType: "civic-center",
    streetAddress: "George St",
    district: "Sydney CBD",
    city: "Sydney",
    country: "Australia",
    countryCode: "AU",
    latitude: -33.8732,
    longitude: 151.2069,
    venueAreas: [
      { id: "area-sydney-civic-plaza", name: "Sydney Civic Assembly Concourse", areaType: "outdoor" },
    ],
  },
  "midtown manhattan commercial corridor": {
    canonicalVenue: "Midtown Manhattan Commercial Corridor",
    venueType: "public-quarter",
    streetAddress: "Avenue of the Americas & W 40th St",
    district: "Midtown Manhattan",
    city: "New York",
    country: "United States",
    countryCode: "US",
    latitude: 40.7549,
    longitude: -73.9840,
    venueAreas: [
      { id: "area-midtown-sixth-ave", name: "Sixth Avenue & 40th Street Pedestrian Perimeter", areaType: "outdoor" },
    ],
  },
  "cnn broadcast studios (time warner center)": {
    canonicalVenue: "CNN Broadcast Studios (Time Warner Center)",
    venueType: "media-center",
    streetAddress: "10 Columbus Circle",
    district: "Midtown Manhattan",
    city: "New York",
    country: "United States",
    countryCode: "US",
    latitude: 40.7685,
    longitude: -73.9832,
    venueAreas: [
      { id: "area-cnn-ny-studio-73", name: "Studio 73 (Larry King Live & Anderson Cooper 360°)", areaType: "room" },
      { id: "area-cnn-ny-remote-studio", name: "CNN New York Remote Broadcast Suite", areaType: "room" },
    ],
  },
  "fox news headquarters (1211 avenue of the americas)": {
    canonicalVenue: "Fox News Headquarters (1211 Avenue of the Americas)",
    venueType: "media-center",
    streetAddress: "1211 Avenue of the Americas",
    district: "Midtown Manhattan",
    city: "New York",
    country: "United States",
    countryCode: "US",
    latitude: 40.7586,
    longitude: -73.9818,
    venueAreas: [
      { id: "area-fox-ny-studio-f", name: "Studio F (Prime-Time & Hannity)", areaType: "room" },
      { id: "area-fox-ny-studio-j", name: "Studio J (The Sunday Briefing)", areaType: "room" },
      { id: "area-fox-ny-studio-m", name: "Studio M (The Faulkner Focus)", areaType: "room" },
    ],
  },
  "cnn washington bureau": {
    canonicalVenue: "CNN Washington Bureau",
    venueType: "media-center",
    streetAddress: "820 First Street NE",
    district: "Capitol Hill / NoMa",
    city: "Washington, D.C.",
    country: "United States",
    countryCode: "US",
    latitude: 38.9004,
    longitude: -77.0062,
    venueAreas: [
      { id: "area-cnn-dc-situation-room", name: "The Situation Room & State of the Union Studio", areaType: "room" },
    ],
  },
  "fox news washington bureau": {
    canonicalVenue: "Fox News Washington Bureau",
    venueType: "media-center",
    streetAddress: "400 North Capitol Street NW",
    district: "Capitol Hill",
    city: "Washington, D.C.",
    country: "United States",
    countryCode: "US",
    latitude: 38.8953,
    longitude: -77.0094,
    venueAreas: [
      { id: "area-fox-dc-studio-1", name: "Studio 1 (Special Report with Bret Baier)", areaType: "room" },
    ],
  },
  "c-span washington broadcast studios": {
    canonicalVenue: "C-SPAN Washington Broadcast Studios",
    venueType: "media-center",
    streetAddress: "400 North Capitol Street NW, Suite 650",
    district: "Capitol Hill",
    city: "Washington, D.C.",
    country: "United States",
    countryCode: "US",
    latitude: 38.8953,
    longitude: -77.0094,
    venueAreas: [
      { id: "area-cspan-dc-studio-a", name: "Washington Journal Broadcast Studio", areaType: "room" },
    ],
  },
  "bloomberg television studios (731 lexington avenue)": {
    canonicalVenue: "Bloomberg Television Studios (731 Lexington Avenue)",
    venueType: "media-center",
    streetAddress: "731 Lexington Avenue",
    district: "Midtown East",
    city: "New York",
    country: "United States",
    countryCode: "US",
    latitude: 40.7616,
    longitude: -73.9680,
    venueAreas: [
      { id: "area-charlie-rose-studio", name: "Charlie Rose Oak Table Studio", areaType: "room" },
    ],
  },
  "wnet tisch studios (lincoln center)": {
    canonicalVenue: "WNET Tisch Studios (Lincoln Center)",
    venueType: "media-center",
    streetAddress: "66th Street & Broadway",
    district: "Upper West Side",
    city: "New York",
    country: "United States",
    countryCode: "US",
    latitude: 40.7736,
    longitude: -73.9822,
    venueAreas: [
      { id: "area-firing-line-studio", name: "Firing Line Broadcast Studio", areaType: "room" },
    ],
  },
  "abc news headquarters (77 west 66th street)": {
    canonicalVenue: "ABC News Headquarters (77 West 66th Street)",
    venueType: "media-center",
    streetAddress: "77 West 66th Street",
    district: "Upper West Side",
    city: "New York",
    country: "United States",
    countryCode: "US",
    latitude: 40.7738,
    longitude: -73.9800,
    venueAreas: [
      { id: "area-abc-ny-tv1", name: "Studio TV-1 (This Week & World News Tonight)", areaType: "room" },
    ],
  },
  "newsmax media new york bureau": {
    canonicalVenue: "Newsmax Media New York Bureau",
    venueType: "media-center",
    streetAddress: "805 Third Avenue",
    district: "Midtown East",
    city: "New York",
    country: "United States",
    countryCode: "US",
    latitude: 40.7556,
    longitude: -73.9712,
    venueAreas: [
      { id: "area-newsmax-ny-record", name: "The Record Broadcast Studio", areaType: "room" },
    ],
  },
  "full send podcast studios": {
    canonicalVenue: "Full Send Podcast Studios",
    venueType: "media-center",
    streetAddress: "Brickell Avenue Media Complex",
    district: "Brickell",
    city: "Miami",
    country: "United States",
    countryCode: "US",
    latitude: 25.7617,
    longitude: -80.1918,
    venueAreas: [
      { id: "area-full-send-main", name: "Main Podcast Recording Studio", areaType: "room" },
    ],
  },
  "triggernometry broadcast studio": {
    canonicalVenue: "TRIGGERnometry Broadcast Studio",
    venueType: "media-center",
    streetAddress: "Central London Broadcast Suite",
    district: "Westminster",
    city: "London",
    country: "United Kingdom",
    countryCode: "GB",
    latitude: 51.5072,
    longitude: -0.1276,
    venueAreas: [
      { id: "area-triggernometry-set", name: "Main Interview Set", areaType: "room" },
    ],
  },
  "jerusalem capital studios (jcs)": {
    canonicalVenue: "Jerusalem Capital Studios (JCS)",
    venueType: "media-center",
    streetAddress: "206 Jaffa Road",
    district: "Romema",
    city: "Jerusalem",
    country: "Israel",
    countryCode: "IL",
    latitude: 31.7891,
    longitude: 35.2032,
    venueAreas: [
      { id: "area-jcs-channel-2", name: "Channel 2 News Broadcast Studio", areaType: "room" },
    ],
  },
  "israeli broadcasting authority (iba) television house": {
    canonicalVenue: "Israeli Broadcasting Authority (IBA) Television House",
    venueType: "media-center",
    streetAddress: "Torah MiTzion Street",
    district: "Romema",
    city: "Jerusalem",
    country: "Israel",
    countryCode: "IL",
    latitude: 31.7912,
    longitude: 35.2015,
    venueAreas: [
      { id: "area-iba-mabat-studio", name: "Mabat LaHadashot Main Studio", areaType: "room" },
    ],
  },
  "kol israel broadcasting complex": {
    canonicalVenue: "Kol Israel Broadcasting Complex",
    venueType: "media-center",
    streetAddress: "21 Heleni HaMalka Street",
    district: "Russian Compound",
    city: "Jerusalem",
    country: "Israel",
    countryCode: "IL",
    latitude: 31.7820,
    longitude: 35.2215,
    venueAreas: [
      { id: "area-kol-israel-news", name: "National Radio Newsroom", areaType: "room" },
    ],
  },
  "reshet 13 broadcast studios (ramat hahayal)": {
    canonicalVenue: "Reshet 13 Broadcast Studios (Ramat HaHayal)",
    venueType: "media-center",
    streetAddress: "24 HaBarzel Street",
    district: "Ramat HaHayal",
    city: "Tel Aviv",
    country: "Israel",
    countryCode: "IL",
    latitude: 32.1098,
    longitude: 34.8402,
    venueAreas: [
      { id: "area-reshet-13-news", name: "Channel 13 News Studio", areaType: "room" },
    ],
  },
  "herzliya studios (ulpanei herzliya)": {
    canonicalVenue: "Herzliya Studios (Ulpanei Herzliya)",
    venueType: "media-center",
    streetAddress: "4 HaKesem Street",
    district: "Herzliya / Tel Aviv Metro",
    city: "Tel Aviv",
    country: "Israel",
    countryCode: "IL",
    latitude: 32.1624,
    longitude: 34.8447,
    venueAreas: [
      { id: "area-herzliya-broadcast", name: "Soundstage 1 & Broadcast Desk", areaType: "hall" },
    ],
  },
  "jerusalem international convention center (binyanei hauma)": {
    canonicalVenue: "Jerusalem International Convention Center (Binyanei HaUma)",
    venueType: "summit-center",
    streetAddress: "1 Shazar Boulevard",
    district: "Givat Ram",
    city: "Jerusalem",
    country: "Israel",
    countryCode: "IL",
    latitude: 31.7865,
    longitude: 35.2027,
    venueAreas: [
      { id: "area-icc-jerusalem-ushishkin", name: "Ussishkin Auditorium", areaType: "hall" },
    ],
  },
  "ministry of foreign affairs of israel": {
    canonicalVenue: "Ministry of Foreign Affairs of Israel",
    venueType: "diplomatic-mission",
    streetAddress: "9 Yitzhak Rabin Boulevard, Kiryat Ben-Gurion",
    district: "Givat Ram",
    city: "Jerusalem",
    country: "Israel",
    countryCode: "IL",
    latitude: 31.7805,
    longitude: 35.1995,
    venueAreas: [
      { id: "area-mfa-israel-briefing", name: "Diplomatic Briefing Hall", areaType: "hall" },
    ],
  },
  "ministry of finance of israel": {
    canonicalVenue: "Ministry of Finance of Israel",
    venueType: "executive-residence",
    streetAddress: "1 Kaplan Street, Kiryat Ben-Gurion",
    district: "Givat Ram",
    city: "Jerusalem",
    country: "Israel",
    countryCode: "IL",
    latitude: 31.7812,
    longitude: 35.2025,
    venueAreas: [
      { id: "area-mof-israel-minister", name: "Minister's Conference Suite", areaType: "room" },
    ],
  },
  "expo tel aviv (tel aviv convention center)": {
    canonicalVenue: "Expo Tel Aviv (Tel Aviv Convention Center)",
    venueType: "summit-center",
    streetAddress: "101 Rokach Boulevard",
    district: "Mercaz HaYeridim",
    city: "Tel Aviv",
    country: "Israel",
    countryCode: "IL",
    latitude: 32.1053,
    longitude: 34.8069,
    venueAreas: [
      { id: "area-expo-tlv-pavilion-1", name: "Pavilion 1 Plenary Hall", areaType: "hall" },
      { id: "area-expo-tlv-pavilion-10", name: "Pavilion 10 Convention Hall", areaType: "hall" },
    ],
  },
  "palace of the parliament (palatul parlamentului)": {
    canonicalVenue: "Palace of the Parliament (Palatul Parlamentului)",
    venueType: "parliament",
    streetAddress: "Strada Izvor 2-4",
    district: "Sector 5",
    city: "Bucharest",
    country: "Romania",
    countryCode: "RO",
    latitude: 44.4275,
    longitude: 26.0875,
    venueAreas: [
      { id: "area-bucharest-parliament-union", name: "Union Hall (Sala Unirii)", areaType: "hall" },
    ],
  },
  "secretariat of foreign affairs (sre tlatelolco)": {
    canonicalVenue: "Secretariat of Foreign Affairs (SRE Tlatelolco)",
    venueType: "diplomatic-mission",
    streetAddress: "Plaza Juárez 20, Centro",
    district: "Cuauhtémoc",
    city: "Mexico City",
    country: "Mexico",
    countryCode: "MX",
    latitude: 19.4352,
    longitude: -99.1444,
    venueAreas: [
      { id: "area-sre-mexico-morelos", name: "Salón José María Morelos y Pavón", areaType: "hall" },
    ],
  },
  "ministry of foreign affairs of the russian federation": {
    canonicalVenue: "Ministry of Foreign Affairs of the Russian Federation",
    venueType: "diplomatic-mission",
    streetAddress: "32/34 Smolenskaya-Sennaya Square",
    district: "Arbat",
    city: "Moscow",
    country: "Russia",
    countryCode: "RU",
    latitude: 55.7463,
    longitude: 37.5844,
    venueAreas: [
      { id: "area-mid-moscow-reception", name: "State Reception House (Spiridonovka 17)", areaType: "hall" },
    ],
  },
  "ittihadiya palace (heliopolis palace)": {
    canonicalVenue: "Ittihadiya Palace (Heliopolis Palace)",
    venueType: "executive-residence",
    streetAddress: "Al-Ahram Street, Heliopolis",
    district: "Heliopolis",
    city: "Cairo",
    country: "Egypt",
    countryCode: "EG",
    latitude: 30.0886,
    longitude: 31.3194,
    venueAreas: [
      { id: "area-ittihadiya-summit", name: "Presidential Summit Hall", areaType: "hall" },
    ],
  },
  "now 14 washington bureau": {
    canonicalVenue: "Now 14 Washington Bureau",
    venueType: "media-center",
    streetAddress: "529 14th Street NW",
    district: "Downtown",
    city: "Washington, D.C.",
    country: "United States",
    countryCode: "US",
    latitude: 38.8972,
    longitude: -77.0315,
    venueAreas: [
      { id: "area-now14-dc-briefing", name: "Diplomatic Interview Suite", areaType: "room" },
    ],
  },
  "washington hilton (international ballroom)": {
    canonicalVenue: "Washington Hilton (International Ballroom)",
    venueType: "hotel",
    streetAddress: "1919 Connecticut Avenue NW",
    district: "Dupont Circle / Kalorama",
    city: "Washington, D.C.",
    country: "United States",
    countryCode: "US",
    latitude: 38.9163,
    longitude: -77.0452,
    venueAreas: [
      { id: "area-washington-hilton-ballroom", name: "International Ballroom", areaType: "hall" },
    ],
  },
  "the washington institute for near east policy": {
    canonicalVenue: "The Washington Institute for Near East Policy",
    venueType: "academic-institution",
    streetAddress: "1111 19th Street NW",
    district: "Golden Triangle",
    city: "Washington, D.C.",
    country: "United States",
    countryCode: "US",
    latitude: 38.9042,
    longitude: -77.0435,
    venueAreas: [
      { id: "area-winep-soref", name: "Soref Conference Hall", areaType: "hall" },
    ],
  },
  "national press club": {
    canonicalVenue: "National Press Club",
    venueType: "media-center",
    streetAddress: "529 14th Street NW, 13th Floor",
    district: "Downtown",
    city: "Washington, D.C.",
    country: "United States",
    countryCode: "US",
    latitude: 38.8972,
    longitude: -77.0315,
    venueAreas: [
      { id: "area-npc-ballroom", name: "Main Ballroom", areaType: "hall" },
      { id: "area-npc-holeman", name: "Holeman Lounge", areaType: "room" },
    ],
  },
  "mount herzl": {
    canonicalVenue: "Mount Herzl National Cemetery",
    venueType: "memorial",
    streetAddress: "Herzl Boulevard",
    district: "Bayit VeGan",
    city: "Jerusalem",
    country: "Israel",
    countryCode: "IL",
    latitude: 31.7744,
    longitude: 35.1806,
    venueAreas: [
      { id: "area-herzl-great-leaders", name: "Plot of the Great Leaders of the Nation", areaType: "outdoor" },
      { id: "area-herzl-plaza", name: "Mount Herzl Ceremonial Plaza", areaType: "outdoor" },
    ],
  },
  "yad vashem": {
    canonicalVenue: "Yad Vashem (World Holocaust Remembrance Center)",
    venueType: "memorial",
    streetAddress: "Har HaZikaron",
    district: "Mount Herzl",
    city: "Jerusalem",
    country: "Israel",
    countryCode: "IL",
    latitude: 31.7742,
    longitude: 35.1754,
    venueAreas: [
      { id: "area-yad-vashem-hall-remembrance", name: "Hall of Remembrance (Ohel Yizkor)", areaType: "hall" },
      { id: "area-yad-vashem-warsaw-plaza", name: "Warsaw Ghetto Square", areaType: "outdoor" },
    ],
  },
  "weizmann institute of science": {
    canonicalVenue: "Weizmann Institute of Science",
    venueType: "university",
    streetAddress: "234 Herzl Street",
    district: "Rehovot",
    city: "Rehovot",
    country: "Israel",
    countryCode: "IL",
    latitude: 31.9056,
    longitude: 34.8094,
    venueAreas: [
      { id: "area-weizmann-wix", name: "Michael Sela Auditorium", areaType: "hall" },
    ],
  },
  "770 eastern parkway": {
    canonicalVenue: "770 Eastern Parkway (Lubavitch World Headquarters)",
    venueType: "religious-center",
    streetAddress: "770 Eastern Parkway",
    district: "Crown Heights",
    city: "Brooklyn",
    country: "United States",
    countryCode: "US",
    latitude: 40.6689,
    longitude: -73.9427,
    venueAreas: [
      { id: "area-770-main-synagogue", name: "Main Synagogue Sanctuary", areaType: "hall" },
      { id: "area-770-rebbe-study", name: "The Rebbe's Study (Yechidus Room)", areaType: "room" },
    ],
  },
  "air force one (boeing vc-25a / sam 28000 / sam 29000)": {
    canonicalVenue: "Air Force One (Boeing VC-25A / SAM 28000 / SAM 29000)",
    venueType: "transport",
    isMobileVessel: true,
    vesselType: "aircraft",
    homeBasePlaceId: "plc-joint-base-andrews",
    district: "Presidential Airlift Group",
    city: "Camp Springs",
    country: "United States",
    countryCode: "US",
    latitude: 38.8108,
    longitude: -76.8670,
    venueAreas: [
      { id: "area-afo-presidential-suite", name: "Presidential Executive Suite", areaType: "room" },
      { id: "area-afo-conference-room", name: "Airborne Situation & Conference Room", areaType: "room" },
      { id: "area-afo-press-cabin", name: "Press Pool Cabin", areaType: "room" },
    ],
  },
  "marine one (sikorsky vh-3d / vh-92a)": {
    canonicalVenue: "Marine One (Sikorsky VH-3D / VH-92A)",
    venueType: "transport",
    isMobileVessel: true,
    vesselType: "aircraft",
    homeBasePlaceId: "plc-mcaf-quantico",
    district: "Marine Helicopter Squadron One",
    city: "Quantico",
    country: "United States",
    countryCode: "US",
    latitude: 38.5035,
    longitude: -77.3053,
    venueAreas: [
      { id: "area-m1-executive-cabin", name: "Presidential Passenger Cabin", areaType: "room" },
    ],
  },
  "british royal train": {
    canonicalVenue: "British Royal Train",
    venueType: "transport",
    isMobileVessel: true,
    vesselType: "train",
    homeBasePlaceId: "plc-wolverton-works",
    district: "Network Rail Royal Operations",
    city: "London",
    country: "United Kingdom",
    countryCode: "GB",
    latitude: 51.5072,
    longitude: -0.1276,
    venueAreas: [
      { id: "area-royal-train-saloon", name: "Sovereign's Saloon Carriage", areaType: "room" },
    ],
  },
  "zion square": {
    canonicalVenue: "Zion Square",
    venueType: "public-square",
    streetAddress: "Jaffa Road and Ben Yehuda Street",
    district: "Downtown Triangle",
    city: "Jerusalem",
    country: "Israel",
    countryCode: "IL",
    latitude: 31.7828,
    longitude: 35.2185,
    venueAreas: [
      { id: "area-zion-square-plenary", name: "Zion Square Open Plaza", areaType: "outdoor" },
    ],
  },
  "erez border terminal": {
    canonicalVenue: "Erez Border Terminal",
    venueType: "border-terminal",
    streetAddress: "Route 4, Erez Crossing Terminal",
    district: "Northern Gaza Border",
    city: "Erez",
    country: "Israel",
    countryCode: "IL",
    latitude: 31.5583,
    longitude: 34.5444,
    venueAreas: [
      { id: "area-erez-terminal-compound", name: "Erez Terminal VIP Conference Hall", areaType: "hall" },
    ],
  },
  "foreign correspondents' club of japan": {
    canonicalVenue: "Foreign Correspondents' Club of Japan",
    venueType: "press-club",
    streetAddress: "3-2-3 Marunouchi, Chiyoda-ku",
    district: "Marunouchi",
    city: "Tokyo",
    country: "Japan",
    countryCode: "JP",
    latitude: 35.6748,
    longitude: 139.7618,
    venueAreas: [
      { id: "area-fccj-main-hall", name: "FCCJ Main Press Conference Room", areaType: "hall" },
    ],
  },
  "jerusalem hilton hotel": {
    canonicalVenue: "Jerusalem Hilton Hotel",
    venueType: "hotel",
    streetAddress: "1 Ha-Aliya Street",
    district: "Givat Ram",
    city: "Jerusalem",
    country: "Israel",
    countryCode: "IL",
    latitude: 31.7865,
    longitude: 35.2023,
    venueAreas: [
      { id: "area-jerusalem-hilton-ballroom", name: "Grand Ballroom", areaType: "hall" },
    ],
  },
  "lauder-reut educational complex": {
    canonicalVenue: "Lauder-Reut Educational Complex",
    venueType: "educational-institution",
    streetAddress: "15 Iuliu Barasch Street",
    district: "Sector 3",
    city: "Bucharest",
    country: "Romania",
    countryCode: "RO",
    latitude: 44.4312,
    longitude: 26.1135,
    venueAreas: [
      { id: "area-lauder-reut-auditorium", name: "Main Auditorium", areaType: "hall" },
    ],
  },
  "ma'ale adumim municipal complex": {
    canonicalVenue: "Ma'ale Adumim Municipal Complex",
    venueType: "civic-center",
    streetAddress: "Derech Kedem",
    district: "Judea and Samaria",
    city: "Ma'ale Adumim",
    country: "West Bank",
    countryCode: "PS",
    latitude: 31.7917,
    longitude: 35.2972,
    venueAreas: [
      { id: "area-maale-adumim-plenary", name: "Municipal Assembly Hall", areaType: "hall" },
    ],
  },
};

const GAZETTEER_ALIASES: Record<string, string> = {
  "fontainebleau miami beach lobby": "fontainebleau miami beach",
  "white house": "the white house",
  "the white house - oval office": "the white house",
  "the white house - east room": "the white house",
  "the white house - diplomatic reception room": "the white house",
  "the white house - south lawn": "the white house",
  "oval office, white house": "the white house",
  "state dining room, white house": "the white house",
  "white house east room": "the white house",
  "white house oval office": "the white house",
  "us capitol": "united states capitol",
  "united states capitol - house chamber": "united states capitol",
  "un headquarters": "united nations headquarters",
  "flushing meadows plenary hall": "new york city building (flushing meadows)",
  "knesset": "the knesset",
  "the knesset plenary chamber": "the knesset",
  "prime minister’s office": "prime minister's office",
  "mar-a-lago": "mar-a-lago club",
  "camp david presidential retreat": "camp david",
  "wye river conference centers": "wye river conference center",
  "royal palace of madrid (palacio real)": "royal palace of madrid",
  "palacio real de madrid (royal palace)": "royal palace of madrid",
  "palacio real": "royal palace of madrid",
  "palacio de las cortes (congreso de los diputados)": "palacio de las cortes",
  "foreign and commonwealth office": "foreign, commonwealth & development office",
  "foreign office, whitehall": "foreign, commonwealth & development office",
  "westminster abbey and st george's chapel windsor": "westminster abbey",
  "bellevue palace (schloss bellevue)": "bellevue palace",
  "reichstag building (bundestag)": "reichstag building",
  "palace of justice - courtroom 600": "palace of justice",
  "royal palace of brussels (palais royal)": "royal palace of brussels",
  "palace of the nation (belgian federal parliament)": "palace of the nation",
  "de nieuwe kerk amsterdam": "de nieuwe kerk",
  "peace palace - great hall of justice": "peace palace",
  "royal palace of stockholm (stockholms slott)": "royal palace of stockholm",
  "drottningholm palace (drottningholms slott)": "drottningholm palace",
  "stockholm concert hall (konserthuset)": "stockholm concert hall",
  "stockholm concert hall (konserthuset) and stockholm city hall (stadshuset)": "stockholm concert hall",
  "stockholm city hall (stadshuset)": "stockholm city hall",
  "palais princier": "palais princier de monaco",
  "prince's palace of monaco": "palais princier de monaco",
  "cour d'honneur du palais princier": "palais princier de monaco",
  "schloss vaduz (vaduz castle)": "schloss vaduz",
  "royal palace of bucharest (palatul regal)": "royal palace of bucharest",
  "elisabeta palace (palatul elisabeta)": "elisabeta palace",
  "national palace of mafra (basilica of mafra)": "national palace of mafra",
  "metropolitan cathedral of athens (mitropoli)": "metropolitan cathedral of athens",
  "royal compound (kraljevski dvor)": "the royal palace (kraljevski dvor)",
  "royal palace of belgrade": "the royal palace (kraljevski dvor)",
  "oslo city hall (oslo radhus)": "oslo city hall",
  "university of oslo - aula": "university of oslo",
  "maison de saussure & villa fleur d'eau": "villa fleur d'eau",
  "palais coburg hotel residenz": "palais coburg",
  "headquarters of the food and agriculture organization (fao)": "food and agriculture organization (fao) headquarters",
  "omaha beach international memorial tribune": "omaha beach memorial tribune",
  "beit ha'am (gerard bechar center)": "gerard bechar center (beit ha'am)",
  "tel aviv museum of art (independence hall)": "independence hall (dizengoff house)",
  "kedma hotel & david ben-gurion gravesite": "kedma hotel isrotel",
  "ben-gurion international airport": "ben gurion international airport",
  "ben gurion airport": "ben gurion international airport",
  "the oxford union": "the oxford union society",
  "oxford union": "the oxford union society",
  "dirksen building": "dirksen senate office building",
  "keflavik international airport": "keflavík international airport",
  "hafnarstraeti pedestrian center": "hafnarstræti pedestrian center",
  "bankastraeti": "bankastræti",
  "talktv studio": "talktv studio (the news building)",
  "cnn studio": "cnn broadcast studios (time warner center)",
  "cnn remote studio": "cnn broadcast studios (time warner center)",
  "fox news studio": "fox news headquarters (1211 avenue of the americas)",
  "fox news / the sunday briefing": "fox news headquarters (1211 avenue of the americas)",
  "fox news": "fox news headquarters (1211 avenue of the americas)",
  "fox news / the faulkner focus": "fox news headquarters (1211 avenue of the americas)",
  "cnn washington studio": "cnn washington bureau",
  "fox news / hannity": "fox news washington bureau",
  "fox news / life, liberty & levin": "fox news washington bureau",
  "fox news / bret baier": "fox news washington bureau",
  "fox news / special report": "fox news washington bureau",
  "c-span studio": "c-span washington broadcast studios",
  "charlie rose studio": "bloomberg television studios (731 lexington avenue)",
  "firing line studio": "wnet tisch studios (lincoln center)",
  "abc news": "abc news headquarters (77 west 66th street)",
  "newsmax / the record": "newsmax media new york bureau",
  "full send podcast": "full send podcast studios",
  "triggernometry": "triggernometry broadcast studio",
  "channel 2 studio": "jerusalem capital studios (jcs)",
  "pbs frontline interview": "jerusalem capital studios (jcs)",
  "israeli public television studio": "israeli broadcasting authority (iba) television house",
  "kol israel": "kol israel broadcasting complex",
  "channel 13": "reshet 13 broadcast studios (ramat hahayal)",
  "cbs news interview location": "herzliya studios (ulpanei herzliya)",
  "business community forum": "jerusalem international convention center (binyanei hauma)",
  "likud leadership election": "jerusalem international convention center (binyanei hauma)",
  "jns international policy summit": "jerusalem international convention center (binyanei hauma)",
  "foreign ministry": "ministry of foreign affairs of israel",
  "ministry of finance": "ministry of finance of israel",
  "likud central committee": "expo tel aviv (tel aviv convention center)",
  "likud conference": "expo tel aviv (tel aviv convention center)",
  "likud primary": "expo tel aviv (tel aviv convention center)",
  "business conference": "expo tel aviv (tel aviv convention center)",
  "bucharest press venue": "palace of the parliament (palatul parlamentului)",
  "mexico city press venue": "secretariat of foreign affairs (sre tlatelolco)",
  "russian foreign ministry": "ministry of foreign affairs of the russian federation",
  "channel 14": "now 14 washington bureau",
  "ronald reagan banquet": "washington hilton (international ballroom)",
  "the washington institute": "the washington institute for near east policy",
  "erez crossing": "erez border terminal",
  "foreign correspondents’ club of japan": "foreign correspondents' club of japan",
  "maale adumim": "ma'ale adumim municipal complex",
  "prime minister’s official media channels": "prime minister's office",
  "prime minister's official media channels": "prime minister's office",
  "air force one": "air force one (boeing vc-25a / sam 28000 / sam 29000)",
  "air force one (boeing vc-25a / sam 28000 & 29000)": "air force one (boeing vc-25a / sam 28000 / sam 29000)",
  "marine one": "marine one (sikorsky vh-3d / vh-92a)",
};

for (const [alias, canonicalKey] of Object.entries(GAZETTEER_ALIASES)) {
  if (GLOBAL_GAZETTEER_METADATA[canonicalKey]) {
    GLOBAL_GAZETTEER_METADATA[alias] = GLOBAL_GAZETTEER_METADATA[canonicalKey];
  }
}


export const COUNTRY_CODE_MAP: Record<string, string> = {
  "United States": "US",
  "Israel": "IL",
  "United Kingdom": "GB",
  "Jordan": "JO",
  "Egypt": "EG",
  "France": "FR",
  "Germany": "DE",
  "Spain": "ES",
  "Switzerland": "CH",
  "Austria": "AT",
  "Netherlands": "NL",
  "Saudi Arabia": "SA",
  "United Arab Emirates": "AE",
  "State of Palestine": "PS",
  "Palestine": "PS",
  "West Bank": "PS",
  "China": "CN",
  "Russia": "RU",
  "Bahrain": "BH",
  "Morocco": "MA",
  "Japan": "JP",
  "Italy": "IT",
  "Turkey": "TR",
  "Lebanon": "LB",
  "Syria": "SY",
  "Iran": "IR",
  "Belgium": "BE",
  "Canada": "CA",
  "Australia": "AU",
  "Poland": "PL",
  "Ukraine": "UA",
  "Sweden": "SE",
  "Norway": "NO",
  "Denmark": "DK",
  "Finland": "FI",
  "Ireland": "IE",
  "New Zealand": "NZ",
  "India": "IN",
  "Brazil": "BR",
  "Mexico": "MX",
  "South Africa": "ZA",
  "South Korea": "KR",
  "Singapore": "SG",
  "Qatar": "QA",
  "Kuwait": "KW",
  "Oman": "OM",
  "Iraq": "IQ",
  "Yemen": "YE",
  "Vatican City": "VA",
  "Monaco": "MC",
  "Liechtenstein": "LI",
  "Luxembourg": "LU",
  "Greece": "GR",
  "Romania": "RO",
  "Portugal": "PT",
  "Serbia": "RS",
  "Iceland": "IS",
};

export const CODE_TO_COUNTRY_MAP: Record<string, string> = {
  US: "United States",
  USA: "United States",
  IL: "Israel",
  GB: "United Kingdom",
  UK: "United Kingdom",
  JO: "Jordan",
  EG: "Egypt",
  FR: "France",
  DE: "Germany",
  ES: "Spain",
  CH: "Switzerland",
  AT: "Austria",
  NL: "Netherlands",
  SA: "Saudi Arabia",
  AE: "United Arab Emirates",
  PS: "State of Palestine",
  CN: "China",
  RU: "Russia",
  BH: "Bahrain",
  MA: "Morocco",
  JP: "Japan",
  IT: "Italy",
  TR: "Turkey",
  LB: "Lebanon",
  SY: "Syria",
  IR: "Iran",
  BE: "Belgium",
  CA: "Canada",
  AU: "Australia",
  PL: "Poland",
  UA: "Ukraine",
  SE: "Sweden",
  NO: "Norway",
  DK: "Denmark",
  FI: "Finland",
  IE: "Ireland",
  NZ: "New Zealand",
  IN: "India",
  BR: "Brazil",
  MX: "Mexico",
  ZA: "South Africa",
  KR: "South Korea",
  SG: "Singapore",
  QA: "Qatar",
  KW: "Kuwait",
  OM: "Oman",
  IQ: "Iraq",
  YE: "Yemen",
  VA: "Vatican City",
  MC: "Monaco",
  LI: "Liechtenstein",
  LU: "Luxembourg",
  GR: "Greece",
  RO: "Romania",
  PT: "Portugal",
  RS: "Serbia",
  IS: "Iceland",
};

const NORMALIZED_COUNTRY_MAP: Record<string, string> = Object.fromEntries(
  Object.entries(COUNTRY_CODE_MAP).map(([k, v]) => [k.toLowerCase(), v])
);

const CITY_ALIASES: Record<string, string> = {
  "washington dc": "Washington, D.C.",
  "washington, dc": "Washington, D.C.",
  "washington, d.c.": "Washington, D.C.",
  "washington d.c.": "Washington, D.C.",
  "washington": "Washington, D.C.",
  "district of columbia": "Washington, D.C.",
  "nyc": "New York City",
  "new york": "New York City",
  "new york city": "New York City",
  "la": "Los Angeles",
  "los angeles": "Los Angeles",
  "westminster": "London",
  "city of westminster": "London",
  "the hague": "The Hague",
  "'s-gravenhage": "The Hague",
  "den haag": "The Hague",
};

export function normalizeCityName(city?: string | null): string {
  if (!city) return "";
  let trimmed = city.trim();
  trimmed = trimmed.replace(/,\s*(?:[A-Z]{2}|[A-Z][a-z]+)$/i, "").trim();
  const lower = trimmed.toLowerCase();
  const cleaned = lower.replace(/[.,]/g, " ").replace(/\s+/g, " ").trim();
  if (CITY_ALIASES[lower]) return CITY_ALIASES[lower];
  if (CITY_ALIASES[cleaned]) return CITY_ALIASES[cleaned];
  return trimmed;
}

export function isSameCity(cityA?: string | null, cityB?: string | null): boolean {
  if (!cityA || !cityB) return false;
  const normA = normalizeCityName(cityA).toLowerCase();
  const normB = normalizeCityName(cityB).toLowerCase();
  if (normA === normB) return true;
  const cleanA = cityA.toLowerCase().replace(/[^a-z0-9]/g, "");
  const cleanB = cityB.toLowerCase().replace(/[^a-z0-9]/g, "");
  return Boolean(cleanA && cleanB && cleanA === cleanB);
}

/**
 * Resolves a country name or ISO code to a single canonical sovereign country name.
 * When given a compound slash- or semicolon-delimited string, resolves the first nonempty component.
 */
export function resolveCanonicalCountryName(countryOrCode?: string | null): string {
  if (!countryOrCode) return "Unknown";
  let trimmed = countryOrCode.trim();
  if (trimmed.includes("/") || trimmed.includes(";")) {
    const firstPart = trimmed
      .split(/[/;]/)
      .map((p) => p.trim())
      .find(Boolean);
    if (!firstPart) return "Unknown";
    trimmed = firstPart;
  }
  const lower = trimmed.toLowerCase();
  const upper = trimmed.toUpperCase();
  if (CODE_TO_COUNTRY_MAP[upper]) {
    return CODE_TO_COUNTRY_MAP[upper];
  }
  const codeFromMap =
    COUNTRY_CODE_MAP[trimmed] ||
    NORMALIZED_COUNTRY_MAP[lower] ||
    COUNTRY_CODE_MAP[upper];
  if (codeFromMap && CODE_TO_COUNTRY_MAP[codeFromMap]) {
    return CODE_TO_COUNTRY_MAP[codeFromMap];
  }
  return trimmed || "Unknown";
}

/**
 * Resolves WGS-84 coordinates for a place, venue, or city using the authoritative gazetteer.
 */
function normalizeGazetteerKey(str: string): string {
  return str
    .toLowerCase()
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ð/g, "d")
    .replace(/þ/g, "th")
    .replace(/æ/g, "ae")
    .replace(/œ/g, "oe")
    .replace(/ß/g, "ss");
}

const GAZETTEER_CITY_COUNTRIES: Record<string, string> = {
  jerusalem: "Israel",
  "tel aviv": "Israel",
  "lod area": "Israel",
  lod: "Israel",
  rehovot: "Israel",
  erez: "Israel",
  gaza: "State of Palestine",
  "maale adumim": "West Bank",
  "ma'ale adumim": "West Bank",
  haifa: "Israel",
  beersheba: "Israel",
  ramallah: "State of Palestine",
  "sde boker": "Israel",
  "new york": "United States",
  brooklyn: "United States",
  washington: "United States",
  "washington dc": "United States",
  "washington, d.c.": "United States",
  annapolis: "United States",
  "palm beach": "United States",
  thurmont: "United States",
  queenstown: "United States",
  wye: "United States",
  london: "United Kingdom",
  windsor: "United Kingdom",
  paris: "France",
  versailles: "France",
  "saint-laurent-sur-mer": "France",
  madrid: "Spain",
  cairo: "Egypt",
  tokyo: "Japan",
  moscow: "Russia",
  "saint petersburg": "Russia",
  bucharest: "Romania",
  "curtea de arges": "Romania",
  "mexico city": "Mexico",
  rome: "Italy",
  berlin: "Germany",
  nuremberg: "Germany",
  geneva: "Switzerland",
  brussels: "Belgium",
  vienna: "Austria",
  amsterdam: "Netherlands",
  "the hague": "Netherlands",
  copenhagen: "Denmark",
  stockholm: "Sweden",
  oslo: "Norway",
  reykjavik: "Iceland",
  "monaco-ville": "Monaco",
  vaduz: "Liechtenstein",
  "luxembourg city": "Luxembourg",
  athens: "Greece",
  mafra: "Portugal",
  belgrade: "Serbia",
  riyadh: "Saudi Arabia",
  doha: "Qatar",
  "abu dhabi": "United Arab Emirates",
  dubai: "United Arab Emirates",
  amman: "Jordan",
  aqaba: "Jordan",
  beirut: "Lebanon",
  ankara: "Turkey",
  istanbul: "Turkey",
  beijing: "China",
  singapore: "Singapore",
  seoul: "South Korea",
  ottawa: "Canada",
  canberra: "Australia",
  sydney: "Australia",
  oxford: "United Kingdom",
  hackensack: "United States",
  englewood: "United States",
  akureyri: "Iceland",
  florence: "Italy",
  ferrara: "Italy",
  "east rutherford": "United States",
  "miami beach": "United States",
};

export function resolveGazetteerCoordinates(location: {
  venue?: string | null;
  city?: string | null;
  country?: string | null;
}): { latitude: number; longitude: number; source: "venue" | "city" } | null {
  if (typeof location.venue === "string" && location.venue.trim()) {
    const venueNorm = location.venue.trim().toLowerCase();
    const venueClean = normalizeGazetteerKey(location.venue);
    const venueMeta = resolveVenueMetadata(location.venue);
    const rawCity = typeof location.city === "string" ? location.city.trim() : "";
    const hasCityConstraint = Boolean(
      rawCity &&
        rawCity.toLowerCase() !== "unknown" &&
        rawCity.toLowerCase() !== "location not established"
    );
    const rawCountry = typeof location.country === "string" ? location.country.trim() : "";
    const reqCountry = rawCountry ? resolveCanonicalCountryName(rawCountry).toLowerCase() : "";
    const hasCountryConstraint = Boolean(
      reqCountry && reqCountry !== "unknown" && reqCountry !== "international"
    );

    const isVenueGeographyCompatible = (): boolean => {
      if (venueMeta?.isMobileVessel) return false;
      if (!venueMeta) return true;
      if (hasCityConstraint && !isSameHierarchyCity(rawCity, venueMeta.city)) {
        return false;
      }
      if (hasCountryConstraint) {
        const metaCountry = resolveCanonicalCountryName(venueMeta.country).toLowerCase();
        if (metaCountry !== reqCountry) return false;
      }
      return true;
    };

    if (isVenueGeographyCompatible()) {
      if (Object.prototype.hasOwnProperty.call(GLOBAL_GAZETTEER_COORDINATES, venueNorm)) {
        const coords = GLOBAL_GAZETTEER_COORDINATES[venueNorm];
        if (Array.isArray(coords) && typeof coords[0] === "number" && typeof coords[1] === "number") {
          return { latitude: coords[0], longitude: coords[1], source: "venue" };
        }
      }
      if (Object.prototype.hasOwnProperty.call(GLOBAL_GAZETTEER_COORDINATES, venueClean)) {
        const coords = GLOBAL_GAZETTEER_COORDINATES[venueClean];
        if (Array.isArray(coords) && typeof coords[0] === "number" && typeof coords[1] === "number") {
          return { latitude: coords[0], longitude: coords[1], source: "venue" };
        }
      }
    }
  }

  if (typeof location.city === "string" && location.city.trim()) {
    const cityNorm = location.city.trim().toLowerCase();
    const cityClean = normalizeGazetteerKey(location.city);
    const rawCountry = typeof location.country === "string" ? location.country.trim() : "";
    const reqCountry = rawCountry ? resolveCanonicalCountryName(rawCountry).toLowerCase() : "";
    const hasCountryConstraint = Boolean(reqCountry && reqCountry !== "unknown" && reqCountry !== "international");

    const isCityCountryCompatible = (cityKey: string): boolean => {
      if (!hasCountryConstraint) return true;
      let expectedCountry = GAZETTEER_CITY_COUNTRIES[cityKey];
      if (!expectedCountry) {
        const metaMatch = Object.values(GLOBAL_GAZETTEER_METADATA).find(
          (m) => normalizeGazetteerKey(m.city) === normalizeGazetteerKey(cityKey)
        );
        expectedCountry = metaMatch?.country || "";
      }
      if (!expectedCountry) return false;
      return resolveCanonicalCountryName(expectedCountry).toLowerCase() === reqCountry;
    };

    if (
      Object.prototype.hasOwnProperty.call(GLOBAL_GAZETTEER_COORDINATES, cityNorm) &&
      isCityCountryCompatible(cityNorm)
    ) {
      const coords = GLOBAL_GAZETTEER_COORDINATES[cityNorm];
      if (Array.isArray(coords) && typeof coords[0] === "number" && typeof coords[1] === "number") {
        return { latitude: coords[0], longitude: coords[1], source: "city" };
      }
    }
    if (
      Object.prototype.hasOwnProperty.call(GLOBAL_GAZETTEER_COORDINATES, cityClean) &&
      isCityCountryCompatible(cityClean)
    ) {
      const coords = GLOBAL_GAZETTEER_COORDINATES[cityClean];
      if (Array.isArray(coords) && typeof coords[0] === "number" && typeof coords[1] === "number") {
        return { latitude: coords[0], longitude: coords[1], source: "city" };
      }
    }
  }

  return null;
}

export function resolveVenueMetadata(venue?: string | null): GazetteerVenueMetadata | null {
  if (!venue || !venue.trim()) return null;
  const norm = venue.trim().toLowerCase();
  const clean = normalizeGazetteerKey(venue);
  if (Object.hasOwn(GLOBAL_GAZETTEER_METADATA, norm)) {
    return GLOBAL_GAZETTEER_METADATA[norm];
  }
  if (Object.hasOwn(GLOBAL_GAZETTEER_METADATA, clean)) {
    return GLOBAL_GAZETTEER_METADATA[clean];
  }
  const baseNorm = norm.replace(/\s*\([^)]*\)/g, "").trim();
  const baseClean = clean.replace(/\s*\([^)]*\)/g, "").trim();
  if (Object.hasOwn(GLOBAL_GAZETTEER_METADATA, baseNorm)) {
    return GLOBAL_GAZETTEER_METADATA[baseNorm];
  }
  if (Object.hasOwn(GLOBAL_GAZETTEER_METADATA, baseClean)) {
    return GLOBAL_GAZETTEER_METADATA[baseClean];
  }
  return null;
}

import {
  getCanonicalCitySlug,
  matchesStreetAddressIdentity,
  sanitizePlaceSlug,
} from "./utils";
export { getCanonicalCitySlug, matchesStreetAddressIdentity, sanitizePlaceSlug };

/**
 * Resolves a canonical venue ID for mobile vessels or standard physical venues.
 */
export function getCanonicalVenueId(meta: {
  canonicalVenue: string;
  city: string;
  country: string;
  isMobileVessel?: boolean;
}): string {
  if (meta.isMobileVessel) {
    const norm = meta.canonicalVenue.toLowerCase();
    if (norm.includes("air force one")) return "ven-usaf-air-force-one";
    if (norm.includes("marine one")) return "ven-usmc-marine-one";
    if (norm.includes("royal train")) return "ven-uk-royal-train";
  }
  const venueSlug = sanitizePlaceSlug(meta.canonicalVenue);
  const citySlug = sanitizePlaceSlug(meta.city);
  const countrySlug = sanitizePlaceSlug(meta.country);
  return `ven-${countrySlug}-${citySlug}-${venueSlug}`;
}

function canonicalizeHierarchyCityName(rawCity?: string | null): string {
  const normalized = normalizeCityName((rawCity || "Unknown").trim());
  const folded = normalizeGazetteerKey(normalized);
  if (folded === "reykjavik") return "Reykjavik";
  if (folded === "keflavik") return "Keflavik";
  if (folded === "lod area") return "Lod";
  if (folded === "wye") return "Queenstown";
  return normalized || "Unknown";
}

function buildHierarchyCityKey(countryName: string, cityName: string): string {
  return `${normalizeGazetteerKey(countryName)}::${normalizeGazetteerKey(canonicalizeHierarchyCityName(cityName))}`;
}

export function isSameHierarchyCity(cityA?: string | null, cityB?: string | null): boolean {
  if (!cityA || !cityB) return false;
  if (isSameCity(cityA, cityB)) return true;
  const canonA = normalizeGazetteerKey(canonicalizeHierarchyCityName(cityA));
  const canonB = normalizeGazetteerKey(canonicalizeHierarchyCityName(cityB));
  return Boolean(canonA && canonB && canonA !== "unknown" && canonA === canonB);
}

/**
 * Returns all recognized country name and ISO-3166 alpha-2 code variants for database filtering.
 */
export function getCountryMatchVariants(countryOrCode?: string | null): string[] {
  const canonical = resolveCanonicalCountryName(countryOrCode);
  if (!canonical || canonical === "Unknown") return [];
  const variants = new Set<string>([canonical]);
  const canonicalLower = canonical.toLowerCase();
  const isoCode = COUNTRY_CODE_MAP[canonical];
  if (isoCode) {
    variants.add(isoCode);
    for (const [aliasName, code] of Object.entries(COUNTRY_CODE_MAP)) {
      if (code === isoCode && aliasName.trim()) {
        variants.add(aliasName.trim());
      }
    }
  }
  for (const [code, mappedName] of Object.entries(CODE_TO_COUNTRY_MAP)) {
    if (mappedName.toLowerCase() === canonicalLower && code.trim()) {
      variants.add(code.trim());
    }
  }
  return Array.from(variants);
}

const KNOWN_CITY_DIACRITIC_VARIANTS: Record<string, string[]> = {
  zurich: ["Zurich", "Zürich"],
  reykjavik: ["Reykjavik", "Reykjavík"],
  keflavik: ["Keflavik", "Keflavík"],
  lod: ["Lod", "Lod Area"],
  queenstown: ["Queenstown", "Wye"],
  geneva: ["Geneva", "Genève"],
  "sao paulo": ["São Paulo", "Sao Paulo"],
};

/**
 * Returns all recognized spelling and alias variants for a canonical city identity.
 */
export function getHierarchyCityVariants(rawCity?: string | null): string[] {
  const trimmed = (rawCity || "").trim();
  if (!trimmed || trimmed.toLowerCase() === "unknown") return [];
  const canonical = canonicalizeHierarchyCityName(trimmed);
  if (!canonical || canonical === "Unknown") return [];
  const variants = new Set<string>([trimmed, canonical]);
  const foldedKey = normalizeGazetteerKey(canonical);
  if (KNOWN_CITY_DIACRITIC_VARIANTS[foldedKey]) {
    for (const v of KNOWN_CITY_DIACRITIC_VARIANTS[foldedKey]) {
      variants.add(v);
    }
  }
  for (const [aliasKey, mappedCity] of Object.entries(CITY_ALIASES)) {
    if (normalizeGazetteerKey(mappedCity) === foldedKey) {
      variants.add(mappedCity);
      variants.add(aliasKey);
    }
  }
  return Array.from(variants);
}

function isVenuePlaceRecord(p: {
  venue?: string | null;
  city?: string | null;
  placeType?: string | null;
  geographicLevel?: string | null;
  sourceTable?: string | null;
}): boolean {
  if (p.sourceTable === "venues") return true;
  const pType = (p.placeType || "").trim().toLowerCase();
  const geoLevel = (p.geographicLevel || "").trim().toLowerCase();
  if (
    pType === "city" ||
    pType === "country" ||
    pType === "municipality" ||
    pType === "locality" ||
    geoLevel === "city" ||
    geoLevel === "country"
  ) {
    return false;
  }
  const v = (p.venue || "").trim();
  if (!v || v.toLowerCase() === "unknown") {
    return false;
  }
  return true;
}

function isExactMultipartCityMatch(combined: string, targetCity: string): boolean {
  const combinedLower = combined.trim().toLowerCase();
  if (!combinedLower) return false;
  const combinedPunctFolded = combinedLower.replace(/[.,]/g, " ").replace(/\s+/g, " ").trim();
  const targetTrimmed = targetCity.trim();
  const targetCanon = canonicalizeHierarchyCityName(targetCity);
  const directCandidates = new Set<string>();
  for (const cand of [targetTrimmed, targetCanon]) {
    const lower = cand.toLowerCase();
    if (lower && lower !== "unknown") {
      directCandidates.add(lower);
      directCandidates.add(lower.replace(/[.,]/g, " ").replace(/\s+/g, " ").trim());
      directCandidates.add(normalizeGazetteerKey(cand));
    }
  }
  if (
    directCandidates.has(combinedLower) ||
    directCandidates.has(combinedPunctFolded) ||
    directCandidates.has(normalizeGazetteerKey(combined))
  ) {
    return true;
  }
  const aliasResolved = CITY_ALIASES[combinedLower] || CITY_ALIASES[combinedPunctFolded];
  if (!aliasResolved) return false;
  const aliasCanon = canonicalizeHierarchyCityName(aliasResolved);
  return (
    directCandidates.has(aliasResolved.toLowerCase()) ||
    directCandidates.has(normalizeGazetteerKey(aliasCanon))
  );
}

function normalizeAddressStreetForCity(
  streetAddress: string,
  cityName: string,
  countryName: string
): string {
  const parts = streetAddress.split(",").map((s) => s.trim()).filter(Boolean);
  if (parts.length === 0) return "";
  const canonicalCountryNorm = resolveCanonicalCountryName(countryName).toLowerCase();
  const canonicalCityNorm = normalizeGazetteerKey(canonicalizeHierarchyCityName(cityName));

  while (parts.length > 1) {
    const last = parts[parts.length - 1];
    const lastLower = last.toLowerCase();
    const lastCountry = resolveCanonicalCountryName(last).toLowerCase();
    if (
      canonicalCountryNorm !== "unknown" &&
      (lastCountry === canonicalCountryNorm || lastLower === countryName.trim().toLowerCase())
    ) {
      parts.pop();
      continue;
    }
    const lastCity = normalizeGazetteerKey(canonicalizeHierarchyCityName(last));
    if (
      canonicalCityNorm !== "unknown" &&
      (lastCity === canonicalCityNorm || isSameHierarchyCity(last, cityName))
    ) {
      parts.pop();
      continue;
    }
    if (
      parts.length > 2 &&
      isExactMultipartCityMatch(`${parts[parts.length - 2]}, ${last}`, cityName)
    ) {
      parts.pop();
      parts.pop();
      continue;
    }
    if (/^(?:[a-z]{1,2}\d[a-z\d]?\s*\d[a-z]{2}|\d{5}(?:-\d{4})?)$/i.test(last)) {
      parts.pop();
      continue;
    }
    break;
  }

  return parts
    .join(", ")
    .replace(/^(.+[a-z.])\s+(?:[a-z]{1,2}\d[a-z\d]?\s*\d[a-z]{2}|\d{5}(?:-\d{4})?)$/i, "$1")
    .trim();
}

function shortAddressHash(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36).slice(0, 6).padStart(6, "0");
}

function buildUniqueAddressSlug(
  citySlug: string,
  streetAddress: string,
  addrKey: string,
  sourceAddressIds: string[],
  usedAddressSlugs: Map<string, string>
): string {
  const fullStreetSlug = sanitizePlaceSlug(streetAddress);
  let candidate =
    fullStreetSlug.length <= 30
      ? `${citySlug}-${fullStreetSlug}`
      : `${citySlug}-${fullStreetSlug.slice(0, 30).replace(/-+$/g, "")}-${shortAddressHash(fullStreetSlug)}`;

  const existingOwner = usedAddressSlugs.get(candidate);
  if (existingOwner && existingOwner !== addrKey) {
    const sortedIds = [...sourceAddressIds].sort();
    const idSuffix = sortedIds.length > 0 ? sanitizePlaceSlug(sortedIds[0]) : shortAddressHash(addrKey);
    candidate = `${candidate}-${idSuffix}`;
    let counter = 2;
    while (usedAddressSlugs.has(candidate) && usedAddressSlugs.get(candidate) !== addrKey) {
      candidate = `${candidate}-${counter++}`;
    }
  }
  usedAddressSlugs.set(candidate, addrKey);
  return candidate;
}

function resolveMatchedPlaceMetadata(p: {
  venue?: string | null;
  city?: string | null;
  country?: string | null;
}): GazetteerVenueMetadata | undefined {
  const venueName = (p.venue || "").trim();
  if (!venueName || venueName.toLowerCase() === "unknown") {
    return undefined;
  }
  const dbCity = String(p.city || "Unknown");
  const dbCountry = String(p.country || "Unknown");

  const checkLocationMatches = (candidateMeta: GazetteerVenueMetadata | null | undefined) => {
    if (!candidateMeta) return false;
    if (candidateMeta.isMobileVessel) {
      return true;
    }
    const cityOk =
      !p.city ||
      p.city === "Unknown" ||
      p.city === "Location not established" ||
      isSameHierarchyCity(dbCity, candidateMeta.city);
    const countryOk =
      !p.country ||
      p.country === "Unknown" ||
      resolveCanonicalCountryName(dbCountry).toLowerCase() ===
      resolveCanonicalCountryName(candidateMeta.country).toLowerCase();
    return cityOk && countryOk;
  };

  const directCandidate = venueName ? resolveVenueMetadata(venueName) : null;
  if (checkLocationMatches(directCandidate)) {
    return directCandidate!;
  }
  if (directCandidate?.canonicalVenue) {
    const canonicalCandidate = resolveVenueMetadata(directCandidate.canonicalVenue);
    if (checkLocationMatches(canonicalCandidate)) {
      return canonicalCandidate!;
    }
  }
  return undefined;
}

/**
 * Retrieves the complete multi-tier geographical hierarchy from Supabase:
 * Country -> City -> Address -> Venue & Venue Areas, with documented event metrics.
 */
export async function getGeographicHierarchyStrict(
  supabaseClient?: unknown,
  options?: {
    fallbackEvents?: Array<Partial<EventRecord>>;
    fallbackGetEvents?: (params: { page: number; limit: number }) => Promise<{
      data: EventRecord[];
      totalPages: number;
      error: string | null;
    }>;
  }
): Promise<GeographicHierarchyTree> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = (supabaseClient !== undefined ? supabaseClient : (await createClient())) as any;

  // 1. Fetch all raw places from DB or fallback
  let rawPlaces: PlaceRecord[] = [];
  if (!supabase) {
    if (process.env.NODE_ENV === "production") {
      return {
        countries: [],
        allCountries: [],
        allCities: [],
        allVenues: [],
        allAddresses: [],
        summary: {
          totalCountries: 0,
          totalCities: 0,
          totalVenues: 0,
          totalAddresses: 0,
          totalEvents: 0,
          isIncomplete: true,
          error: "Database configuration unavailable in production environment",
        },
        error: "Database configuration unavailable in production environment",
      };
    }
    rawPlaces = Object.entries(GLOBAL_GAZETTEER_METADATA)
      .filter(([key]) => !Object.hasOwn(GAZETTEER_ALIASES, key))
      .map(([key, meta]) => {
        const slug = sanitizePlaceSlug(key);
        return {
          id: `plc-${slug}`,
          slug,
          venue: meta.canonicalVenue,
          city: meta.city,
          country: meta.country,
          latitude: meta.isMobileVessel ? null : meta.latitude,
          longitude: meta.isMobileVessel ? null : meta.longitude,
          placeType: meta.venueType,
          streetAddress: meta.isMobileVessel ? null : meta.streetAddress,
          isMobileVessel: meta.isMobileVessel,
          vesselType: meta.vesselType,
          homeBasePlaceId: meta.homeBasePlaceId ?? null,
          venueAreas: meta.venueAreas,
        };
      });
  } else {
    rawPlaces = await getPlacesStrict(supabase);
  }

  // 2. Fetch all events across all pages to compute exact event counts per venue, city, and country
  type SimpleEventRow = {
    id: string;
    slug?: string;
    venueName?: string | null;
    city?: string | null;
    country?: string | null;
    venueId?: string | null;
    placeId?: string | null;
    addressId?: string | null;
    address?: string | null;
    hasExplicitAddress?: boolean;
  };
  const allEvents: SimpleEventRow[] = [];

  const placesMapById = new Map<
    string,
    {
      venue?: string;
      city?: string;
      country?: string;
      isVenue?: boolean;
      streetAddress?: string | null;
      addressId?: string | null;
    }
  >();
  rawPlaces.forEach((p) => {
    const isVenue = isVenuePlaceRecord(p);
    const info = {
      venue: p.venue,
      city: p.city,
      country: p.country,
      isVenue,
      streetAddress: p.streetAddress || null,
      addressId: p.addressId || null,
    };
    placesMapById.set(p.id, info);
    if (p.slug) {
      placesMapById.set(p.slug, info);
    }
  });

  const addressesMapById = new Map<
    string,
    {
      city: string | null;
      country: string | null;
      streetAddress: string | null;
      latitude: number | null;
      longitude: number | null;
    }
  >();
  let primaryScanSucceeded = false;

  if (supabase) {
    try {
      let lastId: string | null = null;
      let scannedRows = 0;
      const batchSize = 1000;
      let hasMore = true;
      let scanFailed = false;

      const pickResolvedGeo = (...candidates: Array<string | null | undefined>): string | null => {
        for (const cand of candidates) {
          const t = typeof cand === "string" ? cand.trim() : "";
          if (
            t &&
            t !== "Unknown" &&
            t !== "Location not established" &&
            t !== "National Jurisdiction"
          ) {
            return t;
          }
        }
        for (const cand of candidates) {
          const t = typeof cand === "string" ? cand.trim() : "";
          if (t) return t;
        }
        return null;
      };

      while (hasMore) {
        let pageQuery = supabase
          .from("events")
          .select("id, slug, place_id, venue_id, address_id, city, country, venue_name, address")
          .eq("publication_status", "published");
        if (typeof pageQuery.neq === "function") {
          pageQuery = pageQuery.neq("verification_status", "retracted");
        }
        pageQuery = pageQuery.order("id", { ascending: true });

        if (lastId !== null && typeof pageQuery.gt === "function") {
          pageQuery = pageQuery.gt("id", lastId);
        }
        if (typeof pageQuery.limit === "function") {
          pageQuery = pageQuery.limit(batchSize);
        } else if (typeof pageQuery.range === "function") {
          pageQuery = pageQuery.range(scannedRows, scannedRows + batchSize - 1);
        }

        const { data: rows, error: eventsError } = await pageQuery;

        if (eventsError) {
          // Do not keep partial results or resolved addresses on error; fail scan to invoke fallback
          allEvents.length = 0;
          addressesMapById.clear();
          scanFailed = true;
          break;
        }

        if (!rows || rows.length === 0) {
          hasMore = false;
        } else {
          // Resolve event-level address_id independently from addresses table whenever an uncached address_id is referenced
          const unmappedAddressIds = Array.from(
            new Set(
              rows
                .filter(
                  (r: { address_id?: string | null }) =>
                    Boolean(r.address_id && !addressesMapById.has(r.address_id))
                )
                .map((r: { address_id?: string | null }) => r.address_id as string)
            )
          );

          if (unmappedAddressIds.length > 0) {
            const chunkSize = 200;
            for (let i = 0; i < unmappedAddressIds.length; i += chunkSize) {
              const chunk = unmappedAddressIds.slice(i, i + chunkSize);
              const { data: addressRows, error: addrError } = await supabase
                .from("addresses")
                .select("id, city, country_code, formatted_english, formatted_local, latitude, longitude")
                .in("id", chunk);
              if (addrError) throw addrError;
              if (addressRows) {
                for (const a of addressRows) {
                  const street = (a.formatted_english || "").trim() || ((a as { formatted_local?: string | null }).formatted_local || "").trim() || null;
                  const aLat = (a as { latitude?: number | null }).latitude;
                  const aLng = (a as { longitude?: number | null }).longitude;
                  const hasCompleteCoords =
                    typeof aLat === "number" &&
                    Number.isFinite(aLat) &&
                    typeof aLng === "number" &&
                    Number.isFinite(aLng);
                  addressesMapById.set(a.id, {
                    city: a.city || null,
                    country: a.country_code ? resolveCanonicalCountryName(a.country_code) : null,
                    streetAddress: street,
                    latitude: hasCompleteCoords ? aLat : null,
                    longitude: hasCompleteCoords ? aLng : null,
                  });
                }
              }
            }
          }

          for (const r of rows) {
            const venueLoc = r.venue_id ? placesMapById.get(r.venue_id) : undefined;
            const placeLoc = r.place_id ? placesMapById.get(r.place_id) : undefined;
            const addrLoc = r.address_id ? addressesMapById.get(r.address_id) : undefined;
            const explicitRowStreet = ((r as { address?: string | null }).address || "").trim() || null;

            let resolvedCity: string | null;
            let resolvedCountry: string | null;
            let resolvedAddressId: string | null;
            let resolvedAddress: string | null;
            let hasExplicitAddress = false;

            if (r.address_id) {
              // Keep explicit event address_id paired exclusively with its own street and geography
              hasExplicitAddress = true;
              resolvedAddressId = r.address_id;
              resolvedAddress = addrLoc?.streetAddress || explicitRowStreet || null;
              resolvedCity = pickResolvedGeo(addrLoc?.city, r.city);
              resolvedCountry = pickResolvedGeo(addrLoc?.country, r.country);
            } else if (explicitRowStreet) {
              hasExplicitAddress = true;
              resolvedAddressId = null;
              resolvedAddress = explicitRowStreet;
              resolvedCity = pickResolvedGeo(r.city, venueLoc?.city, placeLoc?.city);
              resolvedCountry = pickResolvedGeo(r.country, venueLoc?.country, placeLoc?.country);
            } else {
              // Use venue/place address only when the event has no explicit address
              resolvedAddressId =
                venueLoc?.addressId || (placeLoc?.isVenue ? placeLoc.addressId : undefined) || null;
              resolvedAddress =
                venueLoc?.streetAddress || (placeLoc?.isVenue ? placeLoc.streetAddress : undefined) || null;
              resolvedCity = pickResolvedGeo(venueLoc?.city, placeLoc?.city, r.city);
              resolvedCountry = pickResolvedGeo(venueLoc?.country, placeLoc?.country, r.country);
            }

            allEvents.push({
              id: r.id,
              slug: r.slug,
              venueName:
                venueLoc?.venue ||
                (placeLoc?.isVenue ? placeLoc.venue : undefined) ||
                r.venue_name ||
                null,
              city: resolvedCity,
              country: resolvedCountry,
              venueId: r.venue_id,
              placeId: r.place_id,
              addressId: resolvedAddressId,
              address: resolvedAddress,
              hasExplicitAddress,
            });
          }

          // Advance keyset cursor and scanned count by actual rows received (guards against db-max-rows capping)
          const nextLastId = rows[rows.length - 1]?.id ? String(rows[rows.length - 1].id) : null;
          scannedRows += rows.length;
          if (!nextLastId || nextLastId === lastId) {
            hasMore = false;
          } else {
            lastId = nextLastId;
          }
        }
      }
      if (!scanFailed) {
        primaryScanSucceeded = true;
      }
    } catch {
      // Clear any partial rows and resolved addresses if an exception occurred to trigger clean complete fallback
      allEvents.length = 0;
      addressesMapById.clear();
      primaryScanSucceeded = false;
    }
  }

  // Seed address metadata (including own coordinates) for venue-linked addresses fetched in getPlacesStrict
  for (const p of rawPlaces) {
    if (!p.addressId || addressesMapById.has(p.addressId)) continue;
    const hasAddrCoords =
      typeof p.addressLatitude === "number" &&
      Number.isFinite(p.addressLatitude) &&
      typeof p.addressLongitude === "number" &&
      Number.isFinite(p.addressLongitude);
    if (hasAddrCoords || p.streetAddress) {
      addressesMapById.set(p.addressId, {
        city: p.city || null,
        country: p.country || null,
        streetAddress: p.streetAddress || null,
        latitude: hasAddrCoords ? p.addressLatitude! : null,
        longitude: hasAddrCoords ? p.addressLongitude! : null,
      });
    }
  }
  if (supabase) {
    const missingPlaceAddrIds = Array.from(
      new Set(
        rawPlaces
          .filter((p) => Boolean(p.addressId && !addressesMapById.has(p.addressId)))
          .map((p) => p.addressId as string)
      )
    );
    if (missingPlaceAddrIds.length > 0) {
      try {
        for (let i = 0; i < missingPlaceAddrIds.length; i += 200) {
          const chunk = missingPlaceAddrIds.slice(i, i + 200);
          const { data: addrRows, error: addrErr } = await supabase
            .from("addresses")
            .select("id, city, country_code, formatted_english, formatted_local, latitude, longitude")
            .in("id", chunk);
          if (!addrErr && addrRows) {
            for (const a of addrRows) {
              const street =
                (a.formatted_english || "").trim() ||
                ((a as { formatted_local?: string | null }).formatted_local || "").trim() ||
                null;
              const aLat = (a as { latitude?: number | null }).latitude;
              const aLng = (a as { longitude?: number | null }).longitude;
              const hasCompleteCoords =
                typeof aLat === "number" &&
                Number.isFinite(aLat) &&
                typeof aLng === "number" &&
                Number.isFinite(aLng);
              addressesMapById.set(a.id, {
                city: a.city || null,
                country: a.country_code ? resolveCanonicalCountryName(a.country_code) : null,
                streetAddress: street,
                latitude: hasCompleteCoords ? aLat : null,
                longitude: hasCompleteCoords ? aLng : null,
              });
            }
          }
        }
      } catch {
        // Non-fatal: continue with already-resolved address metadata
      }
    }
  }

  // Fallback to getEvents only when no primary client exists or the primary scan failed
  let fallbackError: string | null = null;
  let fallbackIncomplete = false;
  if (!primaryScanSucceeded) {
    if (options?.fallbackEvents && options.fallbackEvents.length > 0) {
      for (const e of options.fallbackEvents) {
        allEvents.push({
          id: e.id || "evt-fallback",
          slug: e.slug || e.id || "evt-fallback",
          venueName: e.venueName || null,
          city: e.city || null,
          country: e.country || null,
          venueId: (e as { venueId?: string }).venueId,
          placeId: (e as { placeId?: string }).placeId,
          addressId: (e as { addressId?: string }).addressId || null,
          address: e.address || null,
          hasExplicitAddress: Boolean((e as { addressId?: string }).addressId || e.address),
        });
      }
    } else {
      const MAX_FALLBACK_PAGES = 100;
      const fetchPage =
        options?.fallbackGetEvents ?? ((p: { page: number; limit: number }) => getEvents(p, supabase));
      let currentPage = 1;
      let totalPages = 1;
      do {
        const pageRes = await fetchPage({ page: currentPage, limit: 100 });
        if (pageRes.error) {
          fallbackError = pageRes.error;
          fallbackIncomplete = true;
          break;
        }
        if (pageRes.data && pageRes.data.length > 0) {
          for (const e of pageRes.data) {
            allEvents.push({
              id: e.id,
              slug: e.slug,
              venueName: e.venueName,
              city: e.city,
              country: e.country,
              venueId: (e as { venueId?: string }).venueId,
              placeId: (e as { placeId?: string }).placeId,
              addressId: (e as { addressId?: string }).addressId || null,
              address: e.address || null,
              hasExplicitAddress: Boolean((e as { addressId?: string }).addressId || e.address),
            });
          }
        }
        totalPages = pageRes.totalPages || 1;
        currentPage++;
      } while (currentPage <= totalPages && currentPage <= MAX_FALLBACK_PAGES);

      if (!fallbackError && currentPage <= totalPages) {
        fallbackIncomplete = true;
        fallbackError = `Incomplete event scan: reached ${MAX_FALLBACK_PAGES}-page fallback limit with ${totalPages} total pages available`;
      }
    }
  }

  const venueEventIdsMap = new Map<string, Set<string>>();
  const venueDedupEventIdsMap = new Map<string, Set<string>>();
  const addressOnlyEventIdsMap = new Map<string, Set<string>>();
  const addressIdsByKey = new Map<string, Set<string>>();
  const addressIdsByScopedStreet = new Map<string, Set<string>>();
  const preferredStreetByAddrKey = new Map<string, string>();
  const resolvedAddressesByKey = new Map<
    string,
    {
      streetAddress: string;
      cityName: string;
      countryName: string;
      cityKey: string;
      latitude: number | null;
      longitude: number | null;
    }
  >();
  const eventCountsByCity = new Map<string, number>();
  const eventCountsByCountry = new Map<string, number>();
  const eventIdsByCity = new Map<string, Set<string>>();
  const eventIdsByCountry = new Map<string, Set<string>>();

  const registerAddressIdentity = (
    cityKey: string,
    street: string,
    cityName: string,
    countryName: string,
    addressId?: string | null
  ) => {
    const trimmedStreet = street.trim();
    if (!trimmedStreet) return;
    const conciseStreet =
      normalizeAddressStreetForCity(trimmedStreet, cityName, countryName) || trimmedStreet;
    const scopedStreet = `${cityKey}::${normalizeGazetteerKey(conciseStreet)}`;
    if (addressId) {
      if (!addressIdsByScopedStreet.has(scopedStreet)) {
        addressIdsByScopedStreet.set(scopedStreet, new Set());
      }
      addressIdsByScopedStreet.get(scopedStreet)!.add(addressId);
      const idKey = `id::${addressId}`;
      const existingPref = preferredStreetByAddrKey.get(idKey);
      if (!existingPref || conciseStreet.length < existingPref.length) {
        preferredStreetByAddrKey.set(idKey, conciseStreet);
      }
    }
  };

  const resolveAddressGroupKey = (
    cityKey: string,
    street: string,
    cityName: string,
    countryName: string,
    addressId?: string | null
  ): { addrKey: string; displayStreet: string } => {
    const conciseStreet =
      normalizeAddressStreetForCity(street, cityName, countryName) || street.trim();
    const scopedStreet = `${cityKey}::${normalizeGazetteerKey(conciseStreet)}`;
    let addrKey: string;
    if (addressId) {
      addrKey = `id::${addressId}`;
    } else {
      const matchingIds = addressIdsByScopedStreet.get(scopedStreet);
      if (matchingIds && matchingIds.size === 1) {
        const onlyId = Array.from(matchingIds)[0];
        addrKey = `id::${onlyId}`;
      } else {
        addrKey = `street::${scopedStreet}`;
      }
    }
    const existingPref = preferredStreetByAddrKey.get(addrKey);
    if (!existingPref || conciseStreet.length < existingPref.length) {
      preferredStreetByAddrKey.set(addrKey, conciseStreet);
    }
    return {
      addrKey,
      displayStreet: preferredStreetByAddrKey.get(addrKey) || conciseStreet,
    };
  };

  // Pre-index all known addressId -> scoped street associations across addresses, rawPlaces, and events
  addressesMapById.forEach((addrRec, addrId) => {
    const street = (addrRec.streetAddress || "").trim();
    if (!street) return;
    const countryName = resolveCanonicalCountryName(addrRec.country);
    const cityName = canonicalizeHierarchyCityName(addrRec.city);
    const cityKey = buildHierarchyCityKey(countryName, cityName);
    registerAddressIdentity(cityKey, street, cityName, countryName, addrId);
  });

  rawPlaces.forEach((p) => {
    if (!p.addressId) return;
    const isVenueRow = isVenuePlaceRecord(p);
    const meta = isVenueRow ? resolveMatchedPlaceMetadata(p) : undefined;
    if (meta?.isMobileVessel) return;
    const recordedStreet = (addressesMapById.get(p.addressId)?.streetAddress || p.streetAddress || "").trim();
    const street = recordedStreet || (meta?.streetAddress || "").trim();
    if (!street) return;
    const resolvedRawCountry = p.country && p.country !== "Unknown" ? p.country : meta?.country || p.country;
    const countryName = resolveCanonicalCountryName(resolvedRawCountry);
    const rawCity = (p.city && p.city !== "Unknown" && p.city !== "Location not established" ? p.city : meta?.city || p.city || "Unknown").trim();
    const cityName = canonicalizeHierarchyCityName(rawCity);
    const cityKey = buildHierarchyCityKey(countryName, cityName);
    registerAddressIdentity(cityKey, street, cityName, countryName, p.addressId);
  });

  allEvents.forEach((e) => {
    if (!e.addressId) return;
    const rawVenue = (e.venueName || "").trim();
    const meta = rawVenue
      ? resolveMatchedPlaceMetadata({ venue: rawVenue, city: e.city, country: e.country })
      : undefined;
    if (meta?.isMobileVessel) return;
    const street = (e.address || "").trim();
    if (!street) return;
    const countryName = resolveCanonicalCountryName(e.country);
    const cityName = canonicalizeHierarchyCityName((e.city || "Unknown").trim());
    const cityKey = buildHierarchyCityKey(countryName, cityName);
    registerAddressIdentity(cityKey, street, cityName, countryName, e.addressId);
  });

  addressesMapById.forEach((addrRec, addrId) => {
    const street = (addrRec.streetAddress || "").trim();
    if (!street) return;
    const countryName = resolveCanonicalCountryName(addrRec.country);
    const cityName = canonicalizeHierarchyCityName(addrRec.city);
    const cityKey = buildHierarchyCityKey(countryName, cityName);
    const { addrKey, displayStreet } = resolveAddressGroupKey(cityKey, street, cityName, countryName, addrId);
    if (!addressIdsByKey.has(addrKey)) addressIdsByKey.set(addrKey, new Set());
    addressIdsByKey.get(addrKey)!.add(addrId);
    if (!resolvedAddressesByKey.has(addrKey)) {
      resolvedAddressesByKey.set(addrKey, {
        streetAddress: displayStreet,
        cityName,
        countryName,
        cityKey,
        latitude: addrRec.latitude,
        longitude: addrRec.longitude,
      });
    } else {
      const existingResolved = resolvedAddressesByKey.get(addrKey)!;
      existingResolved.streetAddress = displayStreet;
      if (
        (existingResolved.latitude == null || existingResolved.longitude == null) &&
        addrRec.latitude != null &&
        addrRec.longitude != null
      ) {
        existingResolved.latitude = addrRec.latitude;
        existingResolved.longitude = addrRec.longitude;
      }
    }
  });

  const eventByIdMap = new Map<string, SimpleEventRow>();
  allEvents.forEach((e) => {
    const rawVenue = (e.venueName || "").trim();
    const venueNorm = rawVenue.toLowerCase();
    const meta = rawVenue
      ? resolveMatchedPlaceMetadata({ venue: rawVenue, city: e.city, country: e.country })
      : undefined;
    const canonicalVenueName = (meta?.canonicalVenue || rawVenue).trim();
    const canonicalVenueNorm = canonicalVenueName.toLowerCase();
    const eventId = e.id || e.slug || "";
    if (eventId) {
      eventByIdMap.set(eventId, e);
    }

    const eventCountryName = resolveCanonicalCountryName(e.country);
    const rawEventCity = (e.city || "Unknown").trim();
    const eventCityName = canonicalizeHierarchyCityName(rawEventCity);
    const cityKey = buildHierarchyCityKey(eventCountryName, eventCityName);

    const vId = rawVenue ? `plc-${(e.city || "unknown").toLowerCase().replace(/\s+/g, "-")}-${rawVenue.toLowerCase().replace(/[^\w]/g, "-").slice(0, 20)}` : "";
    if (vId && eventId) {
      if (!venueEventIdsMap.has(vId)) venueEventIdsMap.set(vId, new Set());
      venueEventIdsMap.get(vId)!.add(eventId);
    }
    const eventVenueId = (e as { venueId?: string }).venueId;
    if (eventVenueId && eventId) {
      if (!venueEventIdsMap.has(eventVenueId)) venueEventIdsMap.set(eventVenueId, new Set());
      venueEventIdsMap.get(eventVenueId)!.add(eventId);
    }
    const eventPlaceId = (e as { placeId?: string }).placeId;
    if (eventPlaceId && eventId) {
      const placeMeta = placesMapById.get(eventPlaceId);
      // Item 17: Count events under a place reference only when that reference identifies a venue
      if (placeMeta?.isVenue) {
        if (!venueEventIdsMap.has(eventPlaceId)) venueEventIdsMap.set(eventPlaceId, new Set());
        venueEventIdsMap.get(eventPlaceId)!.add(eventId);
      }
    }
    const eventAddress = ((e as { address?: string }).address || "").trim();
    if (eventAddress && !meta?.isMobileVessel) {
      const { addrKey: directAddrKey, displayStreet } = resolveAddressGroupKey(
        cityKey,
        eventAddress,
        eventCityName,
        eventCountryName,
        e.addressId
      );
      if (e.addressId) {
        if (!addressIdsByKey.has(directAddrKey)) addressIdsByKey.set(directAddrKey, new Set());
        addressIdsByKey.get(directAddrKey)!.add(e.addressId);
      }
      if (eventId) {
        if (!addressOnlyEventIdsMap.has(directAddrKey)) addressOnlyEventIdsMap.set(directAddrKey, new Set());
        addressOnlyEventIdsMap.get(directAddrKey)!.add(eventId);
      }
      if (!resolvedAddressesByKey.has(directAddrKey)) {
        resolvedAddressesByKey.set(directAddrKey, {
          streetAddress: displayStreet,
          cityName: eventCityName,
          countryName: eventCountryName,
          cityKey,
          latitude: null,
          longitude: null,
        });
      } else {
        resolvedAddressesByKey.get(directAddrKey)!.streetAddress = displayStreet;
      }
    }
    const normEventAddress = eventAddress ? sanitizePlaceSlug(eventAddress) : "";
    if (normEventAddress && canonicalVenueNorm && eventId) {
      const addressKey = `${cityKey}::${canonicalVenueNorm}::${normEventAddress}`;
      if (!venueEventIdsMap.has(addressKey)) venueEventIdsMap.set(addressKey, new Set());
      venueEventIdsMap.get(addressKey)!.add(eventId);
    }
    const scopedCanonicalKey = `${cityKey}::${canonicalVenueNorm}`;
    if (canonicalVenueNorm && eventId) {
      if (!venueEventIdsMap.has(scopedCanonicalKey)) venueEventIdsMap.set(scopedCanonicalKey, new Set());
      venueEventIdsMap.get(scopedCanonicalKey)!.add(eventId);
    }
    const scopedVenueKey = `${cityKey}::${venueNorm}`;
    if (venueNorm && venueNorm !== canonicalVenueNorm && eventId) {
      if (!venueEventIdsMap.has(scopedVenueKey)) venueEventIdsMap.set(scopedVenueKey, new Set());
      venueEventIdsMap.get(scopedVenueKey)!.add(eventId);
    }
    if (meta?.isMobileVessel && canonicalVenueNorm && eventId) {
      const mobileKey = `mobile::${canonicalVenueNorm}`;
      if (!venueEventIdsMap.has(mobileKey)) venueEventIdsMap.set(mobileKey, new Set());
      venueEventIdsMap.get(mobileKey)!.add(eventId);
    }
    if (eventCityName) {
      eventCountsByCity.set(cityKey, (eventCountsByCity.get(cityKey) || 0) + 1);
      if (eventId) {
        if (!eventIdsByCity.has(cityKey)) eventIdsByCity.set(cityKey, new Set());
        eventIdsByCity.get(cityKey)!.add(eventId);
      }
    }
    const cntryNorm = eventCountryName.trim().toLowerCase();
    if (cntryNorm) {
      eventCountsByCountry.set(cntryNorm, (eventCountsByCountry.get(cntryNorm) || 0) + 1);
      if (eventId) {
        if (!eventIdsByCountry.has(cntryNorm)) eventIdsByCountry.set(cntryNorm, new Set());
        eventIdsByCountry.get(cntryNorm)!.add(eventId);
      }
    }
  });

  // 3. Build structured maps for Countries, Cities, Venues, and Addresses
  const countriesMap = new Map<string, CountryNode>();
  const citiesMap = new Map<string, CityNode>();
  const venuesMap = new Map<string, VenueNode>();
  const addressesMap = new Map<string, AddressNode>();
  const addressEventIdsMap = new Map<string, Set<string>>();
  const addressHasOwnCoords = new Set<string>();
  const venueClassificationExplicitMap = new Map<string, boolean>();
  const usedAddressSlugs = new Map<string, string>();

  const cityVenuesMap = new Map<string, VenueNode[]>();
  const cityAddressesMap = new Map<string, AddressNode[]>();
  const countryCitiesMap = new Map<string, CityNode[]>();

  // Pre-calculate physical venue keys per city-venue name using the exact same classification
  // reconciliation rules as the main VenueNode merge loop (inferred rows coalesce with explicit
  // stationary rows, or with a sole explicit mobile vessel alias; conflicting explicit flags stay separate).
  const explicitMobileBaseKeys = new Set<string>();
  const explicitStationaryBaseKeys = new Set<string>();
  const computeVenueBaseKey = (p: PlaceRecord) => {
    const venueName = (p.venue || "").trim();
    const meta = resolveMatchedPlaceMetadata(p);
    const resolvedRawCountry = p.country && p.country !== "Unknown" ? p.country : meta?.country || p.country;
    const countryName = resolveCanonicalCountryName(resolvedRawCountry);
    const rawCity = (p.city && p.city !== "Unknown" && p.city !== "Location not established" ? p.city : meta?.city || p.city || "Unknown").trim();
    const cityName = canonicalizeHierarchyCityName(rawCity);
    const cityKey = buildHierarchyCityKey(countryName, cityName);
    const cNorm = (meta?.canonicalVenue || venueName).trim().toLowerCase();
    const isMobile = typeof p.isMobileVessel === "boolean" ? p.isMobileVessel : Boolean(meta?.isMobileVessel);
    const isExplicit = typeof p.isMobileVessel === "boolean" || Boolean(meta);
    const recordedStreet = (
      p.addressId
        ? addressesMapById.get(p.addressId)?.streetAddress || p.streetAddress
        : p.streetAddress
    ) || "";
    const street = isMobile ? "" : sanitizePlaceSlug(recordedStreet.trim() || meta?.streetAddress || "");
    const nameKey = `${cityKey}::${cNorm}`;
    const baseDedupKey = (meta?.canonicalVenue || !street) ? nameKey : `${nameKey}::${street}`;
    return { nameKey, baseDedupKey, isMobile, isExplicit };
  };
  const resolvePhysicalVenueDedupKey = (
    baseDedupKey: string,
    isMobile: boolean,
    isExplicit: boolean
  ): string => {
    if (isExplicit) {
      return `${baseDedupKey}::${isMobile ? "mobile" : "stationary"}`;
    }
    if (explicitMobileBaseKeys.has(baseDedupKey) && !explicitStationaryBaseKeys.has(baseDedupKey)) {
      return `${baseDedupKey}::mobile`;
    }
    return `${baseDedupKey}::stationary`;
  };
  rawPlaces.forEach((p) => {
    if (!isVenuePlaceRecord(p)) return;
    const { baseDedupKey, isMobile, isExplicit } = computeVenueBaseKey(p);
    if (!isExplicit) return;
    if (isMobile) explicitMobileBaseKeys.add(baseDedupKey);
    else explicitStationaryBaseKeys.add(baseDedupKey);
  });

  const venuePhysicalKeysByName = new Map<string, Set<string>>();
  rawPlaces.forEach((p) => {
    if (!isVenuePlaceRecord(p)) return;
    const { nameKey, baseDedupKey, isMobile, isExplicit } = computeVenueBaseKey(p);
    const dedupKey = resolvePhysicalVenueDedupKey(baseDedupKey, isMobile, isExplicit);
    if (!venuePhysicalKeysByName.has(nameKey)) venuePhysicalKeysByName.set(nameKey, new Set());
    venuePhysicalKeysByName.get(nameKey)!.add(dedupKey);
  });

  rawPlaces.forEach((p) => {
    const isVenueRow = isVenuePlaceRecord(p);
    const pTypeNorm = (p.placeType || "").trim().toLowerCase();
    const isCountryRow = pTypeNorm === "country" || (p.geographicLevel || "").trim().toLowerCase() === "country";
    const venueName = (p.venue || "").trim();
    const venueNorm = venueName.toLowerCase();
    const meta = isVenueRow ? resolveMatchedPlaceMetadata(p) : undefined;

    const canonicalVenueName = (meta?.canonicalVenue || venueName).trim();
    const canonicalVenueNorm = canonicalVenueName.toLowerCase();

    const resolvedRawCountry = p.country && p.country !== "Unknown" ? p.country : meta?.country || p.country;
    const countryName = resolveCanonicalCountryName(resolvedRawCountry);
    const countryCode =
      COUNTRY_CODE_MAP[countryName] ||
      meta?.countryCode ||
      (p.country && p.country.trim().length === 2 ? p.country.trim().toUpperCase() : "UN");
    const countrySlug = sanitizePlaceSlug(countryName);

    const rawCity = (p.city && p.city !== "Unknown" && p.city !== "Location not established" ? p.city : meta?.city || p.city || "Unknown").trim();
    const cityName = canonicalizeHierarchyCityName(rawCity);
    const cityCityKey = buildHierarchyCityKey(countryName, cityName);
    const citySlug = citiesMap.get(cityCityKey)?.slug || getCanonicalCitySlug(countryName, cityName);

    const isMobileVessel =
      typeof p.isMobileVessel === "boolean" ? p.isMobileVessel : Boolean(meta?.isMobileVessel);
    const resolvedVesselType = p.vesselType ?? meta?.vesselType;
    const resolvedHomeBasePlaceId =
      p.homeBasePlaceId !== undefined ? p.homeBasePlaceId : (meta?.homeBasePlaceId ?? null);
    const recordedStreet = (
      p.addressId
        ? addressesMapById.get(p.addressId)?.streetAddress || p.streetAddress
        : p.streetAddress
    ) || "";
    const streetAddress = isMobileVessel ? null : ((recordedStreet.trim() || meta?.streetAddress || "").trim() || null);
    const venueType = meta?.venueType || p.placeType || "venue";
    const venueAreas = meta?.venueAreas || p.venueAreas || [];

    // Aggregate distinct event IDs for this venue (only when record represents an actual venue)
    const currentVenueEventIds = new Set<string>();
    const normStreet = streetAddress ? sanitizePlaceSlug(streetAddress) : "";
    if (isVenueRow) {
      if (p.id && venueEventIdsMap.has(p.id)) {
        venueEventIdsMap.get(p.id)!.forEach((id) => currentVenueEventIds.add(id));
      }
      if (p.slug && venueEventIdsMap.has(p.slug)) {
        venueEventIdsMap.get(p.slug)!.forEach((id) => currentVenueEventIds.add(id));
      }
      const scopedCanonicalKey = `${cityCityKey}::${canonicalVenueNorm}`;
      const addressVenueKey = normStreet ? `${cityCityKey}::${canonicalVenueNorm}::${normStreet}` : "";
      if (addressVenueKey && venueEventIdsMap.has(addressVenueKey)) {
        venueEventIdsMap.get(addressVenueKey)!.forEach((id) => currentVenueEventIds.add(id));
      }
      // Only fall back to name-based aggregation when the name uniquely identifies one physical venue
      const physicalVenueCount = venuePhysicalKeysByName.get(scopedCanonicalKey)?.size ?? 1;
      if (physicalVenueCount <= 1) {
        if (venueEventIdsMap.has(scopedCanonicalKey)) {
          venueEventIdsMap.get(scopedCanonicalKey)!.forEach((id) => currentVenueEventIds.add(id));
        }
        const scopedVenueKey = `${cityCityKey}::${venueNorm}`;
        if (venueNorm && venueEventIdsMap.has(scopedVenueKey)) {
          venueEventIdsMap.get(scopedVenueKey)!.forEach((id) => currentVenueEventIds.add(id));
        }
      }
      if (isMobileVessel && canonicalVenueNorm) {
        const mobileKey = `mobile::${canonicalVenueNorm}`;
        if (venueEventIdsMap.has(mobileKey)) {
          venueEventIdsMap.get(mobileKey)!.forEach((id) => currentVenueEventIds.add(id));
        }
      }
    }

    // Country Node
    if (!countriesMap.has(countrySlug)) {
      const cntryEventIds = Array.from(eventIdsByCountry.get(countryName.toLowerCase()) || []);
      countriesMap.set(countrySlug, {
        id: `cntry-${countrySlug}`,
        slug: countrySlug,
        name: countryName,
        code: countryCode,
        cityCount: 0,
        venueCount: 0,
        addressCount: 0,
        eventIds: cntryEventIds,
        eventCount: eventCountsByCountry.get(countryName.toLowerCase()) || 0,
      });
    }

    if (isCountryRow && !isVenueRow) {
      return;
    }

    // City Node (retained for city rollups even when skipping venue creation for city records)
    if ((cityName !== "Unknown" || isVenueRow) && !citiesMap.has(cityCityKey)) {
      const cityNode: CityNode = {
        id: `city-${citySlug}`,
        slug: citySlug,
        name: cityName,
        country: countryName,
        countryCode,
        latitude: p.latitude ?? meta?.latitude ?? null,
        longitude: p.longitude ?? meta?.longitude ?? null,
        venueCount: 0,
        addressCount: 0,
        eventIds: Array.from(eventIdsByCity.get(cityCityKey) || []),
        eventCount: eventCountsByCity.get(cityCityKey) || 0,
      };
      citiesMap.set(cityCityKey, cityNode);

      const cList = countryCitiesMap.get(countrySlug) || [];
      cList.push(cityNode);
      countryCitiesMap.set(countrySlug, cList);
    }

    // Venue Node (created only for actual venues, never for city or country records)
    if (isVenueRow) {
      const baseVenueDedupKey = (meta?.canonicalVenue || !normStreet)
        ? `${cityCityKey}::${canonicalVenueNorm}`
        : `${cityCityKey}::${canonicalVenueNorm}::${normStreet}`;
      const currentIsExplicitClassification = typeof p.isMobileVessel === "boolean" || Boolean(meta);
      const venueDedupKey = resolvePhysicalVenueDedupKey(
        baseVenueDedupKey,
        isMobileVessel,
        currentIsExplicitClassification
      );
      const resolvedVenueSlug = sanitizePlaceSlug(p.slug || canonicalVenueName);
      if (!venuesMap.has(venueDedupKey)) {
        const dedupSet = new Set(currentVenueEventIds);
        venueDedupEventIdsMap.set(venueDedupKey, dedupSet);
        venueClassificationExplicitMap.set(venueDedupKey, currentIsExplicitClassification);

        const initialSlugs = Array.from(
          new Set([p.slug, resolvedVenueSlug].filter((s): s is string => Boolean(s)))
        );
        const venueNode: VenueNode = {
          id: p.id,
          slug: resolvedVenueSlug,
          citySlug,
          name: canonicalVenueName,
          venueType,
          city: cityName,
          country: countryName,
          countryCode,
          streetAddress,
          isMobileVessel,
          vesselType: resolvedVesselType,
          homeBasePlaceId: resolvedHomeBasePlaceId ?? undefined,
          latitude: isMobileVessel ? (p.latitude ?? null) : (p.latitude ?? meta?.latitude ?? null),
          longitude: isMobileVessel ? (p.longitude ?? null) : (p.longitude ?? meta?.longitude ?? null),
          venueAreas,
          eventCount: dedupSet.size,
          eventIds: Array.from(dedupSet),
          mergedPlaceIds: p.id ? [p.id] : [],
          mergedVenueIds: p.sourceTable === "venues" && p.id ? [p.id] : [],
          mergedPlaceSlugs: initialSlugs,
        };
        venuesMap.set(venueDedupKey, venueNode);

        const vList = cityVenuesMap.get(cityCityKey) || [];
        vList.push(venueNode);
        cityVenuesMap.set(cityCityKey, vList);
      } else {
        const existingVenue = venuesMap.get(venueDedupKey)!;
        const dedupSet = venueDedupEventIdsMap.get(venueDedupKey) || new Set<string>();
        currentVenueEventIds.forEach((id) => dedupSet.add(id));
        venueDedupEventIdsMap.set(venueDedupKey, dedupSet);
        existingVenue.eventCount = dedupSet.size;
        existingVenue.eventIds = Array.from(dedupSet);

        if (p.id) {
          if (!existingVenue.mergedPlaceIds) existingVenue.mergedPlaceIds = [];
          if (!existingVenue.mergedPlaceIds.includes(p.id)) {
            existingVenue.mergedPlaceIds.push(p.id);
          }
          if (p.sourceTable === "venues") {
            if (!existingVenue.mergedVenueIds) existingVenue.mergedVenueIds = [];
            if (!existingVenue.mergedVenueIds.includes(p.id)) {
              existingVenue.mergedVenueIds.push(p.id);
            }
          }
        }
        for (const candidateSlug of [p.slug, resolvedVenueSlug]) {
          if (candidateSlug) {
            if (!existingVenue.mergedPlaceSlugs) existingVenue.mergedPlaceSlugs = [];
            if (!existingVenue.mergedPlaceSlugs.includes(candidateSlug)) {
              existingVenue.mergedPlaceSlugs.push(candidateSlug);
            }
          }
        }

        if (!existingVenue.streetAddress && streetAddress && !existingVenue.isMobileVessel) {
          existingVenue.streetAddress = streetAddress;
        }
        if ((existingVenue.latitude == null || existingVenue.longitude == null) && p.latitude != null && p.longitude != null) {
          existingVenue.latitude = p.latitude;
          existingVenue.longitude = p.longitude;
        }
        const existingIsExplicit = Boolean(venueClassificationExplicitMap.get(venueDedupKey));
        if (!existingIsExplicit && currentIsExplicitClassification) {
          // Let authoritative venues row supply classification over an inferred false on a legacy places alias
          existingVenue.isMobileVessel = isMobileVessel;
          venueClassificationExplicitMap.set(venueDedupKey, true);
          if (isMobileVessel) {
            existingVenue.streetAddress = null;
          }
        } else if (existingVenue.isMobileVessel === undefined && typeof p.isMobileVessel === "boolean") {
          existingVenue.isMobileVessel = p.isMobileVessel;
          venueClassificationExplicitMap.set(venueDedupKey, true);
        }
        if (!existingVenue.vesselType && resolvedVesselType) {
          existingVenue.vesselType = resolvedVesselType;
        }
        if (!existingVenue.homeBasePlaceId && resolvedHomeBasePlaceId) {
          existingVenue.homeBasePlaceId = resolvedHomeBasePlaceId;
        }
        if ((!existingVenue.venueAreas || existingVenue.venueAreas.length === 0) && venueAreas.length > 0) {
          existingVenue.venueAreas = venueAreas;
        }
        if (!existingVenue.citySlug) {
          existingVenue.citySlug = citySlug;
        }
      }
    }

    // Address Node (if physical street address exists and not mobile vessel)
    if (streetAddress && !isMobileVessel) {
      const { addrKey, displayStreet } = resolveAddressGroupKey(
        cityCityKey,
        streetAddress,
        cityName,
        countryName,
        p.addressId
      );

      if (p.addressId) {
        if (!addressIdsByKey.has(addrKey)) addressIdsByKey.set(addrKey, new Set());
        addressIdsByKey.get(addrKey)!.add(p.addressId);
      }

      const sourceAddressIds = Array.from(addressIdsByKey.get(addrKey) || []);
      const addrSlug =
        addressesMap.get(addrKey)?.slug ||
        buildUniqueAddressSlug(citySlug, displayStreet, addrKey, sourceAddressIds, usedAddressSlugs);

      if (!addressEventIdsMap.has(addrKey)) {
        addressEventIdsMap.set(addrKey, new Set());
      }
      const addrEventSet = addressEventIdsMap.get(addrKey)!;
      currentVenueEventIds.forEach((id) => {
        const evtRow = eventByIdMap.get(id);
        if (!evtRow?.hasExplicitAddress) {
          addrEventSet.add(id);
        } else if (evtRow.addressId) {
          if (sourceAddressIds.includes(evtRow.addressId)) {
            addrEventSet.add(id);
          }
        } else if (
          evtRow.address &&
          matchesStreetAddressIdentity(evtRow.address, displayStreet, [cityName, countryName])
        ) {
          addrEventSet.add(id);
        }
      });
      const directAddrEvents = addressOnlyEventIdsMap.get(addrKey);
      if (directAddrEvents) {
        directAddrEvents.forEach((id) => addrEventSet.add(id));
      }

      const addrRecord = p.addressId ? addressesMapById.get(p.addressId) : undefined;
      const addrHasOwnCoords =
        addrRecord != null &&
        typeof addrRecord.latitude === "number" &&
        Number.isFinite(addrRecord.latitude) &&
        typeof addrRecord.longitude === "number" &&
        Number.isFinite(addrRecord.longitude);

      if (!addressesMap.has(addrKey)) {
        const addressNode: AddressNode = {
          id: `addr-${addrSlug}`,
          slug: addrSlug,
          citySlug,
          formattedAddress: displayStreet,
          district: meta?.district || null,
          city: cityName,
          country: countryName,
          countryCode,
          latitude: addrHasOwnCoords ? addrRecord!.latitude : (p.latitude ?? meta?.latitude ?? null),
          longitude: addrHasOwnCoords ? addrRecord!.longitude : (p.longitude ?? meta?.longitude ?? null),
          venuesLocatedHere: isVenueRow && canonicalVenueName ? [canonicalVenueName] : [],
          ...(sourceAddressIds.length > 0 ? { addressIds: sourceAddressIds } : {}),
          eventIds: Array.from(addrEventSet),
          eventCount: addrEventSet.size,
        };
        if (addrHasOwnCoords) {
          addressHasOwnCoords.add(addrKey);
        }
        addressesMap.set(addrKey, addressNode);

        const aList = cityAddressesMap.get(cityCityKey) || [];
        aList.push(addressNode);
        cityAddressesMap.set(cityCityKey, aList);
      } else {
        const existing = addressesMap.get(addrKey)!;
        if (addrHasOwnCoords && !addressHasOwnCoords.has(addrKey)) {
          existing.latitude = addrRecord!.latitude;
          existing.longitude = addrRecord!.longitude;
          addressHasOwnCoords.add(addrKey);
        }
        if (displayStreet && displayStreet.length < existing.formattedAddress.length) {
          existing.formattedAddress = displayStreet;
        }
        if (isVenueRow && canonicalVenueName && !existing.venuesLocatedHere.includes(canonicalVenueName)) {
          existing.venuesLocatedHere.push(canonicalVenueName);
        }
        if (sourceAddressIds.length > 0) {
          existing.addressIds = sourceAddressIds;
        }
        existing.eventIds = Array.from(addrEventSet);
        existing.eventCount = addrEventSet.size;
      }
    }
  });

  // Build Tier 4 address nodes from resolved address records even when no venue is documented at that street address
  resolvedAddressesByKey.forEach(({ streetAddress, cityName, countryName, cityKey, latitude, longitude }, addrKey) => {
    const displayStreet = preferredStreetByAddrKey.get(addrKey) || streetAddress;
    const countryCode =
      COUNTRY_CODE_MAP[countryName] ||
      (countryName.trim().length === 2 ? countryName.trim().toUpperCase() : "UN");
    const countrySlug = sanitizePlaceSlug(countryName);
    const citySlug = citiesMap.get(cityKey)?.slug || getCanonicalCitySlug(countryName, cityName);

    if (!countriesMap.has(countrySlug)) {
      countriesMap.set(countrySlug, {
        id: `cntry-${countrySlug}`,
        slug: countrySlug,
        name: countryName,
        code: countryCode,
        cityCount: 0,
        venueCount: 0,
        addressCount: 0,
        eventIds: Array.from(eventIdsByCountry.get(countryName.toLowerCase()) || []),
        eventCount: eventCountsByCountry.get(countryName.toLowerCase()) || 0,
      });
    }

    if (!citiesMap.has(cityKey)) {
      const cityNode: CityNode = {
        id: `city-${citySlug}`,
        slug: citySlug,
        name: cityName,
        country: countryName,
        countryCode,
        latitude: null,
        longitude: null,
        venueCount: 0,
        addressCount: 0,
        eventIds: Array.from(eventIdsByCity.get(cityKey) || []),
        eventCount: eventCountsByCity.get(cityKey) || 0,
      };
      citiesMap.set(cityKey, cityNode);
      const cList = countryCitiesMap.get(countrySlug) || [];
      cList.push(cityNode);
      countryCitiesMap.set(countrySlug, cList);
    }

    if (!addressEventIdsMap.has(addrKey)) {
      addressEventIdsMap.set(addrKey, new Set());
    }
    const addrEventSet = addressEventIdsMap.get(addrKey)!;
    const directAddrEvents = addressOnlyEventIdsMap.get(addrKey);
    if (directAddrEvents) {
      directAddrEvents.forEach((id) => addrEventSet.add(id));
    }

    const sourceAddressIds = Array.from(addressIdsByKey.get(addrKey) || []);
    if (!addressesMap.has(addrKey)) {
      const addrSlug = buildUniqueAddressSlug(
        citySlug,
        displayStreet,
        addrKey,
        sourceAddressIds,
        usedAddressSlugs
      );
      const addressNode: AddressNode = {
        id: `addr-${addrSlug}`,
        slug: addrSlug,
        citySlug,
        formattedAddress: displayStreet,
        district: null,
        city: cityName,
        country: countryName,
        countryCode,
        latitude: latitude ?? null,
        longitude: longitude ?? null,
        venuesLocatedHere: [],
        ...(sourceAddressIds.length > 0 ? { addressIds: sourceAddressIds } : {}),
        eventIds: Array.from(addrEventSet),
        eventCount: addrEventSet.size,
      };
      addressesMap.set(addrKey, addressNode);
      const aList = cityAddressesMap.get(cityKey) || [];
      aList.push(addressNode);
      cityAddressesMap.set(cityKey, aList);
    } else {
      const existing = addressesMap.get(addrKey)!;
      if (displayStreet && displayStreet.length < existing.formattedAddress.length) {
        existing.formattedAddress = displayStreet;
      }
      const hasOwnCoords = latitude != null && longitude != null;
      if (hasOwnCoords && !addressHasOwnCoords.has(addrKey)) {
        existing.latitude = latitude;
        existing.longitude = longitude;
        addressHasOwnCoords.add(addrKey);
      } else if (
        (existing.latitude == null || existing.longitude == null) &&
        hasOwnCoords
      ) {
        existing.latitude = latitude;
        existing.longitude = longitude;
      }
      if (sourceAddressIds.length > 0) {
        existing.addressIds = sourceAddressIds;
      }
      existing.eventIds = Array.from(addrEventSet);
      existing.eventCount = addrEventSet.size;
    }
  });

  // Update hierarchical rollup counts
  countriesMap.forEach((c) => {
    const cities = countryCitiesMap.get(c.slug) || [];
    c.cityCount = cities.length;
    let vCount = 0;
    let aCount = 0;
    cities.forEach((city) => {
      const cKey = buildHierarchyCityKey(c.name, city.name);
      const venues = cityVenuesMap.get(cKey) || [];
      const addrs = cityAddressesMap.get(cKey) || [];
      city.venueCount = venues.length;
      city.addressCount = addrs.length;
      vCount += venues.length;
      aCount += addrs.length;
    });
    c.venueCount = vCount;
    c.addressCount = aCount;
  });

  const countryTree = Array.from(countriesMap.values())
    .sort((a, b) => b.eventCount - a.eventCount || a.name.localeCompare(b.name))
    .map((country) => {
      const cities = (countryCitiesMap.get(country.slug) || [])
        .sort((a, b) => b.eventCount - a.eventCount || a.name.localeCompare(b.name))
        .map((city) => {
          const cKey = buildHierarchyCityKey(country.name, city.name);
          const venues = (cityVenuesMap.get(cKey) || []).sort((a, b) => b.eventCount - a.eventCount || a.name.localeCompare(b.name));
          const addresses = (cityAddressesMap.get(cKey) || []).sort((a, b) => b.eventCount - a.eventCount || a.formattedAddress.localeCompare(b.formattedAddress));
          return {
            ...city,
            venues,
            addresses,
          };
        });
      return {
        ...country,
        cities,
      };
    });

  const allCountries = Array.from(countriesMap.values()).sort((a, b) => b.eventCount - a.eventCount || a.name.localeCompare(b.name));
  const allCities = Array.from(citiesMap.values()).sort((a, b) => b.eventCount - a.eventCount || a.name.localeCompare(b.name));
  const allVenues = Array.from(venuesMap.values()).sort((a, b) => b.eventCount - a.eventCount || a.name.localeCompare(b.name));
  const allAddresses = Array.from(addressesMap.values()).sort((a, b) => b.eventCount - a.eventCount || a.formattedAddress.localeCompare(b.formattedAddress));

  const summary: GeographicHierarchySummary = {
    totalCountries: allCountries.length,
    totalCities: allCities.length,
    totalVenues: allVenues.length,
    totalAddresses: allAddresses.length,
    totalEvents: allEvents.length,
    ...(fallbackIncomplete ? { isIncomplete: true } : {}),
    ...(fallbackError ? { error: fallbackError } : {}),
  };

  return {
    countries: countryTree,
    allCountries,
    allCities,
    allVenues,
    allAddresses,
    summary,
    ...(fallbackError ? { error: fallbackError } : {}),
  };
}

/**
 * Retrieves the geographic hierarchy tree with explicit status.
 */
export async function getGeographicHierarchy(
  supabaseClient?: unknown
): Promise<{ data: GeographicHierarchyTree | null; error: string | null }> {
  try {
    const data = await getGeographicHierarchyStrict(supabaseClient);
    return { data, error: data.error || null };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to load geographic hierarchy";
    return { data: null, error: msg };
  }
}

/**
 * Retrieves all gazetteer places and venues from Supabase with strict error propagation.
 */
export async function getPlacesStrict(supabaseClient?: unknown): Promise<PlaceRecord[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = (supabaseClient !== undefined ? supabaseClient : (await createClient())) as any;
  if (!supabase) {
    throw new Error("Supabase client is unavailable");
  }

  const results: PlaceRecord[] = [];
  const seenIds = new Set<string>();
  const seenSlugs = new Set<string>();

  // 1. Fetch places with stable range pagination
  const pageSize = 1000;
  let placesPage = 0;
  let hasMorePlaces = true;

  while (hasMorePlaces) {
    const from = placesPage * pageSize;
    const to = from + pageSize - 1;
    const { data, error } = await supabase
      .from("places")
      .select("*")
      .order("city", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to);

    if (error) throw error;

    if (data && data.length > 0) {
      data.forEach((p: Record<string, unknown>) => {
        const rawVenue = typeof p.venue === "string" ? p.venue.trim() : "";
        const isVenueRow = isVenuePlaceRecord({
          venue: p.venue as string | null,
          city: p.city as string | null,
          placeType: p.place_type as string | null,
        });
        // Classify the raw row first and require an explicitly recorded venue before applying building metadata
        const dbCity = String(p.city || "Unknown");
        const dbCountry = String(p.country || "Unknown");
        const meta = isVenueRow && rawVenue
          ? resolveMatchedPlaceMetadata({
              venue: rawVenue,
              city: dbCity !== "Unknown" && dbCity !== "Location not established" ? dbCity : null,
              country: dbCountry !== "Unknown" ? dbCountry : null,
            })
          : undefined;

        const locationMatches =
          Boolean(meta) &&
          (meta!.isMobileVessel ||
            ((!p.city || dbCity === "Unknown" || dbCity === "Location not established" || isSameHierarchyCity(dbCity, meta!.city)) &&
              (!p.country || dbCountry === "Unknown" || resolveCanonicalCountryName(dbCountry).toLowerCase() === resolveCanonicalCountryName(meta!.country).toLowerCase())));
        const isMobile = Boolean(locationMatches && meta?.isMobileVessel);

        seenIds.add(String(p.id));
        seenSlugs.add(String(p.slug));
        results.push({
          id: String(p.id),
          slug: String(p.slug),
          sourceTable: "places",
          venue: (locationMatches && meta?.canonicalVenue) || (isVenueRow ? String(p.venue || "") : ""),
          city: (locationMatches && !isMobile ? meta?.city : null) || dbCity,
          country: (locationMatches && !isMobile ? meta?.country : null) || dbCountry,
          latitude: typeof p.latitude === "number" ? p.latitude : (locationMatches && !isMobile ? (meta?.latitude ?? null) : null),
          longitude: typeof p.longitude === "number" ? p.longitude : (locationMatches && !isMobile ? (meta?.longitude ?? null) : null),
          placeType: (locationMatches && meta?.venueType) || String(p.place_type || (isVenueRow ? "venue" : "city")),
          streetAddress: (locationMatches && !isMobile ? meta?.streetAddress : null) || null,
          isMobileVessel: isMobile,
          vesselType: isMobile ? meta?.vesselType : undefined,
          homeBasePlaceId: isMobile ? (meta?.homeBasePlaceId ?? null) : null,
          venueAreas: (locationMatches && meta?.venueAreas) || [],
        });
      });
    }

    if (!data || data.length < pageSize) {
      hasMorePlaces = false;
    } else {
      placesPage++;
    }
  }

  // 2. Fetch Event Model v2 venues with stable range pagination
  const allVenueRows: Array<{
    id: string;
    name: string;
    address_id?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    is_mobile_vessel?: boolean | null;
    vessel_type?: VenueNode["vesselType"] | null;
    home_base_place_id?: string | null;
  }> = [];
  let venuesPage = 0;
  let hasMoreVenues = true;

  while (hasMoreVenues) {
    const from = venuesPage * pageSize;
    const to = from + pageSize - 1;
    const { data: venueRows, error: venueError } = await supabase
      .from("venues")
      .select("id, name, address_id, latitude, longitude, is_mobile_vessel, vessel_type, home_base_place_id")
      .order("name", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to);

    if (venueError) throw venueError;

    if (venueRows && venueRows.length > 0) {
      allVenueRows.push(...venueRows);
    }

    if (!venueRows || venueRows.length < pageSize) {
      hasMoreVenues = false;
    } else {
      venuesPage++;
    }
  }

  if (allVenueRows.length > 0) {
    const addressIds = Array.from(new Set(allVenueRows.map((v) => v.address_id).filter(Boolean))) as string[];
    const addressesMap = new Map<
      string,
      {
        city?: string | null;
        country_code?: string | null;
        formatted_english?: string | null;
        formatted_local?: string | null;
        latitude?: number | null;
        longitude?: number | null;
      }
    >();
    if (addressIds.length > 0) {
      const chunkSize = 200;
      for (let i = 0; i < addressIds.length; i += chunkSize) {
        const chunk = addressIds.slice(i, i + chunkSize);
        const { data: addressRows, error: addressError } = await supabase
          .from("addresses")
          .select("id, city, country_code, formatted_english, formatted_local, latitude, longitude")
          .in("id", chunk);
        if (addressError) throw addressError;
        if (addressRows) {
          addressRows.forEach(
            (a: {
              id: string;
              city?: string | null;
              country_code?: string | null;
              formatted_english?: string | null;
              formatted_local?: string | null;
              latitude?: number | null;
              longitude?: number | null;
            }) => addressesMap.set(a.id, a)
          );
        }
      }
    }

    allVenueRows.forEach((v) => {
      if (!seenIds.has(v.id)) {
        const vSlug = v.id.replace(/^plc-|^ven-/, "");
        const uniqueSlug = seenSlugs.has(vSlug) ? v.id : vSlug;
        const addr = v.address_id ? addressesMap.get(v.address_id) : undefined;
        const addrHasCompleteCoords =
          typeof addr?.latitude === "number" &&
          Number.isFinite(addr.latitude) &&
          typeof addr?.longitude === "number" &&
          Number.isFinite(addr.longitude);
        const addrCity = addr?.city || "Unknown";
        const addrCountry = addr?.country_code ? resolveCanonicalCountryName(addr.country_code) : "Unknown";
        const meta = resolveMatchedPlaceMetadata({
          venue: v.name,
          city: addrCity !== "Unknown" && addrCity !== "Location not established" ? addrCity : null,
          country: addrCountry !== "Unknown" ? addrCountry : null,
        });

        const locationMatches =
          Boolean(meta) &&
          (meta!.isMobileVessel ||
            ((!addr?.city || addrCity === "Unknown" || addrCity === "Location not established" || isSameHierarchyCity(addrCity, meta!.city)) &&
              (!addr?.country_code || addrCountry === "Unknown" || resolveCanonicalCountryName(addrCountry).toLowerCase() === resolveCanonicalCountryName(meta!.country).toLowerCase())));
        const isMobile =
          typeof v.is_mobile_vessel === "boolean"
            ? v.is_mobile_vessel
            : Boolean(meta?.isMobileVessel);
        const storedVesselType = v.vessel_type ?? meta?.vesselType;
        const storedHomeBasePlaceId = v.home_base_place_id ?? meta?.homeBasePlaceId ?? null;
        const addrStreet = (addr?.formatted_english || "").trim() || (addr?.formatted_local || "").trim();

        seenIds.add(v.id);
        seenSlugs.add(uniqueSlug);
        results.push({
          id: v.id,
          slug: uniqueSlug,
          sourceTable: "venues",
          addressId: v.address_id || null,
          addressLatitude: addrHasCompleteCoords ? addr!.latitude : null,
          addressLongitude: addrHasCompleteCoords ? addr!.longitude : null,
          venue: (locationMatches && meta?.canonicalVenue) || v.name,
          city: (locationMatches && meta?.city) || addrCity,
          country: (locationMatches && meta?.country) || addrCountry,
          latitude: v.latitude ?? (locationMatches && !isMobile ? (meta?.latitude ?? null) : null),
          longitude: v.longitude ?? (locationMatches && !isMobile ? (meta?.longitude ?? null) : null),
          placeType: (locationMatches && meta?.venueType) || "venue",
          streetAddress: isMobile ? null : (addrStreet || (locationMatches ? (meta?.streetAddress || null) : null)),
          isMobileVessel: isMobile,
          vesselType: storedVesselType || undefined,
          homeBasePlaceId: storedHomeBasePlaceId,
          venueAreas: (locationMatches && meta?.venueAreas) || [],
        });
      }
    });
  }

  return results;
}

/**
 * Retrieves all gazetteer places and venues from Supabase with graceful fallback.
 */
export async function getPlaces(supabaseClient?: unknown): Promise<PlaceRecord[]> {
  try {
    return await getPlacesStrict(supabaseClient);
  } catch {
    return [];
  }
}

/**
 * Retrieves all gazetteer places with explicit query status.
 */
export async function getPlacesWithStatus(supabaseClient?: unknown): Promise<{ data: PlaceRecord[]; error: string | null }> {
  try {
    const data = await getPlacesStrict(supabaseClient);
    return { data, error: null };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to load places";
    return { data: [], error: msg };
  }
}

/**
 * Retrieves a place by slug across all hierarchy tiers (Venue, Address, City, Country) along with all events.
 */
export async function getPlaceBySlug(
  slug: string,
  supabaseClient?: unknown
): Promise<{ data: { place: PlaceRecord; events: EventRecord[] } | null; error: string | null }> {
  if (!slug || !/^[a-zA-Z0-9_-]+$/.test(slug)) {
    return { data: null, error: "Invalid place slug" };
  }

  const sortDossierEvents = (events: EventRecord[]): EventRecord[] =>
    events.sort((a, b) => {
      const dateA = a.startDate || "";
      const dateB = b.startDate || "";
      if (dateA !== dateB) {
        return dateA < dateB ? 1 : -1;
      }
      const idA = a.id || "";
      const idB = b.id || "";
      return idA < idB ? -1 : idA > idB ? 1 : 0;
    });

  try {
    const supabase =
      supabaseClient !== undefined
        ? (supabaseClient as Awaited<ReturnType<typeof createClient>>)
        : await createClient();
    if (!supabase) {
      // Fallback matching from gazetteer metadata and hierarchy
      const hierarchy = await getGeographicHierarchyStrict(null);
      if (hierarchy.summary?.isIncomplete || hierarchy.error) {
        return {
          data: null,
          error: hierarchy.error || hierarchy.summary?.error || "Geographic hierarchy scan is incomplete",
        };
      }
      const matchedCountry = hierarchy.allCountries.find((c) => c.slug === slug);
      if (matchedCountry) {
        const place: PlaceRecord = {
          id: matchedCountry.id,
          slug: matchedCountry.slug,
          venue: matchedCountry.name,
          city: "National Jurisdiction",
          country: matchedCountry.name,
          placeType: "country",
          geographicLevel: "country",
        };
        const eventsRes = await getEvents({ country: matchedCountry.name, limit: 100 }, supabase);
        if (eventsRes.error) {
          return { data: null, error: eventsRes.error };
        }
        return { data: { place, events: sortDossierEvents([...(eventsRes.data || [])]) }, error: null };
      }

      const matchedCity = hierarchy.allCities.find((c) => c.slug === slug);
      if (matchedCity) {
        const place: PlaceRecord = {
          id: matchedCity.id,
          slug: matchedCity.slug,
          venue: matchedCity.name,
          city: matchedCity.name,
          country: matchedCity.country,
          latitude: matchedCity.latitude,
          longitude: matchedCity.longitude,
          placeType: "city",
          geographicLevel: "city",
        };
        const eventsRes = await getEvents(
          { country: matchedCity.country, city: matchedCity.name, limit: 100 },
          supabase
        );
        if (eventsRes.error) {
          return { data: null, error: eventsRes.error };
        }
        return { data: { place, events: sortDossierEvents([...(eventsRes.data || [])]) }, error: null };
      }

      const matchedVenue = hierarchy.allVenues.find((v) => {
        const normName = v.name.toLowerCase().replace(/^(the|a|an)\s+/, "").trim();
        const normSlug = normName.replace(/[^a-z0-9_-]+/g, "-").replace(/-+/g, "-");
        return (
          v.slug === slug ||
          v.id === slug ||
          v.mergedPlaceIds?.includes(slug) ||
          v.mergedPlaceSlugs?.includes(slug) ||
          v.name.toLowerCase().replace(/[^\w]+/g, "-") === slug ||
          v.name.toLowerCase().replace(/\s+/g, "-") === slug ||
          normSlug === slug
        );
      });
      if (matchedVenue) {
        const place: PlaceRecord = {
          id: matchedVenue.id,
          slug: matchedVenue.slug,
          venue: matchedVenue.name,
          city: matchedVenue.city,
          country: matchedVenue.country,
          latitude: matchedVenue.latitude,
          longitude: matchedVenue.longitude,
          placeType: matchedVenue.venueType,
          streetAddress: matchedVenue.streetAddress,
          venueAreas: matchedVenue.venueAreas,
        };
        const mergedEvents: EventRecord[] = [];
        const seenFallbackEventIds = new Set<string>();
        const lookupSlugs = Array.from(
          new Set(
            [
              slug,
              matchedVenue.slug,
              matchedVenue.id,
              ...(matchedVenue.mergedPlaceSlugs || []),
              ...(matchedVenue.mergedPlaceIds || []),
            ].filter((s): s is string => Boolean(s))
          )
        );
        for (const qSlug of lookupSlugs) {
          let page = 1;
          while (true) {
            const eventsRes = await getEvents({ placeSlug: qSlug, page, limit: 100 }, supabase);
            if (eventsRes.error) {
              return { data: null, error: eventsRes.error };
            }
            if (!eventsRes.data || eventsRes.data.length === 0) break;
            for (const evt of eventsRes.data) {
              if (!seenFallbackEventIds.has(evt.id)) {
                seenFallbackEventIds.add(evt.id);
                mergedEvents.push(evt);
              }
            }
            if (page >= (eventsRes.totalPages || 1)) break;
            page++;
          }
        }
        if (matchedVenue.streetAddress && !matchedVenue.isMobileVessel) {
          let addrPage = 1;
          const targetVenueNorm = matchedVenue.name.trim().toLowerCase();
          while (true) {
            const addrEventsRes = await getEvents(
              {
                legacyAddressQuery: {
                  streetAddress: matchedVenue.streetAddress,
                  city: matchedVenue.city,
                  country: matchedVenue.country,
                },
                page: addrPage,
                limit: 100,
              },
              supabase
            );
            if (addrEventsRes.error) {
              return { data: null, error: addrEventsRes.error };
            }
            for (const evt of addrEventsRes.data || []) {
              if (seenFallbackEventIds.has(evt.id) || !evt.venueName) continue;
              const evtMeta = resolveMatchedPlaceMetadata({
                venue: evt.venueName,
                city: evt.city,
                country: evt.country,
              });
              const evtCanonNorm = (evtMeta?.canonicalVenue || evt.venueName).trim().toLowerCase();
              if (evtCanonNorm === targetVenueNorm) {
                seenFallbackEventIds.add(evt.id);
                mergedEvents.push(evt);
              }
            }
            if (addrPage >= (addrEventsRes.totalPages || 1) || !addrEventsRes.data?.length) break;
            addrPage++;
          }
        }
        return { data: { place, events: sortDossierEvents(mergedEvents) }, error: null };
      }

      const matchedAddress = hierarchy.allAddresses.find((a) => a.slug === slug || a.id === slug);
      if (matchedAddress) {
        const place: PlaceRecord = {
          id: matchedAddress.id,
          slug: matchedAddress.slug,
          venue: matchedAddress.formattedAddress,
          city: matchedAddress.city,
          country: matchedAddress.country,
          latitude: matchedAddress.latitude,
          longitude: matchedAddress.longitude,
          placeType: "address",
          geographicLevel: "address",
          streetAddress: matchedAddress.formattedAddress,
          ...(matchedAddress.addressIds ? { addressIds: matchedAddress.addressIds } : {}),
        };
        const mergedAddrEvents: EventRecord[] = [];
        const seenAddrEvtIds = new Set<string>();
        if (matchedAddress.addressIds && matchedAddress.addressIds.length > 0) {
          let byIdPage = 1;
          while (true) {
            const byIdsRes = await getEvents({ addressIds: matchedAddress.addressIds, page: byIdPage, limit: 100 }, supabase);
            if (byIdsRes.error) {
              return { data: null, error: byIdsRes.error };
            }
            for (const evt of byIdsRes.data || []) {
              if (!seenAddrEvtIds.has(evt.id)) {
                seenAddrEvtIds.add(evt.id);
                mergedAddrEvents.push(evt);
              }
            }
            if (byIdPage >= (byIdsRes.totalPages || 1) || !byIdsRes.data?.length) break;
            byIdPage++;
          }
        }
        let legacyPage = 1;
        while (true) {
          const legacyRes = await getEvents(
            {
              legacyAddressQuery: {
                streetAddress: matchedAddress.formattedAddress,
                city: matchedAddress.city,
                country: matchedAddress.country,
              },
              page: legacyPage,
              limit: 100,
            },
            supabase
          );
          if (legacyRes.error) {
            return { data: null, error: legacyRes.error };
          }
          for (const evt of legacyRes.data || []) {
            if (!seenAddrEvtIds.has(evt.id)) {
              seenAddrEvtIds.add(evt.id);
              mergedAddrEvents.push(evt);
            }
          }
          if (legacyPage >= (legacyRes.totalPages || 1) || !legacyRes.data?.length) break;
          legacyPage++;
        }
        const linkedVenues = hierarchy.allVenues.filter(
          (ven) =>
            !ven.isMobileVessel &&
            Boolean(ven.streetAddress) &&
            isSameHierarchyCity(ven.city, matchedAddress.city) &&
            resolveCanonicalCountryName(ven.country).toLowerCase() ===
            resolveCanonicalCountryName(matchedAddress.country).toLowerCase() &&
            matchesStreetAddressIdentity(ven.streetAddress, matchedAddress.formattedAddress, [
              matchedAddress.city,
              matchedAddress.country,
            ])
        );
        for (const linkedVen of linkedVenues) {
          const venSlugs = Array.from(
            new Set([linkedVen.slug, linkedVen.id, ...(linkedVen.mergedPlaceSlugs || [])].filter(Boolean))
          );
          for (const vSlug of venSlugs) {
            const vRes = await getEvents({ placeSlug: vSlug, limit: 100 }, supabase);
            if (vRes.error) {
              return { data: null, error: vRes.error };
            }
            for (const evt of vRes.data || []) {
              if (seenAddrEvtIds.has(evt.id)) continue;
              const hasConflictingId = Boolean(
                evt.addressId && !(matchedAddress.addressIds || []).includes(evt.addressId)
              );
              const hasConflictingStreet = Boolean(
                evt.address &&
                !matchesStreetAddressIdentity(evt.address, matchedAddress.formattedAddress, [
                  matchedAddress.city,
                  matchedAddress.country,
                ])
              );
              if (!hasConflictingId && !hasConflictingStreet) {
                seenAddrEvtIds.add(evt.id);
                mergedAddrEvents.push(evt);
              }
            }
          }
        }
        return { data: { place, events: sortDossierEvents(mergedAddrEvents) }, error: null };
      }

      return { data: null, error: "Database configuration unavailable" };
    }

    let place: PlaceRecord | null = null;
    let targetMergedDedupKey: string | null = null;
    let targetMobileCanonicalNorm: string | null = null;
    let targetCanonicalVenueNorm: string | null = null;
    const targetPlaceIds = new Set<string>();
    const targetVenueIds = new Set<string>();
    const targetVenueAddressIds = new Set<string>();
    const targetAddressIds = new Set<string>();
    const targetAddressLinkedVenueIds = new Set<string>();
    const targetAddressLinkedPlaceIds = new Set<string>();
    const targetAddressFallbackEventIds = new Set<string>();
    const targetHierarchyLocations: Array<{
      key: string;
      country: string;
      city?: string;
      fallbackEventIds?: string[];
      resolvedEventIdSet?: Set<string>;
    }> = [];
    let targetLegacyAddress: { streetAddress: string; city?: string; country?: string } | null = null;

    const [{ data: p, error: placeError }, { data: v, error: venueError }] = await Promise.all([
      supabase.from("places").select("*").or(`slug.eq.${slug},id.eq.${slug}`).maybeSingle(),
      supabase.from("venues").select("id, name, address_id, latitude, longitude, is_mobile_vessel, vessel_type, home_base_place_id").or(`id.eq.${slug},id.eq.ven-${slug},id.eq.plc-${slug}`).maybeSingle(),
    ]);

    if (placeError) throw placeError;
    if (venueError) throw venueError;

    if (p) {
      const isVenueRow = isVenuePlaceRecord({
        venue: p.venue,
        city: p.city,
        placeType: p.place_type,
      });
      const vName = String(p.venue || "");
      const meta = isVenueRow
        ? resolveMatchedPlaceMetadata({
          venue: p.venue,
          city: p.city,
          country: p.country,
        })
        : undefined;
      const isMobile = Boolean(meta?.isMobileVessel);
      const resolvedRawCountry = p.country && p.country !== "Unknown" ? p.country : meta?.country || p.country;
      const countryName = resolveCanonicalCountryName(resolvedRawCountry);
      const rawCity = (p.city && p.city !== "Unknown" && p.city !== "Location not established" ? p.city : meta?.city || p.city || "Unknown").trim();
      const cityName = canonicalizeHierarchyCityName(rawCity);
      const cityKey = buildHierarchyCityKey(countryName, cityName);
      const canonicalVenueName = ((meta?.canonicalVenue) || vName).trim();
      const canonicalVenueNorm = canonicalVenueName.toLowerCase();
      const streetAddress = isMobile ? null : (meta?.streetAddress || null);
      const normStreet = streetAddress ? sanitizePlaceSlug(streetAddress) : "";

      if (isVenueRow) {
        targetPlaceIds.add(p.id);
        targetCanonicalVenueNorm = canonicalVenueNorm || null;
        if (isMobile && canonicalVenueNorm) {
          targetMobileCanonicalNorm = canonicalVenueNorm;
        }
        targetMergedDedupKey = ((meta?.canonicalVenue || !normStreet)
          ? `${cityKey}::${canonicalVenueNorm}`
          : `${cityKey}::${canonicalVenueNorm}::${normStreet}`) + (isMobile ? "::mobile" : "::stationary");
      } else {
        // Direct places row is a city or country: use resolved hierarchy membership exclusively
        // when the complete hierarchy contains this node (even when its event set is empty).
        const hierarchy = await getGeographicHierarchyStrict(supabase);
        if (hierarchy.summary?.isIncomplete || hierarchy.error) {
          return {
            data: null,
            error: hierarchy.error || hierarchy.summary?.error || "Geographic hierarchy scan is incomplete",
          };
        }
        const pTypeNorm = String(p.place_type || "").trim().toLowerCase();
        const isCountryDirect = pTypeNorm === "country";
        if (isCountryDirect) {
          const matchedCountry = hierarchy.allCountries.find(
            (c) =>
              c.slug === p.slug ||
              c.name.toLowerCase() === countryName.toLowerCase()
          );
          if (matchedCountry) {
            const countryResolvedIds = Array.from(new Set(matchedCountry.eventIds || []));
            targetHierarchyLocations.push({
              key: `country:${matchedCountry.slug}`,
              country: matchedCountry.name,
              fallbackEventIds: countryResolvedIds,
              resolvedEventIdSet: new Set(countryResolvedIds),
            });
          } else {
            targetPlaceIds.add(p.id);
          }
        } else {
          const matchedCity = hierarchy.allCities.find(
            (c) =>
              c.slug === p.slug ||
              buildHierarchyCityKey(c.country, c.name) === cityKey
          );
          if (matchedCity) {
            const cityResolvedIds = Array.from(new Set(matchedCity.eventIds || []));
            targetHierarchyLocations.push({
              key: `city:${matchedCity.slug}`,
              country: matchedCity.country,
              city: matchedCity.name,
              fallbackEventIds: cityResolvedIds,
              resolvedEventIdSet: new Set(cityResolvedIds),
            });
          } else {
            targetPlaceIds.add(p.id);
          }
        }
      }

      place = {
        id: p.id,
        slug: p.slug,
        sourceTable: "places",
        venue: (meta?.canonicalVenue) || p.venue,
        city: isMobile ? cityName : ((meta?.city) || p.city),
        country: isMobile ? countryName : ((meta?.country) || p.country),
        latitude: isMobile ? (p.latitude ?? null) : (p.latitude ?? (meta?.latitude ?? null)),
        longitude: isMobile ? (p.longitude ?? null) : (p.longitude ?? (meta?.longitude ?? null)),
        placeType: (meta?.venueType) || p.place_type,
        streetAddress,
        isMobileVessel: isMobile,
        vesselType: isMobile ? meta?.vesselType : undefined,
        homeBasePlaceId: isMobile ? (meta?.homeBasePlaceId ?? null) : null,
        venueAreas: (meta?.venueAreas) || [],
      };
    } else if (v) {
      targetVenueIds.add(v.id);
      let city = "Unknown";
      let country = "Unknown";
      let streetAddress: string | null = null;
      if (v.address_id) {
        const { data: addr, error: addressError } = await supabase
          .from("addresses")
          .select("city, country_code, formatted_english, formatted_local")
          .eq("id", v.address_id)
          .maybeSingle();
        if (addressError) throw addressError;
        if (addr) {
          city = addr.city || city;
          country = addr.country_code || country;
          streetAddress = (addr.formatted_english || "").trim() || ((addr as { formatted_local?: string | null }).formatted_local || "").trim() || null;
        }
      }
      const meta = resolveMatchedPlaceMetadata({
        venue: v.name,
        city: city === "Unknown" ? null : city,
        country: country === "Unknown" ? null : country,
      });
      const vRow = v as {
        id: string;
        name: string;
        address_id?: string | null;
        latitude?: number | null;
        longitude?: number | null;
        is_mobile_vessel?: boolean | null;
        vessel_type?: VenueNode["vesselType"] | null;
        home_base_place_id?: string | null;
      };
      const isMobile =
        typeof vRow.is_mobile_vessel === "boolean"
          ? vRow.is_mobile_vessel
          : Boolean(meta?.isMobileVessel);
      const storedVesselType = vRow.vessel_type ?? meta?.vesselType;
      const storedHomeBasePlaceId = vRow.home_base_place_id ?? meta?.homeBasePlaceId ?? null;
      if (v.address_id && !isMobile) {
        targetVenueAddressIds.add(v.address_id);
      }
      const resolvedCountryName = resolveCanonicalCountryName(
        country !== "Unknown" ? country : meta?.country || country
      );
      const resolvedCityName = canonicalizeHierarchyCityName(
        city !== "Unknown" ? city : meta?.city || city
      );
      const cityKey = buildHierarchyCityKey(resolvedCountryName, resolvedCityName);
      const canonicalVenueName = (meta?.canonicalVenue || v.name).trim();
      const canonicalVenueNorm = canonicalVenueName.toLowerCase();
      const finalStreetAddress = isMobile ? null : ((streetAddress || "").trim() || meta?.streetAddress || null);
      const normStreet = finalStreetAddress ? sanitizePlaceSlug(finalStreetAddress) : "";

      targetCanonicalVenueNorm = canonicalVenueNorm || null;
      if (isMobile && canonicalVenueNorm) {
        targetMobileCanonicalNorm = canonicalVenueNorm;
      }
      targetMergedDedupKey = ((meta?.canonicalVenue || !normStreet)
        ? `${cityKey}::${canonicalVenueNorm}`
        : `${cityKey}::${canonicalVenueNorm}::${normStreet}`) + (isMobile ? "::mobile" : "::stationary");

      place = {
        id: v.id,
        slug: slug === v.id ? v.id : v.id.replace(/^plc-|^ven-/, ""),
        sourceTable: "venues",
        addressId: v.address_id || null,
        venue: (meta?.canonicalVenue) || v.name,
        city: isMobile ? resolvedCityName : ((meta?.city) || resolvedCityName),
        country: isMobile ? resolvedCountryName : ((meta?.country) || resolvedCountryName),
        latitude: isMobile ? (v.latitude ?? null) : (v.latitude ?? (meta?.latitude ?? null)),
        longitude: isMobile ? (v.longitude ?? null) : (v.longitude ?? (meta?.longitude ?? null)),
        placeType: (meta?.venueType) || "venue",
        streetAddress: finalStreetAddress,
        isMobileVessel: isMobile,
        vesselType: storedVesselType || undefined,
        homeBasePlaceId: storedHomeBasePlaceId,
        venueAreas: (meta?.venueAreas) || [],
      };
    } else {
      // Check if slug matches a Country, City, Merged Venue, or Address from the hierarchy
      const hierarchy = await getGeographicHierarchyStrict(supabase);
      if (hierarchy.summary?.isIncomplete || hierarchy.error) {
        return {
          data: null,
          error: hierarchy.error || hierarchy.summary?.error || "Geographic hierarchy scan is incomplete",
        };
      }
      const matchedCountry = hierarchy.allCountries.find((c) => c.slug === slug);
      if (matchedCountry) {
        const countryResolvedIds = Array.from(new Set(matchedCountry.eventIds || []));
        targetHierarchyLocations.push({
          key: `country:${matchedCountry.slug}`,
          country: matchedCountry.name,
          fallbackEventIds: countryResolvedIds,
          resolvedEventIdSet: new Set(countryResolvedIds),
        });
        place = {
          id: matchedCountry.id,
          slug: matchedCountry.slug,
          venue: matchedCountry.name,
          city: "National Jurisdiction",
          country: matchedCountry.name,
          placeType: "country",
          geographicLevel: "country",
        };
      } else {
        const matchedCity = hierarchy.allCities.find((c) => c.slug === slug);
        if (matchedCity) {
          const cityResolvedIds = Array.from(new Set(matchedCity.eventIds || []));
          targetHierarchyLocations.push({
            key: `city:${matchedCity.slug}`,
            country: matchedCity.country,
            city: matchedCity.name,
            fallbackEventIds: cityResolvedIds,
            resolvedEventIdSet: new Set(cityResolvedIds),
          });
          place = {
            id: matchedCity.id,
            slug: matchedCity.slug,
            venue: matchedCity.name,
            city: matchedCity.name,
            country: matchedCity.country,
            latitude: matchedCity.latitude,
            longitude: matchedCity.longitude,
            placeType: "city",
            geographicLevel: "city",
          };
        } else {
          const matchedVenue = hierarchy.allVenues.find(
            (ven) =>
              ven.slug === slug ||
              ven.id === slug ||
              ven.mergedPlaceIds?.includes(slug) ||
              ven.mergedPlaceSlugs?.includes(slug)
          );
          if (matchedVenue) {
            const venueIdSet = new Set(matchedVenue.mergedVenueIds || []);
            for (const mVenId of venueIdSet) {
              if (mVenId) targetVenueIds.add(mVenId);
            }
            for (const mId of matchedVenue.mergedPlaceIds || []) {
              if (mId && !venueIdSet.has(mId)) {
                targetPlaceIds.add(mId);
              }
            }
            const vMeta = resolveMatchedPlaceMetadata({
              venue: matchedVenue.name,
              city: matchedVenue.city,
              country: matchedVenue.country,
            });
            const vIsMobile = Boolean(matchedVenue.isMobileVessel || vMeta?.isMobileVessel);
            const vCanonNorm = ((vMeta?.canonicalVenue) || matchedVenue.name).trim().toLowerCase();
            targetCanonicalVenueNorm = vCanonNorm || null;
            if (vIsMobile && vCanonNorm) {
              targetMobileCanonicalNorm = vCanonNorm;
            }
            if (!vIsMobile && matchedVenue.streetAddress) {
              const matchingAddrNode = hierarchy.allAddresses.find(
                (a) =>
                  isSameHierarchyCity(a.city, matchedVenue.city) &&
                  resolveCanonicalCountryName(a.country).toLowerCase() ===
                  resolveCanonicalCountryName(matchedVenue.country).toLowerCase() &&
                  matchesStreetAddressIdentity(a.formattedAddress, matchedVenue.streetAddress, [
                    matchedVenue.city,
                    matchedVenue.country,
                  ])
              );
              for (const aId of matchingAddrNode?.addressIds || []) {
                if (aId) targetVenueAddressIds.add(aId);
              }
            }
            const vCityKey = buildHierarchyCityKey(
              resolveCanonicalCountryName(matchedVenue.country),
              canonicalizeHierarchyCityName(matchedVenue.city)
            );
            const vNormStreet = vIsMobile || !matchedVenue.streetAddress ? "" : sanitizePlaceSlug(matchedVenue.streetAddress);
            targetMergedDedupKey = ((vMeta?.canonicalVenue || !vNormStreet)
              ? `${vCityKey}::${vCanonNorm}`
              : `${vCityKey}::${vCanonNorm}::${vNormStreet}`) + (vIsMobile ? "::mobile" : "::stationary");

            place = {
              id: matchedVenue.id,
              slug: matchedVenue.slug,
              venue: matchedVenue.name,
              city: matchedVenue.city,
              country: matchedVenue.country,
              latitude: matchedVenue.latitude,
              longitude: matchedVenue.longitude,
              placeType: matchedVenue.venueType,
              streetAddress: matchedVenue.streetAddress,
              isMobileVessel: vIsMobile,
              vesselType: matchedVenue.vesselType || vMeta?.vesselType,
              homeBasePlaceId: matchedVenue.homeBasePlaceId ?? vMeta?.homeBasePlaceId ?? null,
              venueAreas: matchedVenue.venueAreas,
            };
          } else {
            const matchedAddress = hierarchy.allAddresses.find((a) => a.slug === slug || a.id === slug);
            if (matchedAddress) {
              for (const aId of matchedAddress.addressIds || []) {
                if (aId) targetAddressIds.add(aId);
              }
              for (const eId of matchedAddress.eventIds || []) {
                if (eId) targetAddressFallbackEventIds.add(eId);
              }
              const linkedVenues = hierarchy.allVenues.filter(
                (ven) =>
                  !ven.isMobileVessel &&
                  Boolean(ven.streetAddress) &&
                  isSameHierarchyCity(ven.city, matchedAddress.city) &&
                  resolveCanonicalCountryName(ven.country).toLowerCase() ===
                  resolveCanonicalCountryName(matchedAddress.country).toLowerCase() &&
                  matchesStreetAddressIdentity(ven.streetAddress, matchedAddress.formattedAddress, [
              matchedAddress.city,
              matchedAddress.country,
            ])
              );
              for (const linkedVen of linkedVenues) {
                const venIds = new Set(linkedVen.mergedVenueIds || []);
                for (const mvId of venIds) {
                  if (mvId) targetAddressLinkedVenueIds.add(mvId);
                }
                for (const mpId of linkedVen.mergedPlaceIds || []) {
                  if (mpId && !venIds.has(mpId)) {
                    targetAddressLinkedPlaceIds.add(mpId);
                  }
                }
              }
              targetLegacyAddress = {
                streetAddress: matchedAddress.formattedAddress,
                city: matchedAddress.city,
                country: matchedAddress.country,
              };
              place = {
                id: matchedAddress.id,
                slug: matchedAddress.slug,
                venue: matchedAddress.formattedAddress,
                city: matchedAddress.city,
                country: matchedAddress.country,
                latitude: matchedAddress.latitude,
                longitude: matchedAddress.longitude,
                placeType: "address",
                geographicLevel: "address",
                streetAddress: matchedAddress.formattedAddress,
                ...(matchedAddress.addressIds ? { addressIds: matchedAddress.addressIds } : {}),
              };
            }
          }
        }
      }
    }

    if (!place) return { data: null, error: null };

    const allEvents: EventRecord[] = [];
    const eventIdsSeen = new Set<string>();
    const executedFilterKeys = new Set<string>();

    const fetchEventsByFilter = async (
      filterKey: string,
      baseFilter: Omit<
        Parameters<typeof getEvents>[0],
        "page" | "limit"
      >,
      predicate?: (evt: EventRecord) => boolean
    ) => {
      if (!filterKey || executedFilterKeys.has(filterKey)) return;
      executedFilterKeys.add(filterKey);
      let page = 1;
      while (true) {
        const eventsResult = await getEvents({ ...baseFilter, page, limit: 100 }, supabase);
        if (eventsResult.error) {
          throw new Error(eventsResult.error);
        }
        if (!eventsResult.data || eventsResult.data.length === 0) break;
        for (const evt of eventsResult.data) {
          if (predicate && !predicate(evt)) continue;
          if (!eventIdsSeen.has(evt.id)) {
            eventIdsSeen.add(evt.id);
            allEvents.push(evt);
          }
        }
        if (page >= (eventsResult.totalPages || 1)) break;
        page++;
      }
    };

    // Track physical venue keys in target city so name-only legacy event fallback matches the venue card's uniqueness guard
    const siblingPhysicalKeysInCity = new Set<string>();
    if (targetMergedDedupKey) {
      siblingPhysicalKeysInCity.add(targetMergedDedupKey);
    }

    // If this place represents a venue, query siblings scoped to the requested venue's identity (never full-table scans)
    if ((targetMergedDedupKey || targetMobileCanonicalNorm) && supabase) {
      const siblingNameVariants = new Set<string>();
      const addSiblingName = (name?: string | null) => {
        const trimmed = (name || "").trim();
        if (trimmed) siblingNameVariants.add(trimmed);
      };
      addSiblingName(place.venue);
      if (targetCanonicalVenueNorm) {
        for (const [k, m] of Object.entries(GLOBAL_GAZETTEER_METADATA)) {
          if (m.canonicalVenue.trim().toLowerCase() === targetCanonicalVenueNorm) {
            addSiblingName(m.canonicalVenue);
            addSiblingName(k);
          }
        }
        for (const [aliasKey, canonicalKey] of Object.entries(GAZETTEER_ALIASES)) {
          const targetMeta = GLOBAL_GAZETTEER_METADATA[canonicalKey];
          if (targetMeta && targetMeta.canonicalVenue.trim().toLowerCase() === targetCanonicalVenueNorm) {
            addSiblingName(aliasKey);
          }
        }
      }
      const uniqueNamePatternsSet = new Set<string>();
      for (const lowerName of new Set(Array.from(siblingNameVariants).map((v) => v.toLowerCase()))) {
        const original = Array.from(siblingNameVariants).find((v) => v.toLowerCase() === lowerName) || lowerName;
        const escaped = original.replace(/[%_\\]/g, "\\$&");
        uniqueNamePatternsSet.add(escaped);
        // Include parenthetical/suffix variants (e.g. "The White House (Washington)") so
        // atlas-merged siblings are discovered and validated via resolveVenueMetadata.
        if (original.trim().length >= 3) {
          uniqueNamePatternsSet.add(`${escaped}%`);
        }
      }
      const uniqueNamePatterns = Array.from(uniqueNamePatternsSet);

      const fetchScopedRowsPaginated = async <T extends { id?: string | null }>(
        table: string,
        columns: string,
        filterColumn: string,
        patterns: string[]
      ): Promise<T[]> => {
        const collected: T[] = [];
        const seenRowIds = new Set<string>();
        const batchSize = 1000;
        for (const pattern of patterns) {
          let from = 0;
          while (true) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            let q: any = (supabase as any).from(table).select(columns);
            if (typeof q?.ilike === "function") {
              q = q.ilike(filterColumn, pattern);
            }
            const hasRange = typeof q?.order === "function" || typeof q?.range === "function";
            if (typeof q?.order === "function") {
              q = q.order("id", { ascending: true });
            }
            if (typeof q?.range === "function") {
              q = q.range(from, from + batchSize - 1);
            }
            const { data: rows, error: err } = await q;
            if (err) {
              throw new Error(err.message || `Failed to query sibling ${table}`);
            }
            if (!rows || rows.length === 0) break;
            let addedInBatch = 0;
            for (const row of rows as T[]) {
              const rId = row.id ? String(row.id) : "";
              if (rId) {
                if (seenRowIds.has(rId)) continue;
                seenRowIds.add(rId);
              }
              collected.push(row);
              addedInBatch++;
            }
            if (!hasRange || addedInBatch === 0 || rows.length < batchSize) break;
            from += rows.length;
          }
        }
        return collected;
      };

      const targetCityKeyForSibling =
        place.city && place.country
          ? buildHierarchyCityKey(
              resolveCanonicalCountryName(place.country),
              canonicalizeHierarchyCityName(place.city)
            )
          : "";

      const [candidatePlaces, candidateVenues] =
        uniqueNamePatterns.length > 0
          ? await Promise.all([
              fetchScopedRowsPaginated<{
                id: string;
                slug?: string | null;
                venue?: string | null;
                city?: string | null;
                country?: string | null;
                place_type?: string | null;
              }>("places", "id, slug, venue, city, country, place_type", "venue", uniqueNamePatterns),
              fetchScopedRowsPaginated<{
                id: string;
                name: string;
                address_id?: string | null;
                is_mobile_vessel?: boolean | null;
              }>("venues", "id, name, address_id, is_mobile_vessel", "name", uniqueNamePatterns),
            ])
          : [[], []];

      for (const cand of candidatePlaces) {
        const isCandVenue = isVenuePlaceRecord({
          venue: cand.venue,
          city: cand.city,
          placeType: cand.place_type,
        });
        if (!isCandVenue) continue;
        const candVenueName = String(cand.venue || "").trim();
        const candMeta = resolveMatchedPlaceMetadata({
          venue: cand.venue,
          city: cand.city,
          country: cand.country,
        });
        const candIsMobile = Boolean(candMeta?.isMobileVessel);
        const candCanonicalVenueNorm = ((candMeta?.canonicalVenue) || candVenueName).trim().toLowerCase();

        if (targetMobileCanonicalNorm) {
          if (candIsMobile && candCanonicalVenueNorm === targetMobileCanonicalNorm && cand.id) {
            targetPlaceIds.add(cand.id);
          }
          continue;
        }

        const candRawCountry = cand.country && cand.country !== "Unknown" ? cand.country : candMeta?.country || cand.country;
        const candCountryName = resolveCanonicalCountryName(candRawCountry);
        const candRawCity = (cand.city && cand.city !== "Unknown" && cand.city !== "Location not established" ? cand.city : candMeta?.city || cand.city || "Unknown").trim();
        const candCityName = canonicalizeHierarchyCityName(candRawCity);
        const candCityKey = buildHierarchyCityKey(candCountryName, candCityName);
        const candStreet = candIsMobile ? "" : sanitizePlaceSlug(candMeta?.streetAddress || "");
        const candDedupKey = ((candMeta?.canonicalVenue || !candStreet)
          ? `${candCityKey}::${candCanonicalVenueNorm}`
          : `${candCityKey}::${candCanonicalVenueNorm}::${candStreet}`) + (candIsMobile ? "::mobile" : "::stationary");

        if (
          targetCityKeyForSibling &&
          candCityKey === targetCityKeyForSibling &&
          candCanonicalVenueNorm === targetCanonicalVenueNorm
        ) {
          siblingPhysicalKeysInCity.add(candDedupKey);
        }

        if (candDedupKey === targetMergedDedupKey && cand.id) {
          targetPlaceIds.add(cand.id);
        }
      }

      if (candidateVenues.length > 0) {
        const venueAddressIds = Array.from(
          new Set(candidateVenues.map((cv) => cv.address_id).filter((id): id is string => Boolean(id)))
        );
        const siblingAddressesMap = new Map<
          string,
          { city?: string | null; country_code?: string | null; formatted_english?: string | null; formatted_local?: string | null }
        >();
        const chunkSize = 200;
        for (let i = 0; i < venueAddressIds.length; i += chunkSize) {
          const chunk = venueAddressIds.slice(i, i + chunkSize);
          const { data: addrRows, error: addrErr } = await supabase
            .from("addresses")
            .select("id, city, country_code, formatted_english, formatted_local")
            .in("id", chunk);
          if (addrErr) {
            throw new Error(addrErr.message || "Failed to query sibling venue addresses");
          }
          for (const a of addrRows || []) {
            siblingAddressesMap.set(a.id, a);
          }
        }

        for (const candVenue of candidateVenues) {
          const addr = candVenue.address_id ? siblingAddressesMap.get(candVenue.address_id) : undefined;
          const addrCity = addr?.city || "Unknown";
          const addrCountry = addr?.country_code ? resolveCanonicalCountryName(addr.country_code) : "Unknown";
          const candMeta = resolveMatchedPlaceMetadata({
            venue: candVenue.name,
            city: addrCity === "Unknown" ? null : addrCity,
            country: addrCountry === "Unknown" ? null : addrCountry,
          });
          const candIsMobile =
            typeof candVenue.is_mobile_vessel === "boolean"
              ? candVenue.is_mobile_vessel
              : Boolean(candMeta?.isMobileVessel);
          const candCanonicalVenueNorm = ((candMeta?.canonicalVenue) || candVenue.name || "").trim().toLowerCase();

          if (targetMobileCanonicalNorm) {
            if (candIsMobile && candCanonicalVenueNorm === targetMobileCanonicalNorm && candVenue.id) {
              targetVenueIds.add(candVenue.id);
            }
            continue;
          }

          const candCountryName = resolveCanonicalCountryName(
            addrCountry !== "Unknown" ? addrCountry : candMeta?.country || addrCountry
          );
          const candCityName = canonicalizeHierarchyCityName(
            addrCity !== "Unknown" ? addrCity : candMeta?.city || addrCity
          );
          const candCityKey = buildHierarchyCityKey(candCountryName, candCityName);
          const addrStreet = (addr?.formatted_english || "").trim() || (addr?.formatted_local || "").trim();
          const candRawStreet = candIsMobile ? "" : (addrStreet || candMeta?.streetAddress || "");
          const candStreet = candRawStreet ? sanitizePlaceSlug(candRawStreet) : "";
          const candDedupKey = ((candMeta?.canonicalVenue || !candStreet)
            ? `${candCityKey}::${candCanonicalVenueNorm}`
            : `${candCityKey}::${candCanonicalVenueNorm}::${candStreet}`) + (candIsMobile ? "::mobile" : "::stationary");

          if (
            targetCityKeyForSibling &&
            candCityKey === targetCityKeyForSibling &&
            candCanonicalVenueNorm === targetCanonicalVenueNorm
          ) {
            siblingPhysicalKeysInCity.add(candDedupKey);
          }

          if (candDedupKey === targetMergedDedupKey && candVenue.id) {
            targetVenueIds.add(candVenue.id);
            if (candVenue.address_id && !candIsMobile) {
              targetVenueAddressIds.add(candVenue.address_id);
            }
          }
        }
      }
    }

    for (const pId of targetPlaceIds) {
      await fetchEventsByFilter(`place:${pId}`, { placeId: pId });
    }
    for (const vId of targetVenueIds) {
      await fetchEventsByFilter(`venue:${vId}`, { venueId: vId });
    }

    // Include events matched to this venue by resolved address or unique city/name membership, matching the venue card
    if (
      targetMergedDedupKey &&
      !targetMobileCanonicalNorm &&
      targetCanonicalVenueNorm
    ) {
      const isUniqueVenueInCity = siblingPhysicalKeysInCity.size <= 1;
      const matchesTargetVenueMembership = (evt: EventRecord): boolean => {
        if (!evt.venueName) return false;
        if (place?.city && place.city !== "Unknown" && !isSameHierarchyCity(evt.city, place.city)) {
          return false;
        }
        if (place?.country && place.country !== "Unknown") {
          const evtCountry = resolveCanonicalCountryName(evt.country).toLowerCase();
          const targetCountry = resolveCanonicalCountryName(place.country).toLowerCase();
          if (evtCountry !== "unknown" && targetCountry !== "unknown" && evtCountry !== targetCountry) {
            return false;
          }
        }
        const evtMeta = resolveMatchedPlaceMetadata({
          venue: evt.venueName,
          city: evt.city,
          country: evt.country,
        });
        const evtCanonNorm = ((evtMeta?.canonicalVenue) || evt.venueName).trim().toLowerCase();
        if (evtCanonNorm !== targetCanonicalVenueNorm) return false;
        if (
          place?.streetAddress &&
          evt.address &&
          !matchesStreetAddressIdentity(evt.address, place.streetAddress, [place.city, place.country])
        ) {
          return false;
        }
        return true;
      };

      if (targetVenueAddressIds.size > 0) {
        const venAddrIds = Array.from(targetVenueAddressIds);
        await fetchEventsByFilter(
          `venue-addresses:${venAddrIds.join(",")}`,
          { addressIds: venAddrIds },
          matchesTargetVenueMembership
        );
      }
      if (place.streetAddress) {
        await fetchEventsByFilter(
          `venue-legacy-addr:${place.country || ""}::${place.city || ""}::${place.streetAddress}`,
          {
            legacyAddressQuery: {
              streetAddress: place.streetAddress,
              city: place.city,
              country: place.country,
            },
          },
          matchesTargetVenueMembership
        );
      }
      if (
        isUniqueVenueInCity &&
        place.city &&
        place.city !== "Unknown" &&
        place.country &&
        place.country !== "Unknown"
      ) {
        await fetchEventsByFilter(
          `venue-name-city:${place.country}::${place.city}::${targetCanonicalVenueNorm}`,
          {
            city: place.city,
            country: place.country,
          },
          matchesTargetVenueMembership
        );
      }
    }

    if (targetAddressIds.size > 0) {
      const addrIdsList = Array.from(targetAddressIds);
      await fetchEventsByFilter(`addresses:${addrIdsList.join(",")}`, { addressIds: addrIdsList });
    }
    if (targetLegacyAddress) {
      await fetchEventsByFilter(
        `legacy-addr:${targetLegacyAddress.country || ""}::${targetLegacyAddress.city || ""}::${targetLegacyAddress.streetAddress}`,
        { legacyAddressQuery: targetLegacyAddress }
      );
    }
    if (targetAddressLinkedVenueIds.size > 0 || targetAddressLinkedPlaceIds.size > 0) {
      const hasNoConflictingAddressOverride = (evt: EventRecord): boolean => {
        if (evt.addressId) {
          return targetAddressIds.has(evt.addressId);
        }
        if (
          evt.address &&
          place?.streetAddress &&
          !matchesStreetAddressIdentity(evt.address, place.streetAddress, [place.city, place.country])
        ) {
          return false;
        }
        return true;
      };
      for (const lvId of targetAddressLinkedVenueIds) {
        await fetchEventsByFilter(
          `addr-linked-venue:${lvId}`,
          { venueId: lvId },
          hasNoConflictingAddressOverride
        );
      }
      for (const lpId of targetAddressLinkedPlaceIds) {
        await fetchEventsByFilter(
          `addr-linked-place:${lpId}`,
          { placeId: lpId },
          hasNoConflictingAddressOverride
        );
      }
    }
    if (targetAddressFallbackEventIds.size > 0) {
      const missingAddrIds = Array.from(targetAddressFallbackEventIds).filter((id) => !eventIdsSeen.has(id));
      if (missingAddrIds.length > 0) {
        const hydrated = await getEventsByIds(missingAddrIds, supabase);
        for (const evt of hydrated) {
          if (!eventIdsSeen.has(evt.id)) {
            eventIdsSeen.add(evt.id);
            allEvents.push(evt);
          }
        }
      }
    }
    for (const loc of targetHierarchyLocations) {
      if (loc.resolvedEventIdSet !== undefined) {
        const resolvedIds = Array.from(loc.resolvedEventIdSet).filter((id) => !eventIdsSeen.has(id));
        if (resolvedIds.length > 0) {
          const hydrated = await getEventsByIds(resolvedIds, supabase);
          for (const evt of hydrated) {
            if (!eventIdsSeen.has(evt.id)) {
              eventIdsSeen.add(evt.id);
              allEvents.push(evt);
            }
          }
        }
        continue;
      }
      await fetchEventsByFilter(
        loc.key,
        loc.city ? { country: loc.country, city: loc.city } : { country: loc.country }
      );
      if (loc.fallbackEventIds && loc.fallbackEventIds.length > 0) {
        const missingLocIds = loc.fallbackEventIds.filter((id) => !eventIdsSeen.has(id));
        if (missingLocIds.length > 0) {
          const hydrated = await getEventsByIds(missingLocIds, supabase);
          for (const evt of hydrated) {
            if (!eventIdsSeen.has(evt.id)) {
              eventIdsSeen.add(evt.id);
              allEvents.push(evt);
            }
          }
        }
      }
    }

    sortDossierEvents(allEvents);

    return {
      data: {
        place,
        events: allEvents,
      },
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: err instanceof Error ? err.message : "Failed to load place",
    };
  }
}
