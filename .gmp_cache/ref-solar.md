# Estimate Solar Panel Count and Dimensions for a Building Roof

The Solar API `buildingInsights:findClosest` endpoint returns detailed
information about a building's location, roof dimensions, and solar potential.
Use this capability to estimate the maximum number of solar panels that can be
installed on a roof, the physical dimensions and capacity of those panels, and
the optimal layout configurations across individual roof segments.

## Endpoint

Send an HTTP `GET` request to:

```
https://solar.googleapis.com/v1/buildingInsights:findClosest
```

## Authentication and Attribution

All requests require authentication via a Google Cloud API key (or OAuth token)
and must include the `X-Goog-Maps-Solution-ID` header for usage attribution.

-   **Header**: `X-Goog-Maps-Solution-ID: gmp_git_agentskills_v1`
-   **Query Parameter**: `key=YOUR_API_KEY` (or `Authorization: Bearer TOKEN` +
    `X-Goog-User-Project: PROJECT_ID` headers for OAuth)

## Request Parameters

Parameter            | Type     | Required                 | Description
:------------------- | :------- | :----------------------- | :----------
`location.latitude`  | `number` | Yes                      | The latitude coordinate of the point of interest.
`location.longitude` | `number` | Yes                      | The longitude coordinate of the point of interest.
`requiredQuality`    | `string` | No                       | The minimum required imagery quality level allowed in the results (`HIGH`, `MEDIUM`, or `BASE`). The Solar API always returns the highest quality data available at the location if it meets or exceeds `requiredQuality`. Do not pass `IMAGERY_QUALITY_UNSPECIFIED`.
`additionalInsights` | `string` | No                       | Set to `DETECTED_ARRAYS` to check whether existing rooftop solar installations were detected via satellite imagery.
`key`                | `string` | Yes (if not using OAuth) | Your Google Cloud API key.

## Implementation Examples

### cURL (API Key)

```bash
curl -X GET \
  -H "X-Goog-Maps-Solution-ID: gmp_git_agentskills_v1" \
  "https://solar.googleapis.com/v1/buildingInsights:findClosest?location.latitude=37.4450&location.longitude=-122.1390&requiredQuality=HIGH&key=YOUR_API_KEY"
```

### cURL (Detect Existing Solar Arrays)

```bash
curl -X GET \
  -H "X-Goog-Maps-Solution-ID: gmp_git_agentskills_v1" \
  "https://solar.googleapis.com/v1/buildingInsights:findClosest?location.latitude=49.9263&location.longitude=11.5870&additionalInsights=DETECTED_ARRAYS&requiredQuality=BASE&key=YOUR_API_KEY"
```

### TypeScript / Fetch

```typescript
export interface LatLng {
  latitude: number;
  longitude: number;
}

export interface LatLngBox {
  sw: LatLng;
  ne: LatLng;
}

export interface SolarDate {
  year: number;
  month: number;
  day: number;
}

export interface SizeAndSunshineStats {
  areaMeters2: number;
  sunshineQuantiles: number[];
  groundAreaMeters2: number;
}

export interface RoofSegmentSizeAndSunshineStats {
  pitchDegrees: number;
  azimuthDegrees: number;
  stats: SizeAndSunshineStats;
  center: LatLng;
  boundingBox: LatLngBox;
  planeHeightAtCenterMeters: number;
}

export interface SolarPanel {
  center: LatLng;
  orientation: 'LANDSCAPE' | 'PORTRAIT';
  segmentIndex: number;
  yearlyEnergyDcKwh: number;
}

export interface RoofSegmentSummary {
  pitchDegrees: number;
  azimuthDegrees: number;
  panelsCount: number;
  yearlyEnergyDcKwh: number;
  segmentIndex: number;
}

export interface SolarPanelConfig {
  panelsCount: number;
  yearlyEnergyDcKwh: number;
  roofSegmentSummaries: RoofSegmentSummary[];
}

export interface SolarPotential {
  maxArrayPanelsCount: number;
  panelCapacityWatts: number;
  panelHeightMeters: number;
  panelWidthMeters: number;
  panelLifetimeYears: number;
  maxArrayAreaMeters2: number;
  maxSunshineHoursPerYear: number;
  carbonOffsetFactorKgPerMwh: number;
  wholeRoofStats: SizeAndSunshineStats;
  buildingStats: SizeAndSunshineStats;
  roofSegmentStats: RoofSegmentSizeAndSunshineStats[];
  solarPanels: SolarPanel[];
  solarPanelConfigs: SolarPanelConfig[];
  financialAnalyses?: object[];
}

export interface BuildingInsightsResponse {
  name: string;
  center: LatLng;
  boundingBox: LatLngBox;
  imageryDate: SolarDate;
  imageryProcessedDate: SolarDate;
  postalCode: string;
  administrativeArea: string;
  statisticalArea: string;
  regionCode: string;
  solarPotential: SolarPotential;
  imageryQuality: 'HIGH' | 'MEDIUM' | 'BASE';
  detectedArrays?: {
    detectionStatus: string;
    latestCaptureDate?: SolarDate;
  };
}

/**
 * Fetches building insights and estimates solar panel count and dimensions.
 *
 * @param latitude  Latitude of the target building.
 * @param longitude Longitude of the target building.
 * @param apiKey    Google Cloud API key.
 * @returns         BuildingInsightsResponse containing solarPotential data.
 */
export async function findClosestBuilding(
  latitude: number,
  longitude: number,
  apiKey: string,
): Promise<BuildingInsightsResponse> {
  const params = new URLSearchParams({
    'location.latitude': latitude.toFixed(5),
    'location.longitude': longitude.toFixed(5),
    // Requesting BASE ensures the API returns the highest quality available without failing on MEDIUM/BASE coverage
    requiredQuality: 'BASE',
    key: apiKey,
  });

  const response = await fetch(
    `https://solar.googleapis.com/v1/buildingInsights:findClosest?${params.toString()}`,
    {
      method: 'GET',
      headers: {
        'X-Goog-Maps-Solution-ID': 'gmp_git_agentskills_v1',
      },
    },
  );

  const content = await response.json();
  if (!response.ok) {
    console.error('findClosestBuilding error:', content);
    throw content;
  }

  return content as BuildingInsightsResponse;
}
```

## Extracting Panel Count, Size, and Segment Layouts

The response JSON contains a `solarPotential` object that directly answers
questions about panel capacity, physical dimensions, and placement:

1.  **Maximum Panel Count & Area**:

    -   `solarPotential.maxArrayPanelsCount`: The maximum number of solar panels
        that can fit on the roof (e.g., `1163`).
    -   `solarPotential.maxArrayAreaMeters2`: The maximum roof area in square
        meters usable for the solar array (e.g., `1903.5983`).

2.  **Panel Physical Size & Specifications**:

    -   `solarPotential.panelHeightMeters`: Height of an individual panel used
        in the calculation in meters (e.g., `1.879`).
    -   `solarPotential.panelWidthMeters`: Width of an individual panel used in
        the calculation in meters (e.g., `1.045`).
    -   `solarPotential.panelCapacityWatts`: Power capacity of a single panel in
        watts (e.g., `400`).
    -   `solarPotential.panelLifetimeYears`: Expected lifespan of the panels in
        years (e.g., `20`).

3.  **Individual Panel Positions (`solarPanels`)**:

    -   An array where each item specifies the `center` (`latitude`,
        `longitude`), `orientation` (`LANDSCAPE` or `PORTRAIT`),
        `yearlyEnergyDcKwh`, and `segmentIndex` of an individual panel.

4.  **Pre-calculated Array Configurations (`solarPanelConfigs`)**:

    -   An array of layouts ordered by `panelsCount` showing the
        `yearlyEnergyDcKwh` and a breakdown of `roofSegmentSummaries` for
        installing a specific number of panels.

5.  **Filtering Panels by Roof Segment (`roofSegmentStats`)**:

    -   Each roof segment in `roofSegmentStats` includes `pitchDegrees`,
        `azimuthDegrees`, `stats` (`areaMeters2`, `sunshineQuantiles`), and
        `boundingBox`.
    -   Every item in `solarPanels` and `roofSegmentSummaries` includes a
        `segmentIndex` corresponding to the zero-based index in
        `roofSegmentStats`.
    -   *Example*: To place panels only on south-facing roof segments, find
        indices in `roofSegmentStats` where `azimuthDegrees` is between `90` and
        `270`, then filter `solarPotential.solarPanels` by matching
        `segmentIndex`.

## Important Nuances and Error Handling

-   **Imagery Quality Fallbacks (`404 NOT_FOUND`)**: If a location does not have
    imagery that meets your specified `requiredQuality` (for example, requesting
    `HIGH` in an area that only has `MEDIUM` or `BASE`), the API returns a `404
    NOT_FOUND` status code. If you specify `BASE`, the API will still
    automatically return `HIGH` or `MEDIUM` data if available at that location.
-   **Single Building Resolution**: `buildingInsights:findClosest` always
    returns information for a single building. If two buildings are equidistant
    from the requested coordinates, the API arbitrarily selects one. Inspect
    `boundingBox` or `center` in the response to verify which building was
    returned.
-   **Differences from Geocoding API**: The Solar API uses proprietary building
    footprint models rather than address points, so coordinates and centers may
    differ slightly from Geocoding API outputs.
-   **EEA Restrictions**: If your billing address is in the European Economic
    Area (EEA), the Google Maps Platform EEA Terms of Service apply and certain
    content from the Solar API is not returned.
