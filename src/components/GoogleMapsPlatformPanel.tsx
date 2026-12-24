import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from "@vis.gl/react-google-maps";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  CloudSun,
  ExternalLink,
  Flower2,
  Loader2,
  LocateFixed,
  MapPin,
  Navigation,
  RefreshCw,
  Search,
  Sun,
  Wind,
  X,
} from "lucide-react";

const ATTRIBUTION_ID = "gmp_mcp_codeassist_v1_aistudio";
const DEFAULT_CENTER: google.maps.LatLngLiteral = { lat: 44.4268, lng: 26.1025 }; // București

type TravelModeOption = "DRIVING" | "WALKING" | "TRANSIT";

interface SelectedPlaceInfo {
  id: string;
  name: string;
  address: string;
  location: google.maps.LatLngLiteral;
  rating?: number;
  userRatingCount?: number;
  googleMapsUri?: string;
}

interface RouteSummary {
  distanceMeters: number;
  durationMillis: number;
}

interface WeatherSummary {
  tempC?: number;
  feelsLikeC?: number;
  humidity?: number;
  description?: string;
  windKmh?: number;
  uvIndex?: number;
}

interface AirQualitySummary {
  aqi?: number;
  displayName?: string;
  category?: string;
  dominantPollutant?: string;
}

interface PollenEntry {
  code: string;
  displayName: string;
  value?: number;
  category?: string;
  inSeason?: boolean;
}

interface TimeZoneSummary {
  timeZoneId: string;
  timeZoneName: string;
  rawOffsetHours: number;
  dstOffsetHours: number;
  localTimeFormatted: string;
}

interface AddressValidationSummary {
  formattedAddress: string;
  granularity: string;
  addressComplete: boolean;
  hasUnconfirmed: boolean;
  propertyType: string;
  plusCode?: string;
  placeId?: string;
  location?: google.maps.LatLngLiteral;
}

interface SolarSummary {
  imageryQuality?: string;
  maxPanels?: number;
  maxAreaM2?: number;
  roofAreaM2?: number;
  sunshineHoursYear?: number;
  panelWatts?: number;
  maxYearlyKwh?: number;
  carbonOffsetKgPerMwh?: number;
}

function dispatchQuotaExceeded() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("gmp-quota-exceeded"));
  }
}

function isQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /RESOURCE_EXHAUSTED|OVER_QUERY_LIMIT|OverQuotaMapError|QuotaExceededError|\b429\b/i.test(msg);
}

function checkRestQuota(status: number, bodyText: string): boolean {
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

function formatDurationRo(millis: number): string {
  const totalMin = Math.max(1, Math.round(millis / 60000));
  if (totalMin < 60) return `${totalMin} min`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

function serializeEndpoint(v: string | google.maps.LatLngLiteral | null): string {
  if (!v) return "";
  if (typeof v === "string") return v.trim();
  return `${v.lat},${v.lng}`;
}

/**
 * Child component inside <GoogleMap> handling modern Places (New) autocomplete
 * with AutocompleteSessionToken + request deduplication (zero legacy APIs).
 */
function PlaceSearchControl({
  onSelectPlace,
}: {
  onSelectPlace: (info: SelectedPlaceInfo) => void;
}) {
  const placesLib = useMapsLibrary("places");
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const onSelectPlaceRef = useRef(onSelectPlace);

  useEffect(() => {
    onSelectPlaceRef.current = onSelectPlace;
  });

  const trimmed = query.trim();

  useEffect(() => {
    if (!placesLib) return;
    if (trimmed.length < 2) {
      lastFetchedKeyRef.current = null;
      setSuggestions([]);
      setError(null);
      setLoading(false);
      return;
    }

    const requestKey = `${trimmed}::${retryCount}`;
    if (lastFetchedKeyRef.current === requestKey) return;

    let cancelled = false;
    let completed = false;

    const timerId = window.setTimeout(() => {
      if (cancelled) return;
      lastFetchedKeyRef.current = requestKey;

      const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new AutocompleteSessionToken();
      }

      setLoading(true);
      setError(null);

      AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmed,
        sessionToken: sessionTokenRef.current,
        language: "ro",
        region: "RO",
      })
        .then((res) => {
          if (cancelled) return;
          completed = true;
          setSuggestions(res.suggestions || []);
          setOpen(true);
          setLoading(false);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          completed = true;
          setSuggestions([]);
          setLoading(false);
          if (isQuotaError(err)) dispatchQuotaExceeded();
          setError(
            err instanceof Error
              ? err.message
              : "Nu am putut căuta sugestii de adrese."
          );
        });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      if (!completed && lastFetchedKeyRef.current === requestKey) {
        lastFetchedKeyRef.current = null;
        setLoading(false);
      }
    };
  }, [placesLib, trimmed, retryCount]);

  const handlePick = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      const prediction = suggestion.placePrediction;
      if (!prediction) return;
      try {
        setLoading(true);
        setError(null);
        const place = prediction.toPlace();
        await place.fetchFields({
          fields: [
            "id",
            "displayName",
            "formattedAddress",
            "location",
            "rating",
            "userRatingCount",
            "googleMapsURI",
          ],
        });
        sessionTokenRef.current = null;
        lastFetchedKeyRef.current = null;
        setOpen(false);
        setSuggestions([]);
        setQuery(place.displayName || place.formattedAddress || "");
        if (place.location) {
          onSelectPlaceRef.current({
            id: place.id || prediction.placeId || String(Date.now()),
            name: place.displayName || "Locație selectată",
            address: place.formattedAddress || "",
            location: {
              lat: place.location.lat(),
              lng: place.location.lng(),
            },
            rating: place.rating ?? undefined,
            userRatingCount: place.userRatingCount ?? undefined,
            googleMapsUri: place.googleMapsURI ?? undefined,
          });
        }
      } catch (err: unknown) {
        if (isQuotaError(err)) dispatchQuotaExceeded();
        setError(
          err instanceof Error
            ? err.message
            : "Nu am putut încărca detaliile locației."
        );
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const retry = () => {
    lastFetchedKeyRef.current = null;
    setError(null);
    setRetryCount((c) => c + 1);
  };

  return (
    <div className="relative">
      <div className="flex items-center gap-2 bg-[#1a1533] border border-purple-900/60 rounded-xl px-3 py-2">
        <Search className="w-4 h-4 text-purple-300 shrink-0" aria-hidden="true" />
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!open) setOpen(true);
          }}
          onFocus={() => {
            if (suggestions.length > 0) setOpen(true);
          }}
          placeholder="Caută o adresă sau un loc (Places API)…"
          aria-label="Caută loc sau adresă în Google Maps"
          className="w-full bg-transparent text-sm text-white placeholder:text-purple-300/55 focus:outline-hidden"
        />
        {loading && <Loader2 className="w-4 h-4 text-purple-300 animate-spin shrink-0" />}
        {query && !loading && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setSuggestions([]);
              setOpen(false);
              setError(null);
              lastFetchedKeyRef.current = null;
            }}
            aria-label="Șterge căutarea"
            className="text-purple-300 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {open && suggestions.length > 0 && (
        <ul
          role="listbox"
          className="absolute z-30 left-0 right-0 mt-1.5 bg-[#1a1533] border border-purple-700/60 rounded-xl shadow-xl overflow-hidden max-h-60 overflow-y-auto"
        >
          {suggestions.map((s, idx) => {
            const p = s.placePrediction;
            if (!p) return null;
            const main = p.mainText?.text || p.text?.text || "";
            const sub = p.secondaryText?.text || "";
            return (
              <li key={p.placeId || idx}>
                <button
                  type="button"
                  onClick={() => void handlePick(s)}
                  className="w-full text-left px-3.5 py-2.5 hover:bg-purple-900/50 border-b border-purple-900/30 last:border-b-0"
                >
                  <span className="block text-sm font-medium text-white">{main}</span>
                  {sub && <span className="block text-xs text-purple-300/80">{sub}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {error && (
        <div className="mt-2 flex items-center justify-between gap-2 text-xs text-rose-300 bg-rose-950/40 border border-rose-500/30 rounded-lg px-3 py-2">
          <span>{error}</span>
          <button
            type="button"
            onClick={retry}
            className="shrink-0 underline hover:text-white"
          >
            Reîncearcă
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * Child component inside <GoogleMap> using the modern Routes library
 * (`routesLib.Route.computeRoutes` + `createPolylines()`).
 * Polylines live strictly in useRef; deps are serialized primitive strings.
 */
function RouteLayer({
  origin,
  destination,
  travelMode,
  requestNonce,
  onResult,
  onError,
  onLoading,
}: {
  origin: string | google.maps.LatLngLiteral | null;
  destination: string | google.maps.LatLngLiteral | null;
  travelMode: TravelModeOption;
  requestNonce: number;
  onResult: (summary: RouteSummary | null) => void;
  onError: (msg: string | null) => void;
  onLoading: (loading: boolean) => void;
}) {
  const map = useMap();
  const routesLib = useMapsLibrary("routes");

  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{
    key: string;
    promise: ReturnType<typeof google.maps.routes.Route.computeRoutes>;
  } | null>(null);

  const originRef = useRef(origin);
  const destinationRef = useRef(destination);
  const onResultRef = useRef(onResult);
  const onErrorRef = useRef(onError);
  const onLoadingRef = useRef(onLoading);

  useEffect(() => {
    originRef.current = origin;
    destinationRef.current = destination;
    onResultRef.current = onResult;
    onErrorRef.current = onError;
    onLoadingRef.current = onLoading;
  });

  const originKey = serializeEndpoint(origin);
  const destinationKey = serializeEndpoint(destination);

  useEffect(() => {
    if (!originKey || !destinationKey || requestNonce === 0) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      if (!originKey || !destinationKey) {
        lastFetchedKeyRef.current = null;
        inFlightRef.current = null;
        onResultRef.current(null);
        onErrorRef.current(null);
        onLoadingRef.current(false);
      }
      return;
    }

    if (!routesLib || !map) return;

    const requestKey = `${originKey}->${destinationKey}:${travelMode}#${requestNonce}`;
    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      onLoadingRef.current(false);
      return;
    }

    let cancelled = false;
    let activePromise: ReturnType<typeof google.maps.routes.Route.computeRoutes>;

    if (inFlightRef.current?.key === requestKey) {
      activePromise = inFlightRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;

      activePromise = routesLib.Route.computeRoutes({
        origin: originRef.current!,
        destination: destinationRef.current!,
        travelMode,
        fields: ["path", "distanceMeters", "durationMillis", "viewport"],
      });
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    onErrorRef.current(null);
    onLoadingRef.current(true);

    activePromise
      .then(({ routes }) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) inFlightRef.current = null;
        lastFetchedKeyRef.current = requestKey;
        onLoadingRef.current(false);

        if (!routes || routes.length === 0) {
          onResultRef.current(null);
          onErrorRef.current("Nu a fost găsit niciun traseu între aceste puncte.");
          return;
        }

        const primary = routes[0];
        const newLines = primary.createPolylines();
        newLines.forEach((poly: google.maps.Polyline) => {
          poly.setOptions({ strokeColor: "#7c3aed", strokeWeight: 5 });
          poly.setMap(map);
        });
        polylinesRef.current = newLines;

        if (primary.viewport) {
          map.fitBounds(primary.viewport);
        }

        onResultRef.current({
          distanceMeters: primary.distanceMeters ?? 0,
          durationMillis: primary.durationMillis ?? 0,
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) inFlightRef.current = null;
        lastFetchedKeyRef.current = requestKey;
        onLoadingRef.current(false);
        onResultRef.current(null);
        if (isQuotaError(err)) dispatchQuotaExceeded();
        onErrorRef.current(
          err instanceof Error
            ? err.message
            : "Nu am putut calcula traseul."
        );
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, originKey, destinationKey, travelMode, requestNonce]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
}

/** Pans the map gently whenever the target coordinates change. */
function CameraPanner({
  target,
}: {
  target: google.maps.LatLngLiteral | null;
}) {
  const map = useMap();
  const lat = target?.lat ?? null;
  const lng = target?.lng ?? null;

  useEffect(() => {
    if (!map || lat == null || lng == null) return;
    map.panTo({ lat, lng });
    if ((map.getZoom() ?? 12) < 14) map.setZoom(14);
  }, [map, lat, lng]);

  return null;
}

function MapsInner({ apiKey }: { apiKey: string }) {
  const [selectedPlace, setSelectedPlace] = useState<SelectedPlaceInfo | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [userLocation, setUserLocation] = useState<google.maps.LatLngLiteral | null>(null);
  const [panTarget, setPanTarget] = useState<google.maps.LatLngLiteral | null>(null);
  const [geoError, setGeoError] = useState<string | null>(null);

  // Route state
  const [originText, setOriginText] = useState("");
  const [destText, setDestText] = useState("");
  const [travelMode, setTravelMode] = useState<TravelModeOption>("DRIVING");
  const [routeOrigin, setRouteOrigin] = useState<string | google.maps.LatLngLiteral | null>(null);
  const [routeDest, setRouteDest] = useState<string | google.maps.LatLngLiteral | null>(null);
  const [routeNonce, setRouteNonce] = useState(0);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [routeSummary, setRouteSummary] = useState<RouteSummary | null>(null);

  // Environmental state (Weather, Air Quality, Pollen)
  const [envLoading, setEnvLoading] = useState(false);
  const [weather, setWeather] = useState<WeatherSummary | null>(null);
  const [airQuality, setAirQuality] = useState<AirQualitySummary | null>(null);
  const [pollen, setPollen] = useState<PollenEntry[] | null>(null);
  const [envErrors, setEnvErrors] = useState<string[]>([]);

  // Time Zone & Solar state (same Maps key)
  const [tzSolarLoading, setTzSolarLoading] = useState(false);
  const [timeZone, setTimeZone] = useState<TimeZoneSummary | null>(null);
  const [solar, setSolar] = useState<SolarSummary | null>(null);
  const [tzSolarNotes, setTzSolarNotes] = useState<string[]>([]);

  // Address Validation state (same Maps key)
  const [valAddressInput, setValAddressInput] = useState("");
  const [valRegion, setValRegion] = useState("RO");
  const [valLoading, setValLoading] = useState(false);
  const [valResult, setValResult] = useState<AddressValidationSummary | null>(null);
  const [valError, setValError] = useState<string | null>(null);

  const handleSelectPlace = useCallback((place: SelectedPlaceInfo) => {
    setSelectedPlace(place);
    setPanTarget(place.location);
    setInfoOpen(true);
    setDestText(place.address || place.name);
  }, []);

  const handleLocateMe = () => {
    setGeoError(null);
    if (!navigator.geolocation) {
      setGeoError("Browserul nu suportă localizarea.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const pt = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserLocation(pt);
        setPanTarget(pt);
        setOriginText(`${pt.lat.toFixed(5)}, ${pt.lng.toFixed(5)}`);
      },
      () => {
        setGeoError("Accesul la locație a fost refuzat sau indisponibil.");
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleComputeRoute = () => {
    const o = originText.trim();
    const d = destText.trim();
    if (!o || !d) {
      setRouteError("Completează atât punctul de plecare, cât și destinația.");
      return;
    }
    setRouteError(null);
    setRouteOrigin(
      userLocation && o === `${userLocation.lat.toFixed(5)}, ${userLocation.lng.toFixed(5)}`
        ? userLocation
        : o
    );
    setRouteDest(
      selectedPlace && (d === selectedPlace.address || d === selectedPlace.name)
        ? selectedPlace.location
        : d
    );
    setRouteNonce((n) => n + 1);
  };

  const handleClearRoute = () => {
    setRouteOrigin(null);
    setRouteDest(null);
    setRouteNonce(0);
    setRouteSummary(null);
    setRouteError(null);
  };

  const handleFetchEnvironment = async () => {
    const target = selectedPlace?.location || userLocation || DEFAULT_CENTER;
    setEnvLoading(true);
    setEnvErrors([]);
    setWeather(null);
    setAirQuality(null);
    setPollen(null);

    const errors: string[] = [];
    const commonHeaders = {
      "X-Goog-Maps-Solution-ID": ATTRIBUTION_ID,
    };

    const weatherPromise = (async () => {
      try {
        const url = new URL("https://weather.googleapis.com/v1/currentConditions:lookup");
        url.searchParams.set("key", apiKey);
        url.searchParams.set("location.latitude", String(target.lat));
        url.searchParams.set("location.longitude", String(target.lng));
        url.searchParams.set("unitsSystem", "METRIC");
        const r = await fetch(url.toString(), {
          headers: commonHeaders,
          signal: AbortSignal.timeout(10000),
        });
        if (!r.ok) {
          const t = await r.text().catch(() => "");
          if (!checkRestQuota(r.status, t)) {
            errors.push(`Weather API indisponibil (HTTP ${r.status}).`);
          }
          return;
        }
        const d = (await r.json()) as any;
        setWeather({
          tempC: d?.temperature?.degrees,
          feelsLikeC: d?.feelsLikeTemperature?.degrees,
          humidity: d?.relativeHumidity,
          description: d?.weatherCondition?.description?.text,
          windKmh: d?.wind?.speed?.value,
          uvIndex: d?.uvIndex,
        });
      } catch {
        errors.push("Weather API nu a răspuns.");
      }
    })();

    const aqPromise = (async () => {
      try {
        const r = await fetch(
          `https://airquality.googleapis.com/v1/currentConditions:lookup?key=${encodeURIComponent(apiKey)}`,
          {
            method: "POST",
            headers: { ...commonHeaders, "Content-Type": "application/json" },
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
          if (!checkRestQuota(r.status, t)) {
            errors.push(`Air Quality API indisponibil (HTTP ${r.status}).`);
          }
          return;
        }
        const d = (await r.json()) as any;
        const idx = d?.indexes?.[0];
        if (idx) {
          setAirQuality({
            aqi: idx.aqi,
            displayName: idx.displayName,
            category: idx.category,
            dominantPollutant: idx.dominantPollutant,
          });
        }
      } catch {
        errors.push("Air Quality API nu a răspuns.");
      }
    })();

    const pollenPromise = (async () => {
      try {
        const url = new URL("https://pollen.googleapis.com/v1/forecast:lookup");
        url.searchParams.set("key", apiKey);
        url.searchParams.set("location.latitude", String(target.lat));
        url.searchParams.set("location.longitude", String(target.lng));
        url.searchParams.set("days", "1");
        url.searchParams.set("plantsDescription", "false");
        url.searchParams.set("languageCode", "ro");
        const r = await fetch(url.toString(), {
          headers: commonHeaders,
          signal: AbortSignal.timeout(10000),
        });
        if (!r.ok) {
          const t = await r.text().catch(() => "");
          if (!checkRestQuota(r.status, t)) {
            errors.push(`Pollen API indisponibil (HTTP ${r.status}).`);
          }
          return;
        }
        const d = (await r.json()) as any;
        const list: PollenEntry[] = (d?.dailyInfo?.[0]?.pollenTypeInfo || []).map(
          (item: any) => ({
            code: String(item.code || ""),
            displayName: String(item.displayName || item.code || ""),
            value: item.indexInfo?.value,
            category: item.indexInfo?.category,
            inSeason: item.inSeason,
          })
        );
        setPollen(list);
      } catch {
        errors.push("Pollen API nu a răspuns.");
      }
    })();

    await Promise.all([weatherPromise, aqPromise, pollenPromise]);
    setEnvErrors(errors);
    setEnvLoading(false);
  };

  const handleFetchTimeZoneAndSolar = async () => {
    const target = selectedPlace?.location || userLocation || DEFAULT_CENTER;
    setTzSolarLoading(true);
    setTzSolarNotes([]);
    setTimeZone(null);
    setSolar(null);

    const notes: string[] = [];

    // 1) Google Maps Time Zone API — simple GET with solution_id query param (no CORS preflight needed)
    const tzPromise = (async () => {
      try {
        const ts = Math.floor(Date.now() / 1000);
        const url = new URL("https://maps.googleapis.com/maps/api/timezone/json");
        url.searchParams.set("location", `${target.lat},${target.lng}`);
        url.searchParams.set("timestamp", String(ts));
        url.searchParams.set("language", "ro");
        url.searchParams.set("solution_id", ATTRIBUTION_ID);
        url.searchParams.set("key", apiKey);

        const r = await fetch(url.toString(), { signal: AbortSignal.timeout(10000) });
        if (!r.ok) {
          const t = await r.text().catch(() => "");
          if (!checkRestQuota(r.status, t)) {
            notes.push(`Time Zone API indisponibil (HTTP ${r.status}).`);
          }
          return;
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
          notes.push("Time Zone API: cotă depășită.");
          return;
        }
        if (d.status !== "OK") {
          notes.push(`Time Zone API: ${d.errorMessage || d.status || "indisponibil"}.`);
          return;
        }
        const rawOffset = Number(d.rawOffset || 0);
        const dstOffset = Number(d.dstOffset || 0);
        const localDate = new Date((ts + rawOffset + dstOffset) * 1000);
        const p = (n: number) => String(n).padStart(2, "0");
        const localTimeFormatted = `${p(localDate.getUTCDate())}.${p(localDate.getUTCMonth() + 1)}.${localDate.getUTCFullYear()} ${p(localDate.getUTCHours())}:${p(localDate.getUTCMinutes())}`;
        setTimeZone({
          timeZoneId: d.timeZoneId || "",
          timeZoneName: d.timeZoneName || "",
          rawOffsetHours: rawOffset / 3600,
          dstOffsetHours: dstOffset / 3600,
          localTimeFormatted,
        });
      } catch {
        notes.push("Time Zone API nu a răspuns.");
      }
    })();

    // 2) Google Maps Solar API (buildingInsights:findClosest, requiredQuality=BASE)
    const solarPromise = (async () => {
      try {
        const url = new URL("https://solar.googleapis.com/v1/buildingInsights:findClosest");
        url.searchParams.set("location.latitude", target.lat.toFixed(5));
        url.searchParams.set("location.longitude", target.lng.toFixed(5));
        url.searchParams.set("requiredQuality", "BASE");
        url.searchParams.set("key", apiKey);

        const r = await fetch(url.toString(), {
          headers: { "X-Goog-Maps-Solution-ID": ATTRIBUTION_ID },
          signal: AbortSignal.timeout(10000),
        });
        if (r.status === 404) {
          notes.push("Solar API: nu există date de acoperiș pentru aceste coordonate (404).");
          return;
        }
        if (!r.ok) {
          const t = await r.text().catch(() => "");
          if (!checkRestQuota(r.status, t)) {
            notes.push(`Solar API indisponibil (HTTP ${r.status}).`);
          }
          return;
        }
        const d = (await r.json()) as any;
        const sp = d?.solarPotential;
        const configs: Array<{ yearlyEnergyDcKwh?: number }> = Array.isArray(sp?.solarPanelConfigs)
          ? sp.solarPanelConfigs
          : [];
        const maxYearlyKwh = configs.reduce(
          (best, c) => (typeof c.yearlyEnergyDcKwh === "number" && c.yearlyEnergyDcKwh > best ? c.yearlyEnergyDcKwh : best),
          0
        );
        setSolar({
          imageryQuality: d?.imageryQuality,
          maxPanels: sp?.maxArrayPanelsCount,
          maxAreaM2: sp?.maxArrayAreaMeters2,
          roofAreaM2: sp?.wholeRoofStats?.areaMeters2,
          sunshineHoursYear: sp?.maxSunshineHoursPerYear,
          panelWatts: sp?.panelCapacityWatts,
          maxYearlyKwh: maxYearlyKwh > 0 ? maxYearlyKwh : undefined,
          carbonOffsetKgPerMwh: sp?.carbonOffsetFactorKgPerMwh,
        });
      } catch {
        notes.push("Solar API nu a răspuns.");
      }
    })();

    await Promise.all([tzPromise, solarPromise]);
    setTzSolarNotes(notes);
    setTzSolarLoading(false);
  };

  const handleValidateAddress = async () => {
    const line = valAddressInput.trim();
    if (line.length < 4) {
      setValError("Introdu o adresă poștală (stradă, număr, oraș).");
      return;
    }
    setValLoading(true);
    setValError(null);
    setValResult(null);
    try {
      const r = await fetch(
        `https://addressvalidation.googleapis.com/v1:validateAddress?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Goog-Maps-Solution-ID": ATTRIBUTION_ID,
          },
          body: JSON.stringify({
            address: {
              regionCode: valRegion,
              addressLines: [line],
            },
          }),
          signal: AbortSignal.timeout(10000),
        }
      );
      if (!r.ok) {
        const t = await r.text().catch(() => "");
        if (!checkRestQuota(r.status, t)) {
          setValError(`Address Validation API a răspuns cu HTTP ${r.status}.`);
        }
        return;
      }
      const d = (await r.json()) as any;
      const res = d?.result;
      if (!res?.address) {
        setValError("Nu am primit un verdict de validare pentru această adresă.");
        return;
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
      setValResult({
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
      });
    } catch {
      setValError("Nu am putut contacta Address Validation API.");
    } finally {
      setValLoading(false);
    }
  };

  const envTargetLabel = selectedPlace?.name || (userLocation ? "Locația ta" : "București (implicit)");

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
        <div className="flex-1">
          <PlaceSearchControl onSelectPlace={handleSelectPlace} />
        </div>
        <button
          type="button"
          onClick={handleLocateMe}
          className="min-h-[42px] px-3.5 py-2 rounded-xl bg-purple-950/70 hover:bg-purple-900/70 border border-purple-700/50 text-xs font-semibold text-purple-100 flex items-center justify-center gap-2 shrink-0"
        >
          <LocateFixed className="w-4 h-4 text-purple-300" aria-hidden="true" />
          <span>Locația mea</span>
        </button>
      </div>

      {geoError && (
        <p className="text-xs text-rose-300 bg-rose-950/40 border border-rose-500/30 rounded-lg px-3 py-2">
          {geoError}
        </p>
      )}

      {/* Explicit container height prevents map collapse (CF2) */}
      <div className="w-full h-[380px] rounded-2xl overflow-hidden border border-purple-800/50 bg-[#0b0914]">
        <GoogleMap
          mapId="DEMO_MAP_ID"
          internalUsageAttributionIds={[ATTRIBUTION_ID]}
          defaultCenter={DEFAULT_CENTER}
          defaultZoom={12}
          gestureHandling="greedy"
          style={{ width: "100%", height: "100%" }}
        >
          <CameraPanner target={panTarget} />

          {userLocation && (
            <AdvancedMarker position={userLocation} title="Locația ta">
              <Pin
                background="#0ea5e9"
                borderColor="#e0f2fe"
                glyphColor="#ffffff"
                glyphText="Tu"
              />
            </AdvancedMarker>
          )}

          {selectedPlace && (
            <AdvancedMarker
              position={selectedPlace.location}
              title={selectedPlace.name}
              onClick={() => setInfoOpen(true)}
            >
              <Pin
                background="#7c3aed"
                borderColor="#ede9fe"
                glyphColor="#ffffff"
              />
            </AdvancedMarker>
          )}

          {selectedPlace && infoOpen && (
            <InfoWindow
              position={selectedPlace.location}
              onCloseClick={() => setInfoOpen(false)}
            >
              <div className="text-slate-900 text-xs max-w-[220px] flex flex-col gap-1">
                <strong className="text-sm">{selectedPlace.name}</strong>
                {selectedPlace.address && <span>{selectedPlace.address}</span>}
                {typeof selectedPlace.rating === "number" && (
                  <span>
                    Evaluare: {selectedPlace.rating.toFixed(1)} / 5
                    {selectedPlace.userRatingCount ? ` (${selectedPlace.userRatingCount})` : ""}
                  </span>
                )}
                {selectedPlace.googleMapsUri && (
                  <a
                    href={selectedPlace.googleMapsUri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-purple-700 font-semibold underline mt-1"
                  >
                    <span>Deschide în Google Maps</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </InfoWindow>
          )}

          <RouteLayer
            origin={routeOrigin}
            destination={routeDest}
            travelMode={travelMode}
            requestNonce={routeNonce}
            onResult={setRouteSummary}
            onError={setRouteError}
            onLoading={setRouteLoading}
          />
        </GoogleMap>
      </div>

      {/* Routes API section */}
      <div className="bg-[#18132d] border border-purple-900/50 rounded-xl p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-purple-200">
            <Navigation className="w-4 h-4 text-purple-400" aria-hidden="true" />
            <span>Calcul traseu (Routes API)</span>
          </div>
          {routeSummary && (
            <button
              type="button"
              onClick={handleClearRoute}
              className="text-xs text-purple-300 hover:text-white underline"
            >
              Șterge traseul
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <input
            type="text"
            value={originText}
            onChange={(e) => setOriginText(e.target.value)}
            placeholder="Plecare (ex. Piața Victoriei, București)"
            aria-label="Punct de plecare"
            className="bg-[#120f24] border border-purple-900/60 rounded-xl px-3 py-2 text-sm text-white placeholder:text-purple-300/50 focus:outline-hidden"
          />
          <input
            type="text"
            value={destText}
            onChange={(e) => setDestText(e.target.value)}
            placeholder="Destinație (ex. Aeroport Otopeni)"
            aria-label="Destinație"
            className="bg-[#120f24] border border-purple-900/60 rounded-xl px-3 py-2 text-sm text-white placeholder:text-purple-300/50 focus:outline-hidden"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5" role="group" aria-label="Mod de deplasare">
            {(
              [
                ["DRIVING", "Mașină"],
                ["WALKING", "Pe jos"],
                ["TRANSIT", "Transport public"],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setTravelMode(mode)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                  travelMode === mode
                    ? "bg-purple-600 text-white border-purple-500"
                    : "bg-[#120f24] text-purple-200 border-purple-900/60 hover:bg-purple-950/60"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={handleComputeRoute}
            disabled={routeLoading}
            className="min-h-[38px] px-4 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center gap-2 disabled:opacity-50"
          >
            {routeLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Calculează traseul</span>
          </button>
        </div>

        {routeError && (
          <p className="text-xs text-rose-300 bg-rose-950/40 border border-rose-500/30 rounded-lg px-3 py-2">
            {routeError}
          </p>
        )}

        {routeSummary && (
          <div className="flex flex-wrap items-center gap-4 text-sm text-white bg-purple-950/40 border border-purple-800/40 rounded-lg px-3.5 py-2.5">
            <span>
              Distanță: <strong>{(routeSummary.distanceMeters / 1000).toFixed(1)} km</strong>
            </span>
            <span>
              Durată estimată: <strong>{formatDurationRo(routeSummary.durationMillis)}</strong>
            </span>
          </div>
        )}
      </div>

      {/* Weather, Air Quality & Pollen */}
      <div className="bg-[#18132d] border border-purple-900/50 rounded-xl p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-purple-200">
              Meteo, calitatea aerului și polen (Google Maps Platform)
            </p>
            <p className="text-xs text-purple-300/75">Punct: {envTargetLabel}</p>
          </div>
          <button
            type="button"
            onClick={() => void handleFetchEnvironment()}
            disabled={envLoading}
            className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-purple-950/70 hover:bg-purple-900/70 border border-purple-700/50 text-xs font-semibold text-purple-100 flex items-center gap-2 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${envLoading ? "animate-spin" : ""}`} />
            <span>Verifică datele</span>
          </button>
        </div>

        {(weather || airQuality || (pollen && pollen.length > 0)) && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {weather && (
              <div className="bg-[#120f24] border border-purple-900/40 rounded-xl p-3 text-xs flex flex-col gap-1">
                <div className="flex items-center gap-1.5 text-purple-300 font-semibold">
                  <CloudSun className="w-4 h-4" aria-hidden="true" />
                  <span>Meteo</span>
                </div>
                {typeof weather.tempC === "number" && (
                  <p className="text-base font-bold text-white">{weather.tempC.toFixed(1)} °C</p>
                )}
                {weather.description && <p className="text-purple-100">{weather.description}</p>}
                <p className="text-purple-300/80">
                  {typeof weather.feelsLikeC === "number" ? `Resimțit ${weather.feelsLikeC.toFixed(1)} °C` : ""}
                  {typeof weather.humidity === "number" ? ` · Umiditate ${weather.humidity}%` : ""}
                  {typeof weather.windKmh === "number" ? ` · Vânt ${weather.windKmh} km/h` : ""}
                </p>
              </div>
            )}

            {airQuality && (
              <div className="bg-[#120f24] border border-purple-900/40 rounded-xl p-3 text-xs flex flex-col gap-1">
                <div className="flex items-center gap-1.5 text-purple-300 font-semibold">
                  <Wind className="w-4 h-4" aria-hidden="true" />
                  <span>Calitatea aerului</span>
                </div>
                {typeof airQuality.aqi === "number" && (
                  <p className="text-base font-bold text-white">AQI {airQuality.aqi}</p>
                )}
                {airQuality.category && <p className="text-purple-100">{airQuality.category}</p>}
                {airQuality.dominantPollutant && (
                  <p className="text-purple-300/80">
                    Poluant dominant: {airQuality.dominantPollutant.toUpperCase()}
                  </p>
                )}
              </div>
            )}

            {pollen && pollen.length > 0 && (
              <div className="bg-[#120f24] border border-purple-900/40 rounded-xl p-3 text-xs flex flex-col gap-1">
                <div className="flex items-center gap-1.5 text-purple-300 font-semibold">
                  <Flower2 className="w-4 h-4" aria-hidden="true" />
                  <span>Polen (azi)</span>
                </div>
                {pollen.map((item) => (
                  <p key={item.code} className="text-purple-100">
                    <span className="font-semibold">{item.displayName}:</span>{" "}
                    {item.category || (item.inSeason === false ? "în afara sezonului" : "indisponibil")}
                    {typeof item.value === "number" ? ` (${item.value}/5)` : ""}
                  </p>
                ))}
              </div>
            )}
          </div>
        )}

        {envErrors.length > 0 && (
          <div className="text-xs text-amber-200 bg-amber-950/40 border border-amber-500/30 rounded-lg px-3 py-2 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="flex flex-col gap-0.5">
              {envErrors.map((e) => (
                <span key={e}>{e}</span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Time Zone & Solar API */}
      <div className="bg-[#18132d] border border-purple-900/50 rounded-xl p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-purple-200">
              Fus orar și potențial solar (Time Zone &amp; Solar API)
            </p>
            <p className="text-xs text-purple-300/75">Punct: {envTargetLabel}</p>
          </div>
          <button
            type="button"
            onClick={() => void handleFetchTimeZoneAndSolar()}
            disabled={tzSolarLoading}
            className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-purple-950/70 hover:bg-purple-900/70 border border-purple-700/50 text-xs font-semibold text-purple-100 flex items-center gap-2 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${tzSolarLoading ? "animate-spin" : ""}`} />
            <span>Verifică fus orar &amp; solar</span>
          </button>
        </div>

        {(timeZone || solar) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {timeZone && (
              <div className="bg-[#120f24] border border-purple-900/40 rounded-xl p-3 text-xs flex flex-col gap-1">
                <div className="flex items-center gap-1.5 text-purple-300 font-semibold">
                  <Clock className="w-4 h-4" aria-hidden="true" />
                  <span>Time Zone API</span>
                </div>
                <p className="text-base font-bold text-white">{timeZone.localTimeFormatted}</p>
                <p className="text-purple-100">{timeZone.timeZoneName}</p>
                <p className="text-purple-300/80">
                  {timeZone.timeZoneId} · UTC{timeZone.rawOffsetHours + timeZone.dstOffsetHours >= 0 ? "+" : ""}
                  {timeZone.rawOffsetHours + timeZone.dstOffsetHours}
                  {timeZone.dstOffsetHours ? " (oră de vară)" : ""}
                </p>
              </div>
            )}

            {solar && (
              <div className="bg-[#120f24] border border-purple-900/40 rounded-xl p-3 text-xs flex flex-col gap-1">
                <div className="flex items-center gap-1.5 text-purple-300 font-semibold">
                  <Sun className="w-4 h-4" aria-hidden="true" />
                  <span>Solar API {solar.imageryQuality ? `(${solar.imageryQuality})` : ""}</span>
                </div>
                {typeof solar.maxPanels === "number" && (
                  <p className="text-base font-bold text-white">Până la {solar.maxPanels} panouri</p>
                )}
                <p className="text-purple-100">
                  {typeof solar.maxYearlyKwh === "number" ? `~${Math.round(solar.maxYearlyKwh)} kWh/an` : ""}
                  {typeof solar.sunshineHoursYear === "number"
                    ? `${typeof solar.maxYearlyKwh === "number" ? " · " : ""}${Math.round(solar.sunshineHoursYear)} ore soare/an`
                    : ""}
                </p>
                <p className="text-purple-300/80">
                  {typeof solar.roofAreaM2 === "number" ? `Acoperiș ${solar.roofAreaM2.toFixed(0)} m²` : ""}
                  {typeof solar.panelWatts === "number" ? ` · Panou ${solar.panelWatts} W` : ""}
                  {typeof solar.carbonOffsetKgPerMwh === "number"
                    ? ` · ${Math.round(solar.carbonOffsetKgPerMwh)} kg CO₂/MWh`
                    : ""}
                </p>
              </div>
            )}
          </div>
        )}

        {tzSolarNotes.length > 0 && (
          <div className="text-xs text-amber-200 bg-amber-950/40 border border-amber-500/30 rounded-lg px-3 py-2 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="flex flex-col gap-0.5">
              {tzSolarNotes.map((n) => (
                <span key={n}>{n}</span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Address Validation API */}
      <div className="bg-[#18132d] border border-purple-900/50 rounded-xl p-4 flex flex-col gap-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-purple-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" aria-hidden="true" />
          <span>Validare și standardizare adresă poștală (Address Validation API)</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={valRegion}
            onChange={(e) => setValRegion(e.target.value)}
            aria-label="Cod țară adresă"
            className="bg-[#120f24] border border-purple-900/60 rounded-xl px-2.5 py-2 text-xs text-white"
          >
            {["RO", "DE", "FR", "IT", "ES", "GB", "US"].map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={valAddressInput}
            onChange={(e) => setValAddressInput(e.target.value)}
            placeholder="Ex: Calea Victoriei 120, București"
            aria-label="Adresă poștală de validat"
            className="flex-1 min-w-[180px] bg-[#120f24] border border-purple-900/60 rounded-xl px-3 py-2 text-sm text-white placeholder:text-purple-300/50 focus:outline-hidden"
          />
          <button
            type="button"
            onClick={() => void handleValidateAddress()}
            disabled={valLoading}
            className="min-h-[38px] px-4 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center gap-2 disabled:opacity-50"
          >
            {valLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Validează</span>
          </button>
        </div>

        {valError && (
          <p className="text-xs text-rose-300 bg-rose-950/40 border border-rose-500/30 rounded-lg px-3 py-2">
            {valError}
          </p>
        )}

        {valResult && (
          <div className="bg-[#120f24] border border-purple-900/40 rounded-xl p-3 text-xs flex flex-col gap-1.5">
            <p className="font-semibold text-white">{valResult.formattedAddress}</p>
            <p className="text-purple-200/85">
              Verdict: {valResult.addressComplete ? "Adresă completă" : "Adresă parțială / necesită verificare"} ·
              Granularitate: {valResult.granularity} · Tip: {valResult.propertyType}
              {valResult.hasUnconfirmed ? " · Are componente neconfirmate" : ""}
            </p>
            {valResult.plusCode && <p className="text-purple-300/80">Plus Code: {valResult.plusCode}</p>}
            {valResult.location && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => {
                    const loc = valResult.location!;
                    setSelectedPlace({
                      id: valResult.placeId || String(Date.now()),
                      name: valResult.formattedAddress,
                      address: valResult.formattedAddress,
                      location: loc,
                    });
                    setPanTarget(loc);
                    setInfoOpen(true);
                  }}
                  className="text-xs font-semibold text-emerald-300 hover:text-white underline"
                >
                  Centrează pe hartă ({valResult.location.lat.toFixed(5)}, {valResult.location.lng.toFixed(5)})
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <p className="text-[11px] text-purple-300/70 leading-relaxed">
        Datele geografice și meteo provin din API-urile oficiale Google Maps Platform și intră sub incidența{" "}
        <a
          href="https://cloud.google.com/maps-platform/terms?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:text-purple-200"
        >
          Google Maps Platform Terms of Service
        </a>
        .
      </p>
    </div>
  );
}

export function GoogleMapsPlatformPanel() {
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || "";

  return (
    <section
      aria-label="Google Maps Platform"
      className="bg-[#120f24] border border-purple-900/40 rounded-2xl p-5 flex flex-col gap-4"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-950/80 border border-emerald-700/40 flex items-center justify-center text-emerald-300 shrink-0">
            <MapPin className="w-4 h-4" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Google Maps Platform</h3>
            <p className="text-xs text-purple-200/75 mt-0.5">
              Hartă, Places (New), Routes, Weather, Air Quality, Pollen, Time Zone, Address Validation și Solar.
            </p>
          </div>
        </div>
        <span
          className={`text-xs font-semibold px-2.5 py-1 rounded-full border shrink-0 ${
            apiKey
              ? "bg-emerald-950/60 text-emerald-300 border-emerald-500/30"
              : "bg-purple-950/60 text-purple-300/80 border-purple-800/40"
          }`}
        >
          {apiKey ? "Activ" : "Lipsește cheia"}
        </span>
      </div>

      {!apiKey ? (
        <p className="text-xs text-purple-200/80 bg-purple-950/40 border border-purple-800/40 rounded-xl p-3">
          Cheia <code>VITE_GOOGLE_MAPS_API_KEY</code> nu este disponibilă în această sesiune. Repornește
          aplicația sau verifică configurarea Google Maps în Secrets.
        </p>
      ) : (
        <APIProvider apiKey={apiKey} language="ro" region="RO">
          <MapsInner apiKey={apiKey} />
        </APIProvider>
      )}
    </section>
  );
}
