import React, { useEffect, useState } from "react";
import {
  Barcode,
  BookOpen,
  CalendarDays,
  CloudSun,
  ExternalLink,
  Gavel,
  Globe2,
  Loader2,
  Map as MapIcon,
  Newspaper,
  Search,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";

type InstantTab = "legal_eu" | "weather_osm" | "markets_news" | "food";

export function InstantPublicApisHub() {
  const [tab, setTab] = useState<InstantTab>("legal_eu");

  // 1. Portalul Instanțelor (portal.just.ro)
  const [justQuery, setJustQuery] = useState("1/3/2025");
  const [justLoading, setJustLoading] = useState(false);
  const [justData, setJustData] = useState<any | null>(null);
  const [justError, setJustError] = useState<string | null>(null);

  // 2. VIES EU VAT
  const [viesCountry, setViesCountry] = useState("RO");
  const [viesVat, setViesVat] = useState("14399840");
  const [viesLoading, setViesLoading] = useState(false);
  const [viesData, setViesData] = useState<any | null>(null);
  const [viesError, setViesError] = useState<string | null>(null);

  // 3. Public Holidays (Nager.Date)
  const [holCountry, setHolCountry] = useState("RO");
  const [holData, setHolData] = useState<any | null>(null);
  const [holLoading, setHolLoading] = useState(false);
  const [holError, setHolError] = useState<string | null>(null);

  // 4. Open-Meteo (Weather + AQI)
  const [city, setCity] = useState("București");
  const [weatherData, setWeatherData] = useState<any | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);

  // 5. OpenStreetMap Nominatim + OSRM Route
  const [routeFrom, setRouteFrom] = useState("București");
  const [routeTo, setRouteTo] = useState("Brașov");
  const [routeProfile, setRouteProfile] = useState<"driving" | "bike" | "foot">("driving");
  const [routeData, setRouteData] = useState<any | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);

  // 6. Markets (ECB + CoinGecko)
  const [marketsData, setMarketsData] = useState<any | null>(null);
  const [marketsLoading, setMarketsLoading] = useState(false);
  const [marketsError, setMarketsError] = useState<string | null>(null);

  // 7. Live News (Profit.ro, HotNews, Hacker News)
  const [newsSource, setNewsSource] = useState<"profit" | "hotnews" | "hackernews">("profit");
  const [newsData, setNewsData] = useState<any | null>(null);
  const [newsLoading, setNewsLoading] = useState(false);
  const [newsError, setNewsError] = useState<string | null>(null);

  // 8. Scientific Research (arXiv, CrossRef, PubMed)
  const [resSource, setResSource] = useState<"arxiv" | "crossref" | "pubmed">("arxiv");
  const [resQuery, setResQuery] = useState("autonomous agents");
  const [resData, setResData] = useState<any | null>(null);
  const [resLoading, setResLoading] = useState(false);
  const [resError, setResError] = useState<string | null>(null);

  // 9. Open Food Facts
  const [barcode, setBarcode] = useState("3017620422003");
  const [foodData, setFoodData] = useState<any | null>(null);
  const [foodLoading, setFoodLoading] = useState(false);
  const [foodError, setFoodError] = useState<string | null>(null);

  const fetchHolidays = async (countryCode: string) => {
    setHolLoading(true);
    setHolError(null);
    try {
      const resp = await fetch(`/api/integrations/public/holidays?country=${encodeURIComponent(countryCode)}`);
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Eroare sărbători legale.");
      setHolData(data);
    } catch (err: any) {
      setHolError(err?.message || "Nu am putut prelua sărbătorile.");
    } finally {
      setHolLoading(false);
    }
  };

  const fetchWeather = async (targetCity: string) => {
    setWeatherLoading(true);
    setWeatherError(null);
    try {
      const resp = await fetch(`/api/integrations/public/weather?city=${encodeURIComponent(targetCity.trim())}`);
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Eroare meteo.");
      setWeatherData(data);
    } catch (err: any) {
      setWeatherError(err?.message || "Nu am putut încărca prognoza.");
    } finally {
      setWeatherLoading(false);
    }
  };

  const fetchMarkets = async () => {
    setMarketsLoading(true);
    setMarketsError(null);
    try {
      const resp = await fetch("/api/integrations/public/markets");
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Eroare piețe.");
      setMarketsData(data);
    } catch (err: any) {
      setMarketsError(err?.message || "Nu am putut încărca datele BCE / Crypto.");
    } finally {
      setMarketsLoading(false);
    }
  };

  const fetchNews = async (src: "profit" | "hotnews" | "hackernews") => {
    setNewsLoading(true);
    setNewsError(null);
    try {
      const resp = await fetch(`/api/integrations/public/news?source=${encodeURIComponent(src)}`);
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Eroare știri.");
      setNewsData(data);
    } catch (err: any) {
      setNewsError(err?.message || "Nu am putut încărca știrile.");
    } finally {
      setNewsLoading(false);
    }
  };

  // Auto-load lightweight public data when switching tabs
  useEffect(() => {
    if (tab === "legal_eu" && !holData && !holLoading) void fetchHolidays(holCountry);
    if (tab === "weather_osm" && !weatherData && !weatherLoading) void fetchWeather(city);
    if (tab === "markets_news") {
      if (!marketsData && !marketsLoading) void fetchMarkets();
      if (!newsData && !newsLoading) void fetchNews(newsSource);
    }
  }, [tab]);

  const handleJustSearch = async () => {
    setJustLoading(true);
    setJustError(null);
    setJustData(null);
    try {
      const resp = await fetch(`/api/integrations/public/just/dosare?q=${encodeURIComponent(justQuery.trim())}`);
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Eroare portal.just.ro.");
      setJustData(data);
    } catch (err: any) {
      setJustError(err?.message || "Nu am putut interoga Portalul Instanțelor.");
    } finally {
      setJustLoading(false);
    }
  };

  const handleViesCheck = async () => {
    setViesLoading(true);
    setViesError(null);
    setViesData(null);
    try {
      const resp = await fetch(
        `/api/integrations/public/vies?country=${encodeURIComponent(viesCountry)}&vat=${encodeURIComponent(viesVat.trim())}`
      );
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Eroare VIES.");
      setViesData(data);
    } catch (err: any) {
      setViesError(err?.message || "Nu am putut verifica codul TVA în VIES.");
    } finally {
      setViesLoading(false);
    }
  };

  const handleOsmRoute = async () => {
    setRouteLoading(true);
    setRouteError(null);
    setRouteData(null);
    try {
      const qs = new URLSearchParams({
        from: routeFrom.trim(),
        to: routeTo.trim(),
        profile: routeProfile,
      });
      const resp = await fetch(`/api/integrations/public/osm/route?${qs.toString()}`);
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Eroare calcul rută.");
      setRouteData(data);
    } catch (err: any) {
      setRouteError(err?.message || "Nu am putut calcula ruta.");
    } finally {
      setRouteLoading(false);
    }
  };

  const handleResearch = async () => {
    setResLoading(true);
    setResError(null);
    setResData(null);
    try {
      const qs = new URLSearchParams({ source: resSource, q: resQuery.trim() });
      const resp = await fetch(`/api/integrations/public/research?${qs.toString()}`);
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Eroare căutare științifică.");
      setResData(data);
    } catch (err: any) {
      setResError(err?.message || "Nu am putut interoga sursa științifică.");
    } finally {
      setResLoading(false);
    }
  };

  const handleFoodLookup = async (codeOverride?: string) => {
    const code = (codeOverride ?? barcode).trim();
    if (!code) return;
    if (codeOverride) setBarcode(codeOverride);
    setFoodLoading(true);
    setFoodError(null);
    setFoodData(null);
    try {
      const resp = await fetch(`/api/integrations/public/food/${encodeURIComponent(code)}`);
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Produs negăsit.");
      setFoodData(data);
    } catch (err: any) {
      setFoodError(err?.message || "Nu am putut interoga Open Food Facts.");
    } finally {
      setFoodLoading(false);
    }
  };

  return (
    <section
      aria-label="API-uri Publice Instant fără cheie"
      className="bg-[#120f24] border border-emerald-500/30 rounded-2xl p-5 flex flex-col gap-4"
    >
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Globe2 className="w-4 h-4 text-emerald-400" aria-hidden="true" />
            <span>API-uri Publice Instant (0 chei · 100% live acum)</span>
          </h3>
          <p className="text-xs text-purple-200/75 mt-0.5">
            Portalul Instanțelor RO, VIES TVA UE, Sărbători legale, Meteo + AQI, Rute OpenStreetMap, BCE &amp; Crypto,
            Știri RO/Tech, Cercetare (arXiv / CrossRef / PubMed) și Open Food Facts.
          </p>
        </div>
        <span className="text-[10px] font-semibold px-2.5 py-1 rounded-full border bg-emerald-950/60 text-emerald-300 border-emerald-500/30 shrink-0">
          9 surse live · Fără API Key
        </span>
      </div>

      {/* Tabs */}
      <div role="tablist" aria-label="Categorii API-uri publice instant" className="flex gap-2 flex-wrap">
        {(
          [
            ["legal_eu", "Instanțe RO, VIES UE & Zile Libere", Gavel],
            ["weather_osm", "Meteo + AQI & Rute OSM", CloudSun],
            ["markets_news", "Piețe, Știri & Cercetare", TrendingUp],
            ["food", "Alimente & Nutri-Score (EAN)", Barcode],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold border inline-flex items-center gap-1.5 transition-colors ${
              tab === id
                ? "bg-emerald-700 border-emerald-400 text-white"
                : "bg-[#16122d] border-purple-900/50 text-purple-200 hover:bg-purple-950/50"
            }`}
          >
            <Icon className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: LEGAL RO, VIES EU & HOLIDAYS */}
      {tab === "legal_eu" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Portalul Instanțelor */}
          <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <Gavel className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              <span>Portalul Instanțelor de Judecată (portal.just.ro)</span>
            </h4>
            <p className="text-[11px] text-purple-200/75">
              Caută live dosare în instanțele din România după numele firmei/persoanei sau numărul dosarului.
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                value={justQuery}
                onChange={(e) => setJustQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleJustSearch();
                }}
                placeholder="Ex: 1/3/2025 sau nume firmă SRL"
                className="flex-1 min-w-0 bg-[#120f24] border border-purple-900/60 rounded-lg px-3 py-2 text-xs text-white"
              />
              <button
                type="button"
                disabled={justLoading}
                onClick={() => void handleJustSearch()}
                className="min-h-[38px] px-3.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {justLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                <span>Caută</span>
              </button>
            </div>
            {justData && (
              <div role="region" aria-label="Dosare găsite" tabIndex={0} className="space-y-1.5 max-h-48 overflow-y-auto">
                <p className="text-[11px] text-purple-300">
                  Rezultate găsite: <strong className="text-white">{justData.totalFound}</strong>
                </p>
                {justData.dosare.length === 0 ? (
                  <p className="text-xs text-purple-200/75">Nu au fost găsite dosare pentru această căutare.</p>
                ) : (
                  justData.dosare.map((d: any, idx: number) => (
                    <div key={idx} className="p-2.5 rounded-lg bg-[#120f24] border border-purple-900/40 text-xs space-y-0.5">
                      <div className="font-bold text-emerald-300">
                        {d.numar} · {d.institutie}
                      </div>
                      {d.obiect && <div className="text-white">{d.obiect}</div>}
                      <div className="text-[11px] text-purple-300/80">
                        {d.categorieCaz} · {d.stadiuProcesual} · Data: {d.data}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
            {justError && <p className="text-xs text-amber-300">{justError}</p>}
          </div>

          {/* VIES EU VAT */}
          <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              <span>Validare TVA Intracomunitar UE (VIES)</span>
            </h4>
            <p className="text-[11px] text-purple-200/75">
              Verifică oficial la Comisia Europeană dacă un cod de TVA din UE este valid pentru facturare intracomunitară.
            </p>
            <div className="flex gap-2">
              <select
                value={viesCountry}
                onChange={(e) => setViesCountry(e.target.value)}
                aria-label="Țară UE"
                className="bg-[#120f24] border border-purple-900/60 rounded-lg px-2.5 py-2 text-xs text-white"
              >
                {["RO", "DE", "FR", "IT", "ES", "NL", "BE", "AT", "PL", "HU", "BG", "IE", "CY"].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={viesVat}
                onChange={(e) => setViesVat(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleViesCheck();
                }}
                placeholder="Cod TVA (ex: 14399840)"
                className="flex-1 min-w-0 bg-[#120f24] border border-purple-900/60 rounded-lg px-3 py-2 text-xs text-white font-mono"
              />
              <button
                type="button"
                disabled={viesLoading}
                onClick={() => void handleViesCheck()}
                className="min-h-[38px] px-3.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {viesLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
                <span>Validează</span>
              </button>
            </div>
            {viesData && (
              <div
                className={`p-3 rounded-lg border text-xs space-y-1 ${
                  viesData.isValid
                    ? "bg-emerald-950/30 border-emerald-500/40 text-emerald-100"
                    : "bg-rose-950/30 border-rose-500/40 text-rose-100"
                }`}
              >
                <div className="font-bold">
                  {viesData.country}
                  {viesData.vatNumber} — {viesData.isValid ? "VALID TVA Intracomunitar" : "INVALID / Neînregistrat VIES"}
                </div>
                {viesData.name && <div className="text-white">{viesData.name}</div>}
                {viesData.address && <div className="text-[11px] opacity-85">{viesData.address}</div>}
              </div>
            )}
            {viesError && <p className="text-xs text-amber-300">{viesError}</p>}
          </div>

          {/* Public Holidays */}
          <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3 lg:col-span-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                <span>Sărbători Legale &amp; Zile Libere (Nager.Date)</span>
              </h4>
              <div className="flex items-center gap-2">
                <select
                  value={holCountry}
                  onChange={(e) => {
                    setHolCountry(e.target.value);
                    void fetchHolidays(e.target.value);
                  }}
                  aria-label="Țară sărbători"
                  className="bg-[#120f24] border border-purple-900/60 rounded-lg px-2.5 py-1 text-xs text-white"
                >
                  <option value="RO">România (RO)</option>
                  <option value="MD">Moldova (MD)</option>
                  <option value="DE">Germania (DE)</option>
                  <option value="FR">Franța (FR)</option>
                  <option value="IT">Italia (IT)</option>
                  <option value="GB">UK (GB)</option>
                </select>
              </div>
            </div>
            {holLoading ? (
              <p className="text-xs text-purple-300 flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Se încarcă calendarul oficial…
              </p>
            ) : holData ? (
              <div className="space-y-2">
                {holData.nextHoliday && (
                  <div className="p-2.5 rounded-lg bg-emerald-950/30 border border-emerald-500/30 text-xs text-emerald-200">
                    Următoarea zi liberă legală ({holData.country}):{" "}
                    <strong className="text-white">
                      {holData.nextHoliday.date} — {holData.nextHoliday.localName}
                    </strong>
                  </div>
                )}
                <div role="region" aria-label="Zile libere legale" tabIndex={0} className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-1.5 max-h-40 overflow-y-auto">
                  {holData.holidays.map((h: any) => (
                    <div
                      key={`${h.date}-${h.localName}`}
                      className={`p-2 rounded-lg border text-[11px] ${
                        h.isPast
                          ? "bg-[#120f24]/60 border-purple-900/30 text-purple-300/80"
                          : "bg-[#120f24] border-purple-800/50 text-purple-100"
                      }`}
                    >
                      <span className="font-mono font-bold text-emerald-300">{h.date}</span> · {h.localName}
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
            {holError && <p className="text-xs text-amber-300">{holError}</p>}
          </div>
        </div>
      )}

      {/* TAB 2: OPEN-METEO & OPENSTREETMAP */}
      {tab === "weather_osm" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Open-Meteo */}
          <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <CloudSun className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              <span>Meteo &amp; Calitatea Aerului (Open-Meteo)</span>
            </h4>
            <div className="flex gap-2">
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void fetchWeather(city);
                }}
                placeholder="Oraș (ex: Cluj-Napoca, Iași, Timișoara)"
                className="flex-1 min-w-0 bg-[#120f24] border border-purple-900/60 rounded-lg px-3 py-2 text-xs text-white"
              />
              <button
                type="button"
                disabled={weatherLoading}
                onClick={() => void fetchWeather(city)}
                className="min-h-[38px] px-3.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {weatherLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                <span>Verifică</span>
              </button>
            </div>
            {weatherData && (
              <div className="space-y-2">
                <div className="p-3 rounded-lg bg-[#120f24] border border-emerald-500/30 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-white">
                      {weatherData.location.name}
                      {weatherData.location.country ? `, ${weatherData.location.country}` : ""}
                    </div>
                    <div className="text-xs text-emerald-300">{weatherData.current.condition}</div>
                    <div className="text-[11px] text-purple-300/80">
                      Resimțit {weatherData.current.feelsLikeC}°C · Umiditate {weatherData.current.humidity}% · Vânt{" "}
                      {weatherData.current.windKmh} km/h
                    </div>
                  </div>
                  <div className="text-2xl font-bold font-mono text-white">{weatherData.current.tempC}°C</div>
                </div>
                {weatherData.airQuality && (
                  <div className="p-2 rounded-lg bg-[#120f24] border border-purple-900/40 text-[11px] text-purple-200 flex flex-wrap gap-3">
                    <span>
                      AQI Europa: <strong className="text-emerald-300">{weatherData.airQuality.europeanAqi}</strong>
                    </span>
                    <span>PM2.5: {weatherData.airQuality.pm25} µg/m³</span>
                    <span>PM10: {weatherData.airQuality.pm10} µg/m³</span>
                    <span>UV: {weatherData.airQuality.uvIndex}</span>
                  </div>
                )}
                <div className="grid grid-cols-5 gap-1.5">
                  {weatherData.forecast.map((d: any) => (
                    <div
                      key={d.date}
                      className="p-2 rounded-lg bg-[#120f24] border border-purple-900/40 text-center text-[10px]"
                    >
                      <div className="font-mono text-purple-300">{d.date.slice(5)}</div>
                      <div className="font-bold text-white mt-0.5">
                        {Math.round(d.minC)}° / {Math.round(d.maxC)}°
                      </div>
                      <div className="text-indigo-300">💧 {d.rainProb}%</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {weatherError && <p className="text-xs text-amber-300">{weatherError}</p>}
          </div>

          {/* OpenStreetMap Route */}
          <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <MapIcon className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              <span>Rute &amp; Distanțe OpenStreetMap (Nominatim + OSRM)</span>
            </h4>
            <p className="text-[11px] text-purple-200/75">
              Alternativă open-source gratuită la Google Maps pentru calcul distanță, durată și deschidere rută.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={routeFrom}
                onChange={(e) => setRouteFrom(e.target.value)}
                placeholder="Plecare (ex: București)"
                className="bg-[#120f24] border border-purple-900/60 rounded-lg px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                value={routeTo}
                onChange={(e) => setRouteTo(e.target.value)}
                placeholder="Destinație (ex: Brașov)"
                className="bg-[#120f24] border border-purple-900/60 rounded-lg px-3 py-2 text-xs text-white"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  ["driving", "Auto"],
                  ["bike", "Bicicletă"],
                  ["foot", "Pe jos"],
                ] as const
              ).map(([p, label]) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setRouteProfile(p)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border ${
                    routeProfile === p
                      ? "bg-emerald-700 border-emerald-400 text-white"
                      : "bg-[#120f24] border-purple-900/50 text-purple-200"
                  }`}
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                disabled={routeLoading}
                onClick={() => void handleOsmRoute()}
                className="min-h-[36px] ml-auto px-3.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {routeLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <MapIcon className="w-3.5 h-3.5" />}
                <span>Calculează ruta</span>
              </button>
            </div>
            {routeData && (
              <div className="p-3 rounded-lg bg-[#120f24] border border-emerald-500/30 text-xs space-y-1.5">
                <div className="text-emerald-300 font-bold text-sm">
                  {routeData.distanceKm} km · ~
                  {routeData.durationMin >= 60
                    ? `${Math.floor(routeData.durationMin / 60)}h ${routeData.durationMin % 60}m`
                    : `${routeData.durationMin} min`}
                </div>
                <div className="text-[11px] text-purple-200/80 line-clamp-1">De la: {routeData.origin.displayName}</div>
                <div className="text-[11px] text-purple-200/80 line-clamp-1">
                  Către: {routeData.destination.displayName}
                </div>
                <a
                  href={routeData.osmMapUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-emerald-300 hover:underline text-[11px] font-semibold"
                >
                  <span>Deschide harta rutei pe OpenStreetMap</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            )}
            {routeError && <p className="text-xs text-amber-300">{routeError}</p>}
          </div>
        </div>
      )}

      {/* TAB 3: MARKETS, NEWS & RESEARCH */}
      {tab === "markets_news" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* ECB + CoinGecko */}
          <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                <span>Piețe Live: BCE (EUR/RON 7 zile) &amp; Crypto</span>
              </h4>
              <button
                type="button"
                onClick={() => void fetchMarkets()}
                className="text-[11px] text-purple-300 hover:text-white underline"
              >
                Actualizează
              </button>
            </div>
            {marketsLoading && !marketsData ? (
              <p className="text-xs text-purple-300 flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Se încarcă cotațiile live…
              </p>
            ) : marketsData ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  {marketsData.crypto.map((c: any) => (
                    <div key={c.symbol} className="p-2.5 rounded-lg bg-[#120f24] border border-purple-900/40">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-white">{c.symbol}</span>
                        <span className={c.change24h >= 0 ? "text-emerald-300 font-mono" : "text-rose-300 font-mono"}>
                          {c.change24h >= 0 ? `+${c.change24h}%` : `${c.change24h}%`}
                        </span>
                      </div>
                      <div className="text-xs font-mono text-purple-100 mt-0.5">
                        €{c.eur.toLocaleString("ro-RO")}
                      </div>
                      <div className="text-[10px] font-mono text-purple-300/75">
                        {Math.round(c.ron).toLocaleString("ro-RO")} RON
                      </div>
                    </div>
                  ))}
                </div>
                {marketsData.ecbHistory.length > 0 && (
                  <div className="p-2.5 rounded-lg bg-[#120f24] border border-purple-900/40 space-y-1">
                    <div className="text-[11px] font-semibold text-purple-300">Istoric BCE (1 EUR → RON):</div>
                    <div className="flex flex-wrap gap-2 text-[11px] font-mono text-emerald-300">
                      {marketsData.ecbHistory.slice(-5).map((row: any) => (
                        <span key={row.date} className="bg-purple-950/60 px-2 py-0.5 rounded">
                          {row.date.slice(5)}: {row.RON}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : null}
            {marketsError && <p className="text-xs text-amber-300">{marketsError}</p>}
          </div>

          {/* Live News */}
          <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <Newspaper className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                <span>Știri Live (RSS RO &amp; Hacker News)</span>
              </h4>
              <div className="flex gap-1">
                {(
                  [
                    ["profit", "Profit.ro"],
                    ["hotnews", "HotNews"],
                    ["hackernews", "Hacker News"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setNewsSource(id);
                      void fetchNews(id);
                    }}
                    className={`px-2 py-1 rounded-md text-[10px] font-semibold border ${
                      newsSource === id
                        ? "bg-purple-600 border-purple-400 text-white"
                        : "bg-[#120f24] border-purple-900/50 text-purple-200"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {newsLoading ? (
              <p className="text-xs text-purple-300 flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Se încarcă ultimele știri…
              </p>
            ) : newsData ? (
              <div className="space-y-1.5 max-h-52 overflow-y-auto">
                {newsData.items.map((item: any, idx: number) => (
                  <a
                    key={idx}
                    href={item.link}
                    target="_blank"
                    rel="noreferrer"
                    className="block p-2.5 rounded-lg bg-[#120f24] border border-purple-900/40 hover:border-purple-600/60"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-semibold text-white line-clamp-2">{item.title}</span>
                      <ExternalLink className="w-3 h-3 text-purple-300 shrink-0 mt-0.5" />
                    </div>
                    {item.publishedAt && (
                      <div className="text-[10px] text-purple-300/75 mt-0.5">{item.publishedAt}</div>
                    )}
                  </a>
                ))}
              </div>
            ) : null}
            {newsError && <p className="text-xs text-amber-300">{newsError}</p>}
          </div>

          {/* Research: arXiv / CrossRef / PubMed */}
          <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3 lg:col-span-2">
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              <span>Cercetare Științifică Live (arXiv · CrossRef · PubMed)</span>
            </h4>
            <div className="flex flex-wrap gap-2">
              <select
                value={resSource}
                onChange={(e) => setResSource(e.target.value as any)}
                aria-label="Sursă științifică"
                className="bg-[#120f24] border border-purple-900/60 rounded-lg px-2.5 py-2 text-xs text-white"
              >
                <option value="arxiv">arXiv (AI / Tech / Științe)</option>
                <option value="crossref">CrossRef (Lucrări DOI)</option>
                <option value="pubmed">PubMed (Medicină)</option>
              </select>
              <input
                type="text"
                value={resQuery}
                onChange={(e) => setResQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleResearch();
                }}
                placeholder="Subiect (ex: transformer quantization, diabetes therapy...)"
                className="flex-1 min-w-[200px] bg-[#120f24] border border-purple-900/60 rounded-lg px-3 py-2 text-xs text-white"
              />
              <button
                type="button"
                disabled={resLoading}
                onClick={() => void handleResearch()}
                className="min-h-[38px] px-3.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {resLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                <span>Caută lucrări</span>
              </button>
            </div>
            {resData && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-56 overflow-y-auto">
                {resData.papers.map((p: any, idx: number) => (
                  <a
                    key={idx}
                    href={p.url}
                    target="_blank"
                    rel="noreferrer"
                    className="p-2.5 rounded-lg bg-[#120f24] border border-purple-900/40 hover:border-purple-600/60 space-y-1"
                  >
                    <div className="text-xs font-semibold text-white line-clamp-2">{p.title}</div>
                    <div className="text-[10px] text-emerald-300">
                      {p.published} {p.authors ? `· ${p.authors}` : ""}
                    </div>
                    {p.summary && <p className="text-[11px] text-purple-200/70 line-clamp-2">{p.summary}</p>}
                  </a>
                ))}
              </div>
            )}
            {resError && <p className="text-xs text-amber-300">{resError}</p>}
          </div>
        </div>
      )}

      {/* TAB 4: OPEN FOOD FACTS */}
      {tab === "food" && (
        <div className="p-4 bg-[#16122d] border border-purple-900/40 rounded-xl flex flex-col gap-3">
          <h4 className="text-sm font-bold text-white flex items-center gap-2">
            <Barcode className="w-4 h-4 text-emerald-400" aria-hidden="true" />
            <span>Open Food Facts — Verificare Nutrițională după Cod de Bare (EAN)</span>
          </h4>
          <p className="text-[11px] text-purple-200/75">
            Introdu orice cod de bare de pe ambalaj (sau folosește un cod scanat din scannerul QR/Barcode) pentru
            Nutri-Score, procesare NOVA, calorii și alergeni.
          </p>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleFoodLookup();
              }}
              placeholder="Cod de bare (ex: 3017620422003)"
              className="flex-1 min-w-[180px] bg-[#120f24] border border-purple-900/60 rounded-lg px-3 py-2 text-xs text-white font-mono"
            />
            <button
              type="button"
              disabled={foodLoading}
              onClick={() => void handleFoodLookup()}
              className="min-h-[38px] px-3.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {foodLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
              <span>Analizează produs</span>
            </button>
            <button
              type="button"
              onClick={() => void handleFoodLookup("5449000000996")}
              className="min-h-[38px] px-3 rounded-lg border border-purple-800/60 text-[11px] text-purple-200 hover:bg-purple-950/60"
            >
              Exemplu Coca-Cola
            </button>
          </div>
          {foodData && (
            <div className="p-3.5 rounded-xl bg-[#120f24] border border-emerald-500/30 text-xs space-y-2">
              <div className="flex items-start justify-between gap-2 flex-wrap">
                <div>
                  <div className="text-sm font-bold text-white">{foodData.name}</div>
                  <div className="text-[11px] text-purple-300">
                    {foodData.brands} {foodData.quantity ? `· ${foodData.quantity}` : ""} · EAN {foodData.barcode}
                  </div>
                </div>
                <div className="flex gap-2">
                  <span className="px-2.5 py-1 rounded-lg bg-purple-950 border border-purple-700/50 font-bold text-emerald-300">
                    Nutri-Score: {foodData.nutriScore}
                  </span>
                  {foodData.novaGroup && (
                    <span className="px-2.5 py-1 rounded-lg bg-purple-950 border border-purple-700/50 font-bold text-amber-300">
                      NOVA: {foodData.novaGroup}/4
                    </span>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap gap-3 text-[11px] text-purple-100">
                {foodData.kcal100g !== null && <span>Energie: {Math.round(foodData.kcal100g)} kcal/100g</span>}
                {foodData.proteins100g !== null && <span>Proteine: {foodData.proteins100g}g</span>}
                {foodData.sugars100g !== null && <span>Zaharuri: {foodData.sugars100g}g</span>}
                {foodData.fat100g !== null && <span>Grăsimi: {foodData.fat100g}g</span>}
                {foodData.salt100g !== null && <span>Sare: {foodData.salt100g}g</span>}
              </div>
              {foodData.allergens && (
                <div className="text-[11px] text-amber-300">Alergeni: {foodData.allergens}</div>
              )}
              {foodData.ingredients && (
                <p className="text-[11px] text-purple-200/75 line-clamp-3">Ingrediente: {foodData.ingredients}</p>
              )}
            </div>
          )}
          {foodError && <p className="text-xs text-amber-300">{foodError}</p>}
        </div>
      )}
    </section>
  );
}
