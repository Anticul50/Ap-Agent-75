---
name: address-validation-api-web-api
description: Use this skill when the user wants to validate, standardize, or geocode postal addresses using the Google Maps Platform Address Validation API via HTTP REST requests. This skill helps developers verify partial or complete addresses, retrieve latitude/longitude coordinates, Place IDs, and Plus Codes, determine address types (business, residential, or PO box), obtain English-language equivalents, and access USPS CASS-certified validation and delivery metadata.
license: Apache-2.0
metadata:
  version: 1.0.58
---

> [!IMPORTANT] **Core Dependency:** This skill requires active context from
> [google-maps-platform/SKILL.md](https://www.gstatic.com/googlemapsplatform-agent-skills/google-maps-platform/SKILL.md).

### Overview

The Google Maps Platform Address Validation API is an HTTP REST service that
identifies address components and validates them to help developers standardize
and verify postal addresses. Use this skill to construct REST API requests and
parse response payloads that return corrected addresses, geocoded coordinates
(latitude/longitude), Google Place IDs, and Plus Codes. It also provides
property metadata—such as whether an address is a residence, business, or PO
box—along with English-language formatting and USPS CASS-certified delivery
data.

## Primary Orchestration Integration Workflow

Follow this multi-phase sequential integration checklist to compose features
robustly. For each phase, read the referenced capability sub-workflow file and
satisfy its *Evidence Checkpoint* before advancing.

### Phase 1: Core Initialization & Base Setup (Primary)

-   [ ] **Step 1.1: Sends an HTTP POST request to the Address Validation API to
    validate, standardize, and parse a full or partial postal address into
    structured components and validation verdicts.** Read
    [references/return-validated-address-specified-address-or-partial-address.md](https://www.gstatic.com/googlemapsplatform-agent-skills/address-validation-api-web-api/references/return-validated-address-specified-address-or-partial-address.md).
    *Trigger Condition*: Use as the baseline workflow whenever a user wants to
    validate an address, standardize postal components, or check address
    deliverability. *Evidence Checkpoint*: HTTP 200 OK response containing a
    JSON payload with `result.verdict` and `result.address` objects.

### Phase 2: Feature Layer & Custom Enrichment (Supplemental)

#### Feature Module: Places (Optional - Use-Case Dependent)

-   [ ] **Extracts the geographic coordinates (latitude, longitude) and viewport
    bounds from the geocode object in an Address Validation API response.** Read
    [references/return-latitudelongitude-coordinates-validated-address.md](https://www.gstatic.com/googlemapsplatform-agent-skills/address-validation-api-web-api/references/return-latitudelongitude-coordinates-validated-address.md).
    *Dependencies*:
    `["references/return-validated-address-specified-address-or-partial-address.md"]` \
    *Trigger Condition*: Use when the user needs the latitude and longitude
    coordinates or map bounds associated with a validated address. *Evidence
    Checkpoint*: JSON response payload contains
    `result.geocode.location.latitude` and `result.geocode.location.longitude`
    values.
-   [ ] **Retrieves the unique Google Place ID associated with the validated
    address from the response's geocode structure.** Read
    [references/return-google-place-identifier-validated-address.md](https://www.gstatic.com/googlemapsplatform-agent-skills/address-validation-api-web-api/references/return-google-place-identifier-validated-address.md).
    *Dependencies*:
    `["references/return-validated-address-specified-address-or-partial-address.md"]` \
    *Trigger Condition*: Use when the user wants to obtain the Google Place ID
    (`placeId`) for a validated address to integrate with other Google Maps
    Platform APIs. *Evidence Checkpoint*: JSON response payload includes the
    `result.geocode.placeId` string.
-   [ ] **Enables USPS Coding Accuracy Support System (CASS) certified
    validation for US and Puerto Rico addresses via the `enableUspsCass` request
    parameter.** Read
    [references/use-united-states-postal-service-usps-coding-accuracy-support-system-cass-certification-address-vali.md](https://www.gstatic.com/googlemapsplatform-agent-skills/address-validation-api-web-api/references/use-united-states-postal-service-usps-coding-accuracy-support-system-cass-certification-address-vali.md).
    *Dependencies*:
    `["references/return-validated-address-specified-address-or-partial-address.md"]` \
    *Trigger Condition*: Use when validating United States or Puerto Rico
    addresses and the user requires official USPS CASS certification or
    standardized USPS formatting. *Evidence Checkpoint*: HTTP POST request body
    includes `"enableUspsCass": true` and the JSON response returns
    CASS-processed `result.uspsData` and `result.address` fields.
-   [ ] **Determines the property classification of a validated address
    (business, residential, or PO Box) using the response's `metadata` flags.**
    Read
    [references/return-information-about-whether-validated-address-is-business-residence-or-po-box.md](https://www.gstatic.com/googlemapsplatform-agent-skills/address-validation-api-web-api/references/return-information-about-whether-validated-address-is-business-residence-or-po-box.md).
    *Dependencies*:
    `["references/return-validated-address-specified-address-or-partial-address.md"]` \
    *Trigger Condition*: Use when the user wants to check if a validated address
    is a residential location, commercial business, or PO Box (e.g., for
    shipping carrier selection). *Evidence Checkpoint*: JSON response payload
    inspected at `result.metadata` for boolean fields `business`, `residential`,
    and `poBox`.
-   [ ] **Retrieves detailed USPS delivery point metadata (such as DPV
    confirmation codes, carrier route, county, and RDI) for validated US and
    Puerto Rico addresses.** Read
    [references/return-united-states-postal-service-usps-delivery-metadata-validated-address.md](https://www.gstatic.com/googlemapsplatform-agent-skills/address-validation-api-web-api/references/return-united-states-postal-service-usps-delivery-metadata-validated-address.md).
    *Dependencies*:
    `["references/return-validated-address-specified-address-or-partial-address.md"]` \
    *Trigger Condition*: Use when the user needs granular USPS postal delivery
    metadata, DPV codes, carrier routes, or delivery point verification details
    for a US address. *Evidence Checkpoint*: JSON response payload includes the
    `result.uspsData` object containing `standardizedAddress` and
    `dpvConfirmation` properties.
-   [ ] **Requests and retrieves an English/Latin-script version
    (`englishLatinAddress`) of a validated address alongside the local language
    address.** Read
    [references/return-english-language-version-validated-address.md](https://www.gstatic.com/googlemapsplatform-agent-skills/address-validation-api-web-api/references/return-english-language-version-validated-address.md).
    *Dependencies*:
    `["references/return-validated-address-specified-address-or-partial-address.md"]` \
    *Trigger Condition*: Use when validating international or non-Latin script
    addresses and the user requires an English-language or Latin-script
    formatted representation. *Evidence Checkpoint*: HTTP POST request includes
    `languageOptions.returnEnglishLatinAddress: true` and the JSON response
    includes `result.englishLatinAddress`.
-   [ ] **Extracts the global and compound Plus Code for a validated address
    from the response's `geocode.plusCode` object.** Read
    [references/return-plus-code-validated-address.md](https://www.gstatic.com/googlemapsplatform-agent-skills/address-validation-api-web-api/references/return-plus-code-validated-address.md).
    *Dependencies*:
    `["references/return-validated-address-specified-address-or-partial-address.md"]` \
    *Trigger Condition*: Use when the user wants to obtain an Open Location Code
    (Plus Code) for the validated address. *Evidence Checkpoint*: JSON response
    payload contains `result.geocode.plusCode.globalCode` (and optionally
    `compoundCode`).
