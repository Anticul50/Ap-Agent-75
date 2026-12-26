/**
 * Modul comun Google Maps Platform pentru panoul vizual și acțiunile Aura (vreme, rute, locuri).
 * Include limita zilnică de 50 de apeluri din conversație.
 */

export const MAPS_ATTRIBUTION_ID = "gmp_mcp_codeassist_v1_aistudio";
export const MAPS_DEFAULT_CENTER = { lat: 44.4268, lng: 26.1025 }; // București
export const MAPS_CONVERSATION_DAILY_LIMIT = 50;
const MAPS_QUOTA_STORAGE_KEY = "ap_maps_conv_quota_v1";

export type TravelModeOption = "DRIVING" | "WALKING" | "TRANSIT";

export interface LatLngPoint {
  lat: number;
  lng: number;
}

export interface SelectedPlaceInfo {
  id: string;
  name: string;
  address: string;
  location: LatLngPoint;
  rating?: number;
  userRatingCount?: number;
  googleMapsUri?: string;
}

export interface RouteSummary {
  distanceMeters: number;
  durationMillis: number;
  origin?: string;
  destination?: string;
  travelMode?: TravelModeOption;
}

export interface WeatherSummary {
  tempC?: number;
  feelsLikeC?: number;
  humidity?: number;
  description?: string;
  windKmh?: number;
  uvIndex?: number;
}

export interface AirQualitySummary {
  aqi?: number;
  displayName?: string;
  category?: string;
  dominantPollutant?: string;
}

export interface PollenEntry {
  code: string;
  displayName: string;
  value?: number;
  category?: string;
  inSeason?: boolean;
}

export interface TimeZoneSummary {
  timeZoneId: string;
  timeZoneName: string;
  rawOffsetHours: number;
  dstOffsetHours: number;
  localTimeFormatted: string;
}

export interface AddressValidationSummary {
  formattedAddress: string;
  granularity: string;
  addressComplete: boolean;
  hasUnconfirmed: boolean;
  propertyType: string;
  plusCode?: string;
  placeId?: string;
  location?: LatLngPoint;
}

export interface SolarSummary {
  imageryQuality?: string;
  maxPanels?: number;
  maxAreaM2?: number;
  roofAreaM2?: number;
  sunshineHoursYear?: number;
  panelWatts?: number;
  maxYearlyKwh?: number;
  carbonOffsetKgPerMwh?: number;
}

let inMemoryQuotaRecord: { date: string; count: number } | null = null;

function todayLocalKey(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

function readQuotaRecord(dateKey: string): { date: string; count: number } {
  try {
    if (typeof localStorage !== "undefined") {
      const raw = localStorage.getItem(MAPS_QUOTA_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.date === dateKey && typeof parsed?.count === "number" && parsed.count >= 0) {
          return { date: dateKey, count: Math.floor(parsed.count) };
        }
      }
      return { date: dateKey, count: 0 };
    }
  } catch {
    /* fallback in-memory */
  }
  if (inMemoryQuotaRecord && inMemoryQuotaRecord.date === dateKey) {
    return inMemoryQuotaRecord;
  }
  return { date: dateKey, count: 0 };
}

function writeQuotaRecord(rec: { date: string; count: number }): void {
  inMemoryQuotaRecord = rec;
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(MAPS_QUOTA_STORAGE_KEY, JSON.stringify(rec));
    }
  } catch {
    /* ignore storage limits */
  }
}

export function resetMapsConversationQuotaForTest(): void {
  inMemoryQuotaRecord = null;
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.removeItem(MAPS_QUOTA_STORAGE_KEY);
    }
  } catch {
    /* ignore */
  }
}

export function getMapsConversationQuotaStatus(dateKey = todayLocalKey()): {
  date: string;
  used: number;
  remaining: number;
  limit: number;
} {
  const rec = readQuotaRecord(dateKey);
  return {
    date: rec.date,
    used: rec.count,
    remaining: Math.max(0, MAPS_CONVERSATION_DAILY_LIMIT - rec.count),
    limit: MAPS_CONVERSATION_DAILY_LIMIT,
  };
}

export function consumeMapsConversationCall(dateKey = todayLocalKey()): {
  allowed: boolean;
  date: string;
  used: number;
  remaining: number;
  limit: number;
} {
  const rec = readQuotaRecord(dateKey);
  if (rec.count >= MAPS_CONVERSATION_DAILY_LIMIT) {
    return {
      allowed: false,
      date: rec.date,
      used: rec.count,
      remaining: 0,
      limit: MAPS_CONVERSATION_DAILY_LIMIT,
    };
  }
  const next = { date: rec.date, count: rec.count + 1 };
  writeQuotaRecord(next);
  return {
    allowed: true,
    date: next.date,
    used: next.count,
    remaining: Math.max(0, MAPS_CONVERSATION_DAILY_LIMIT - next.count),
    limit: MAPS_CONVERSATION_DAILY_LIMIT,
  };
}

export function getMapsApiKey(override?: string): string {
  if (typeof override === "string" && override.trim()) return override.trim();
  try {
    const viteKey = (import.meta as any)?.env?.VITE_GOOGLE_MAPS_API_KEY;
    if (typeof viteKey === "string" && viteKey.trim()) return viteKey.trim();
  } catch {
    /* import.meta.env indisponibil */
  }
  try {
    if (typeof process !== "undefined" && process.env) {
      const envKey = process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY;
      if (typeof envKey === "string" && envKey.trim()) return envKey.trim();
    }
  } catch {
    /* ignore */
  }
  return "";
}

export function dispatchQuotaExceeded(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("gmp-quota-exceeded"));
  }
}

export function isQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /RESOURCE_EXHAUSTED|OVER_QUERY_LIMIT|OverQuotaMapError|QuotaExceededError|\b429\b/i.test(msg);
}

export function checkRestQuota(status: number, bodyText: string): boolean {
  if (status === 429) {
    dispatchQuotaExceeded();
    return true;
  }
  if (/RESOURCE_EXHAUSTED|OVER_QUERY_LIMIT/i.test(bodyText)) {
    dispatchQuotaExceeded();
    return true;
  }
  return false;
}

export function formatDurationRo(millis: number): string {
  const totalMin = Math.max(1, Math.round(millis / 60000));
  if (totalMin < 60) return `${totalMin} min`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

function explainMapsRestError(serviceName: string, status: number, rawBody: string): string {
  if (status === 401 || status === 403) {
    if (/API_KEY_INVALID|key.*invalid/i.test(rawBody)) {
      return `Cheia Google Maps API este invalidă pentru ${serviceName}.`;
    }
    if (/has not been used|is disabled|SERVICE_DISABLED|accessNotConfigured/i.test(rawBody)) {
      return `Serviciul Google Maps (${serviceName}) nu este activat în Google Cloud.`;
    }
    return `Lipsește permisiunea pentru Google Maps (${serviceName}) pe cheia curentă (HTTP ${status}).`;
  }
  if (status === 429) {
    return `Cota Google Maps pentru ${serviceName} a fost depășită (HTTP 429).`;
  }
  let detail = "";
  try {
    const parsed = JSON.parse(rawBody);
    detail = parsed?.error?.message || "";
  } catch {
    /* ignore */
  }
  return `${serviceName} indisponibil (HTTP ${status}${detail ? `: ${detail}` : ""}).`;
}

function requireMapsKey(apiKey?: string): string {
  const key = getMapsApiKey(apiKey);
  if (!key) {
    throw new Error("Lipsește cheia Google Maps API (VITE_GOOGLE_MAPS_API_KEY).");
  }
  return key;
}

export async function searchMapsPlaces(
  apiKey: string,
  query: string,
  maxResults = 5
): Promise<SelectedPlaceInfo[]> {
  const key = requireMapsKey(apiKey);
  const trimmed = query.trim();
  if (!trimmed) {
    throw new Error("Specifică numele sau adresa locului de căutat.");
  }

  const r = await fetch("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": key,
      "X-Goog-Maps-Solution-ID": MAPS_ATTRIBUTION_ID,
      "X-Goog-FieldMask":
        "places.id,places.displayName,places.formattedAddress,places.location,places.rating,places.userRatingCount,places.googleMapsUri",
    },
    body: JSON.stringify({
      textQuery: trimmed,
      languageCode: "ro",
      regionCode: "RO",
      pageSize: Math.max(1, Math.min(10, maxResults)),
    }),
    signal: AbortSignal.timeout(10000),
  });

  if (!r.ok) {
    const t = await r.text().catch(() => "");
    checkRestQuota(r.status, t);
    throw new Error(explainMapsRestError("Places API", r.status, t));
  }

  const data = (await r.json()) as { places?: any[] };
  return (data?.places || [])
    .filter((p) => typeof p?.location?.latitude === "number" && typeof p?.location?.longitude === "number")
    .map((p) => ({
      id: String(p.id || String(Date.now())),
      name: String(p.displayName?.text || p.formattedAddress || "Locație"),
      address: String(p.formattedAddress || ""),
      location: {
        lat: Number(p.location.latitude),
        lng: Number(p.location.longitude),
      },
      rating: typeof p.rating === "number" ? p.rating : undefined,
      userRatingCount: typeof p.userRatingCount === "number" ? p.userRatingCount : undefined,
      googleMapsUri: typeof p.googleMapsUri === "string" ? p.googleMapsUri : undefined,
    }));
}

function parseRouteDurationMillis(rawDuration?: string): number {
  if (!rawDuration) return 0;
  const m = String(rawDuration).match(/^(\d+(?:\.\d+)?)s$/i);
  if (!m) return 0;
  return Math.round(Number(m[1]) * 1000);
}

function toRoutesApiMode(mode: TravelModeOption): "DRIVE" | "WALK" | "TRANSIT" {
  if (mode === "WALKING") return "WALK";
  if (mode === "TRANSIT") return "TRANSIT";
  return "DRIVE";
}

function encodeRouteWaypoint(endpoint: string | LatLngPoint): Record<string, any> {
  if (typeof endpoint !== "string") {
    return {
      location: {
        latLng: { latitude: endpoint.lat, longitude: endpoint.lng },
      },
    };
  }
  const coords = endpoint.trim().match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
  if (coords) {
    return {
      location: {
        latLng: { latitude: Number(coords[1]), longitude: Number(coords[2]) },
      },
    };
  }
  return { address: endpoint.trim() };
}

export async function computeMapsRoute(
  apiKey: string,
  input: {
    origin: string | LatLngPoint;
    destination: string | LatLngPoint;
    travelMode?: TravelModeOption;
  }
): Promise<RouteSummary> {
  const key = requireMapsKey(apiKey);
  const travelMode = input.travelMode || "DRIVING";
  const originStr =
    typeof input.origin === "string" ? input.origin.trim() : `${input.origin.lat},${input.origin.lng}`;
  const destStr =
    typeof input.destination === "string"
      ? input.destination.trim()
      : `${input.destination.lat},${input.destination.lng}`;

  if (!originStr || !destStr) {
    throw new Error("Pentru rută îmi trebuie punctul de plecare și destinația.");
  }

  const r = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": key,
      "X-Goog-Maps-Solution-ID": MAPS_ATTRIBUTION_ID,
      "X-Goog-FieldMask": "routes.distanceMeters,routes.duration",
    },
    body: JSON.stringify({
      origin: encodeRouteWaypoint(input.origin),
      destination: encodeRouteWaypoint(input.destination),
      travelMode: toRoutesApiMode(travelMode),
      languageCode: "ro",
      units: "METRIC",
    }),
    signal: AbortSignal.timeout(10000),
  });

  if (!r.ok) {
    const t = await r.text().catch(() => "");
    checkRestQuota(r.status, t);
    throw new Error(explainMapsRestError("Routes API", r.status, t));
  }

  const data = (await r.json()) as { routes?: any[] };
  const primary = data?.routes?.[0];
  if (!primary) {
    throw new Error("Nu a fost găsit niciun traseu între aceste puncte.");
  }

  return {
    distanceMeters: Number(primary.distanceMeters || 0),
    durationMillis: parseRouteDurationMillis(primary.duration),
    origin: originStr,
    destination: destStr,
    travelMode,
  };
}

export async function fetchWeatherAtLocation(
  apiKey: string,
  target: LatLngPoint
): Promise<WeatherSummary> {
  const key = requireMapsKey(apiKey);
  const url = new URL("https://weather.googleapis.com/v1/currentConditions:lookup");
  url.searchParams.set("key", key);
  url.searchParams.set("location.latitude", String(target.lat));
  url.searchParams.set("location.longitude", String(target.lng));
  url.searchParams.set("unitsSystem", "METRIC");

  const r = await fetch(url.toString(), {
    headers: { "X-Goog-Maps-Solution-ID": MAPS_ATTRIBUTION_ID },
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) {
    const t = await r.text().catch(() => "");
    checkRestQuota(r.status, t);
    throw new Error(explainMapsRestError("Weather API", r.status, t));
  }
  const d = (await r.json()) as any;
  return {
    tempC: d?.temperature?.degrees,
    feelsLikeC: d?.feelsLikeTemperature?.degrees,
    humidity: d?.relativeHumidity,
    description: d?.weatherCondition?.description?.text,
    windKmh: d?.wind?.speed?.value,
    uvIndex: d?.uvIndex,
  };
}

export async function fetchWeatherForQuery(
  apiKey: string,
  locationQuery?: string
): Promise<{ placeName: string; location: LatLngPoint; weather: WeatherSummary }> {
  const key = requireMapsKey(apiKey);
  const q = (locationQuery || "").trim();
  let target: LatLngPoint = MAPS_DEFAULT_CENTER;
  let placeName = "București";

  if (q) {
    const coordMatch = q.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
    if (coordMatch) {
      target = { lat: Number(coordMatch[1]), lng: Number(coordMatch[2]) };
      placeName = q;
    } else {
      const places = await searchMapsPlaces(key, q, 1);
      if (places.length === 0) {
        throw new Error(`Nu am găsit localitatea „${q}” în Google Maps.`);
      }
      target = places[0]!.location;
      placeName = places[0]!.address || places[0]!.name || q;
    }
  }

  const weather = await fetchWeatherAtLocation(key, target);
  return { placeName, location: target, weather };
}

export async function fetchAirQualityAtLocation(
  apiKey: string,
  target: LatLngPoint
): Promise<AirQualitySummary | null> {
  const key = requireMapsKey(apiKey);
  const r = await fetch(
    `https://airquality.googleapis.com/v1/currentConditions:lookup?key=${encodeURIComponent(key)}`,
    {
      method: "POST",
      headers: {
        "X-Goog-Maps-Solution-ID": MAPS_ATTRIBUTION_ID,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        universalAqi: true,
        location: { latitude: target.lat, longitude: target.lng },
        languageCode: "ro",
      }),
      signal: AbortSignal.timeout(10000),
    }
  );
  if (!r.ok) {
    const t = await r.text().catch(() => "");
    checkRestQuota(r.status, t);
    throw new Error(explainMapsRestError("Air Quality API", r.status, t));
  }
  const d = (await r.json()) as any;
  const idx = d?.indexes?.[0];
  if (!idx) return null;
  return {
    aqi: idx.aqi,
    displayName: idx.displayName,
    category: idx.category,
    dominantPollutant: idx.dominantPollutant,
  };
}

export async function fetchPollenAtLocation(
  apiKey: string,
  target: LatLngPoint
): Promise<PollenEntry[]> {
  const key = requireMapsKey(apiKey);
  const url = new URL("https://pollen.googleapis.com/v1/forecast:lookup");
  url.searchParams.set("key", key);
  url.searchParams.set("location.latitude", String(target.lat));
  url.searchParams.set("location.longitude", String(target.lng));
  url.searchParams.set("days", "1");
  url.searchParams.set("plantsDescription", "false");
  url.searchParams.set("languageCode", "ro");

  const r = await fetch(url.toString(), {
    headers: { "X-Goog-Maps-Solution-ID": MAPS_ATTRIBUTION_ID },
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) {
    const t = await r.text().catch(() => "");
    checkRestQuota(r.status, t);
    throw new Error(explainMapsRestError("Pollen API", r.status, t));
  }
  const d = (await r.json()) as any;
  return (d?.dailyInfo?.[0]?.pollenTypeInfo || []).map((item: any) => ({
    code: String(item.code || ""),
    displayName: String(item.displayName || item.code || ""),
    value: item.indexInfo?.value,
    category: item.indexInfo?.category,
    inSeason: item.inSeason,
  }));
}

export async function fetchTimeZoneAtLocation(
  apiKey: string,
  target: LatLngPoint
): Promise<TimeZoneSummary> {
  const key = requireMapsKey(apiKey);
  const ts = Math.floor(Date.now() / 1000);
  const url = new URL("https://maps.googleapis.com/maps/api/timezone/json");
  url.searchParams.set("location", `${target.lat},${target.lng}`);
  url.searchParams.set("timestamp", String(ts));
  url.searchParams.set("language", "ro");
  url.searchParams.set("solution_id", MAPS_ATTRIBUTION_ID);
  url.searchParams.set("key", key);

  const r = await fetch(url.toString(), { signal: AbortSignal.timeout(10000) });
  if (!r.ok) {
    const t = await r.text().catch(() => "");
    checkRestQuota(r.status, t);
    throw new Error(explainMapsRestError("Time Zone API", r.status, t));
  }
  const d = (await r.json()) as {
    status?: string;
    timeZoneId?: string;
    timeZoneName?: string;
    rawOffset?: number;
    dstOffset?: number;
    errorMessage?: string;
  };
  if (d.status === "OVER_QUERY_LIMIT" || d.status === "OVER_DAILY_LIMIT") {
    dispatchQuotaExceeded();
    throw new Error("Time Zone API: cotă depășită.");
  }
  if (d.status !== "OK") {
    throw new Error(`Time Zone API: ${d.errorMessage || d.status || "indisponibil"}.`);
  }
  const rawOffset = Number(d.rawOffset || 0);
  const dstOffset = Number(d.dstOffset || 0);
  const localDate = new Date((ts + rawOffset + dstOffset) * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  const localTimeFormatted = `${p(localDate.getUTCDate())}.${p(localDate.getUTCMonth() + 1)}.${localDate.getUTCFullYear()} ${p(localDate.getUTCHours())}:${p(localDate.getUTCMinutes())}`;
  return {
    timeZoneId: d.timeZoneId || "",
    timeZoneName: d.timeZoneName || "",
    rawOffsetHours: rawOffset / 3600,
    dstOffsetHours: dstOffset / 3600,
    localTimeFormatted,
  };
}

export async function fetchSolarAtLocation(
  apiKey: string,
  target: LatLngPoint
): Promise<SolarSummary> {
  const key = requireMapsKey(apiKey);
  const url = new URL("https://solar.googleapis.com/v1/buildingInsights:findClosest");
  url.searchParams.set("location.latitude", target.lat.toFixed(5));
  url.searchParams.set("location.longitude", target.lng.toFixed(5));
  url.searchParams.set("requiredQuality", "BASE");
  url.searchParams.set("key", key);

  const r = await fetch(url.toString(), {
    headers: { "X-Goog-Maps-Solution-ID": MAPS_ATTRIBUTION_ID },
    signal: AbortSignal.timeout(10000),
  });
  if (r.status === 404) {
    throw new Error("Solar API: nu există date de acoperiș pentru aceste coordonate (404).");
  }
  if (!r.ok) {
    const t = await r.text().catch(() => "");
    checkRestQuota(r.status, t);
    throw new Error(explainMapsRestError("Solar API", r.status, t));
  }
  const d = (await r.json()) as any;
  const sp = d?.solarPotential;
  const configs: Array<{ yearlyEnergyDcKwh?: number }> = Array.isArray(sp?.solarPanelConfigs)
    ? sp.solarPanelConfigs
    : [];
  const maxYearlyKwh = configs.reduce(
    (best, c) =>
      typeof c.yearlyEnergyDcKwh === "number" && c.yearlyEnergyDcKwh > best ? c.yearlyEnergyDcKwh : best,
    0
  );
  return {
    imageryQuality: d?.imageryQuality,
    maxPanels: sp?.maxArrayPanelsCount,
    maxAreaM2: sp?.maxArrayAreaMeters2,
    roofAreaM2: sp?.wholeRoofStats?.areaMeters2,
    sunshineHoursYear: sp?.maxSunshineHoursPerYear,
    panelWatts: sp?.panelCapacityWatts,
    maxYearlyKwh: maxYearlyKwh > 0 ? maxYearlyKwh : undefined,
    carbonOffsetKgPerMwh: sp?.carbonOffsetFactorKgPerMwh,
  };
}

export async function validatePostalAddress(
  apiKey: string,
  line: string,
  regionCode = "RO"
): Promise<AddressValidationSummary> {
  const key = requireMapsKey(apiKey);
  const r = await fetch(
    `https://addressvalidation.googleapis.com/v1:validateAddress?key=${encodeURIComponent(key)}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Maps-Solution-ID": MAPS_ATTRIBUTION_ID,
      },
      body: JSON.stringify({
        address: {
          regionCode,
          addressLines: [line],
        },
      }),
      signal: AbortSignal.timeout(10000),
    }
  );
  if (!r.ok) {
    const t = await r.text().catch(() => "");
    checkRestQuota(r.status, t);
    throw new Error(explainMapsRestError("Address Validation API", r.status, t));
  }
  const d = (await r.json()) as any;
  const res = d?.result;
  if (!res?.address) {
    throw new Error("Nu am primit un verdict de validare pentru această adresă.");
  }
  const meta = res.metadata || {};
  const propertyType = meta.business
    ? "Comercială / firmă"
    : meta.residential
      ? "Rezidențială"
      : meta.poBox
        ? "Căsuță poștală"
        : "Nespecificat";
  const loc = res.geocode?.location;
  return {
    formattedAddress: res.address.formattedAddress || line,
    granularity: res.verdict?.validationGranularity || "UNSPECIFIED",
    addressComplete: Boolean(res.verdict?.addressComplete),
    hasUnconfirmed: Boolean(res.verdict?.hasUnconfirmedComponents),
    propertyType,
    plusCode: res.geocode?.plusCode?.globalCode,
    placeId: res.geocode?.placeId,
    location:
      typeof loc?.latitude === "number" && typeof loc?.longitude === "number"
        ? { lat: loc.latitude, lng: loc.longitude }
        : undefined,
  };
}
