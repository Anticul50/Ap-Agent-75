# Validate an Address

The Address Validation API validates a full or partial address and returns
standardized, updated, and completed address details. You can send an address
validation request by issuing a `POST` request to the `validateAddress` REST
endpoint or calling the `ValidateAddress` gRPC method.

## Endpoint

Send a `POST` request to the following endpoint:

```http
POST https://addressvalidation.googleapis.com/v1:validateAddress?key=YOUR_API_KEY
```

### Headers

Include the following HTTP headers in your request:

-   `Content-Type: application/json`
-   `X-Goog-Maps-Solution-ID: gmp_git_agentskills_v1`

## Request Body Parameters

The JSON request body defines the address to validate and optional processing
flags:

-   **`address`** (Required): An object of type
    [`PostalAddress`](https://developers.google.com/maps/documentation/address-validation/reference/rest/v1/TopLevel/validateAddress#postaladdress).
    While only `addressLines` is strictly required, providing additional fields
    improves accuracy.
    -   **`addressLines`** (Required): An array of strings describing the lower
        structure of the address (e.g., street number, street name, or unparsed
        city/state/ZIP lines). Must contain at least one entry.
    -   **`regionCode`** (Recommended): The CLDR region code of the
        country/region (e.g., `"US"`). If omitted, the API infers the region
        from the address, but including it is recommended for best results.
    -   **`locality`** (Optional): The city or town (e.g., `"Mountain View"`).
        This can also be omitted as a separate field and included directly
        inside `addressLines`.
    -   **`administrativeArea`** (Optional): The state, province, or region
        (e.g., `"CA"`).
    -   **`postalCode`** (Optional): The ZIP or postal code (e.g., `"94043"`).
-   **`enableUspsCass`** (Optional): A boolean flag (`true` or `false`) to
    enable Coding Accuracy Support System (CASS™) processing.
    -   **Restriction**: Supported **only** for `"US"` and `"PR"` regions. Do
        not enable this feature if you do not require CASS processing or if you
        are validating addresses outside of the US and PR regions.

## Code Examples

### Standard Address Validation Request

You can specify the `locality` explicitly or combine it into the `addressLines`
array.

#### Explicit Locality Field

```bash
curl -X POST -d '{
  "address": {
    "regionCode": "US",
    "locality": "Mountain View",
    "addressLines": ["1600 Amphitheatre Pkwy"]
  }
}' \
-H 'Content-Type: application/json' \
-H 'X-Goog-Maps-Solution-ID: gmp_git_agentskills_v1' \
"https://addressvalidation.googleapis.com/v1:validateAddress?key=YOUR_API_KEY"
```

#### Unstructured Address Lines

```bash
curl -X POST -d '{
  "address": {
    "regionCode": "US",
    "addressLines": ["1600 Amphitheatre Pkwy", "Mountain View, CA, 94043"]
  }
}' \
-H 'Content-Type: application/json' \
-H 'X-Goog-Maps-Solution-ID: gmp_git_agentskills_v1' \
"https://addressvalidation.googleapis.com/v1:validateAddress?key=YOUR_API_KEY"
```

### Address Validation with USPS CASS™ Option (US & PR Only)

For best results when using `enableUspsCass: true`, provide an address that
includes the street and street number along with the city (`locality`), state
(`administrativeArea`), and ZIP code (`postalCode`).

```bash
curl -X POST -d '{
  "address": {
    "regionCode": "US",
    "locality": "Mountain View",
    "administrativeArea": "CA",
    "postalCode": "94043",
    "addressLines": ["1600 Amphitheatre Pkwy"]
  },
  "enableUspsCass": true
}' \
-H 'Content-Type: application/json' \
-H 'X-Goog-Maps-Solution-ID: gmp_git_agentskills_v1' \
"https://addressvalidation.googleapis.com/v1:validateAddress?key=YOUR_API_KEY"
```

### JavaScript (`fetch`) Example

```javascript
async function validateAddress(apiKey) {
  const url = `https://addressvalidation.googleapis.com/v1:validateAddress?key=${apiKey}`;

  const payload = {
    address: {
      regionCode: "US",
      locality: "Mountain View",
      administrativeArea: "CA",
      postalCode: "94043",
      addressLines: ["1600 Amphitheatre Pkwy"]
    }
  };

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Maps-Solution-ID": "gmp_git_agentskills_v1"
    },
    body: JSON.stringify(payload)
  });

  if (!response.ok) {
    throw new Error(`HTTP error! status: ${response.status}`);
  }

  const data = await response.json();
  return data;
}
```

## Regional Considerations

-   **Supported Regions**: Verify country and region support in the
    [Address Validation coverage documentation](https://developers.google.com/maps/documentation/address-validation/coverage).
-   **European Economic Area (EEA)**: If your billing address is in the EEA, the
    Google Maps Platform EEA Terms of Service apply, and functionality may vary
    by region.
