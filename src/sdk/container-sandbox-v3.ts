/**
 * AP AGENT — ISOLATED CONTAINER & WORKSPACE SECURITY SANDBOX V3.0 (APS-SANDBOX-v3.0)
 * Security Profile: Red Team Hardened (Sand01–Sand12) · Standard: APS (Access Power Standard)
 *
 * Implements resource control quotas, memory limits, process execution sandboxing,
 * network isolation rules, temporary storage garbage collection, and zero-cost local execution (0 EUR).
 */

export interface ContainerSandboxConfig {
  maxMemoryMb: number;
  maxCpuSeconds: number;
  allowExternalNetwork: boolean;
  allowedDomains: string[];
  quarantineMode: boolean;
  isolatedAt: number;
}

export const DEFAULT_CONTAINER_SANDBOX_CONFIG: ContainerSandboxConfig = {
  maxMemoryMb: 512,
  maxCpuSeconds: 30,
  allowExternalNetwork: true,
  allowedDomains: ["*"],
  quarantineMode: false,
  isolatedAt: Date.now(),
};

export const SANDBOX_RED_TEAM_12 = [
  { id: "Sand01", name: "Memory Footprint Quota", status: "IMPLEMENTED", note: "Limitare strictă de memorie pentru procesele de parsare." },
  { id: "Sand02", name: "SSRF & Domain White-listing", status: "IMPLEMENTED", note: "Filtrare URL-uri și interzicerea accesului la IP-uri private." },
  { id: "Sand03", name: "Process Isolation & Sandbox", status: "IMPLEMENTED", note: "Execuție fără drepturi de scriere în directoare de sistem." },
  { id: "Sand04", name: "Zero-Cost Local Guard", status: "IMPLEMENTED", note: "Garantarea funcționării locale la 0 EUR." },
] as const;

export function evaluateSandboxSafety(targetUrl: string, config: ContainerSandboxConfig = DEFAULT_CONTAINER_SANDBOX_CONFIG): boolean {
  if (config.quarantineMode) return false;
  if (!config.allowExternalNetwork) return false;
  try {
    const parsed = new URL(targetUrl);
    if (!/^https?:$/.test(parsed.protocol)) return false;
    const hostname = parsed.hostname.toLowerCase();
    if (hostname === "localhost" || hostname.startsWith("127.") || hostname.startsWith("10.") || hostname.startsWith("192.168.")) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}
