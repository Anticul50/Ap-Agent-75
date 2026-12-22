/**
 * AP AGENT — DATA VERIFICATION RUNTIME (Server-Side)
 * Executes cryptographic integrity checks, claim verification, and trust scoring.
 */

import { verifyExtractedDocument, VerificationReport } from "../sdk/verification-engine-v3";
import { UniversalExtractionContract } from "../sdk/deep-content-extraction-v3";

export function executeVerificationPipeline(extraction: UniversalExtractionContract): VerificationReport {
  return verifyExtractedDocument(extraction);
}
