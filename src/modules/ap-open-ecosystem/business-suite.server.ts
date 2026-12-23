/**
 * PILLAR 5: Payments, CRM & Open-Source eSignature
 * (Stripe, Netopia Payments RO, HubSpot CRM, Pipedrive CRM, DocuSeal Open-Source)
 *
 * All providers are 100% optional, strictly server-side authenticated, and
 * gated through AP Connector Universal + AP Cost Guard.
 */

import {
  apConnectorUniversal,
  assertSafeServerConfiguredUrl,
  safeConnectorFetch,
} from "../../server/ap-connector-universal";
import type { BusinessProviderId, BusinessProviderStatus } from "./contracts";

const BUSINESS_META: Record<BusinessProviderId, { name: string; domain: BusinessProviderStatus["domain"] }> = {
  stripe: { name: "Stripe (Plăți & Facturi)", domain: "payments" },
  netopia: { name: "Netopia Payments (RO)", domain: "payments" },
  hubspot: { name: "HubSpot CRM", domain: "crm" },
  pipedrive: { name: "Pipedrive CRM", domain: "crm" },
  docuseal: { name: "DocuSeal (Semnătură Electronică OSS)", domain: "esign" },
};

export function getBusinessSuiteStatus(): {
  providers: BusinessProviderStatus[];
  costGuard: ReturnType<typeof apConnectorUniversal.getCostGuardSummary>;
} {
  const ids: BusinessProviderId[] = ["stripe", "netopia", "hubspot", "pipedrive", "docuseal"];
  const providers: BusinessProviderStatus[] = ids.map((id) => {
    const view = apConnectorUniversal.getConnectorView(id)!;
    const meta = BUSINESS_META[id];
    return {
      id,
      name: meta.name,
      domain: meta.domain,
      configured: view.configured,
      enabled: view.enabled,
      state: view.state,
      requiredEnv: view.requiredEnv,
      statusMessage: view.statusMessage,
    };
  });
  return {
    providers,
    costGuard: apConnectorUniversal.getCostGuardSummary(),
  };
}

export async function fetchStripeOverview() {
  const gate = apConnectorUniversal.assertCallable("stripe");
  if (!gate.ok) throw new Error(gate.error);

  const headers = {
    Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY!.trim()}`,
    Accept: "application/json",
  };

  const [balResp, invResp] = await Promise.all([
    safeConnectorFetch("https://api.stripe.com/v1/balance", { headers }),
    safeConnectorFetch("https://api.stripe.com/v1/invoices?limit=5", { headers }),
  ]);

  if (!balResp.ok) throw new Error(`Stripe balance HTTP ${balResp.status}.`);
  const bal = (await balResp.json()) as {
    livemode?: boolean;
    available?: Array<{ amount: number; currency: string }>;
    pending?: Array<{ amount: number; currency: string }>;
  };
  const invData = invResp.ok
    ? ((await invResp.json()) as {
        data?: Array<{
          id: string;
          number?: string;
          status?: string;
          amount_due?: number;
          currency?: string;
          customer_email?: string;
        }>;
      })
    : { data: [] };

  return {
    provider: "stripe",
    livemode: Boolean(bal.livemode),
    available: (bal.available || []).map((a) => ({
      amount: Number((a.amount / 100).toFixed(2)),
      currency: a.currency.toUpperCase(),
    })),
    pending: (bal.pending || []).map((p) => ({
      amount: Number((p.amount / 100).toFixed(2)),
      currency: p.currency.toUpperCase(),
    })),
    recentInvoices: (invData.data || []).map((inv) => ({
      id: inv.id,
      number: inv.number || inv.id,
      status: inv.status || "unknown",
      amountDue: Number(((inv.amount_due || 0) / 100).toFixed(2)),
      currency: (inv.currency || "eur").toUpperCase(),
      customerEmail: inv.customer_email || "",
    })),
  };
}

export async function fetchNetopiaStatus() {
  const gate = apConnectorUniversal.assertCallable("netopia");
  if (!gate.ok) throw new Error(gate.error);

  const isSandbox = String(process.env.NETOPIA_SANDBOX || "").toLowerCase() === "true";
  const endpoint = isSandbox
    ? "https://secure.sandbox.netopia-payments.com/payment/card/start"
    : "https://secure.netopia-payments.com/payment/card/start";
  const probe = await safeConnectorFetch(endpoint, { method: "OPTIONS" }).catch(() => null);
  return {
    provider: "netopia",
    mode: isSandbox ? "sandbox" : "live",
    gatewayReachable: Boolean(probe),
    posSignatureConfigured: Boolean(process.env.NETOPIA_POS_SIGNATURE?.trim()),
    endpointHost: new URL(endpoint).hostname,
  };
}

export async function fetchHubSpotContacts() {
  const gate = apConnectorUniversal.assertCallable("hubspot");
  if (!gate.ok) throw new Error(gate.error);

  const resp = await safeConnectorFetch(
    "https://api.hubapi.com/crm/v3/objects/contacts?limit=8&properties=firstname,lastname,email,company",
    {
      headers: {
        Authorization: `Bearer ${process.env.HUBSPOT_ACCESS_TOKEN!.trim()}`,
        Accept: "application/json",
      },
    }
  );
  if (!resp.ok) throw new Error(`HubSpot CRM HTTP ${resp.status}.`);
  const data = (await resp.json()) as {
    results?: Array<{ id: string; properties?: Record<string, string | null> }>;
  };
  return {
    provider: "hubspot",
    contacts: (data.results || []).map((c) => ({
      id: c.id,
      name: `${c.properties?.firstname || ""} ${c.properties?.lastname || ""}`.trim() || "Contact HubSpot",
      email: c.properties?.email || "",
      company: c.properties?.company || "",
    })),
  };
}

export async function fetchPipedriveDeals() {
  const gate = apConnectorUniversal.assertCallable("pipedrive");
  if (!gate.ok) throw new Error(gate.error);

  const token = process.env.PIPEDRIVE_API_TOKEN!.trim();
  const resp = await safeConnectorFetch(
    `https://api.pipedrive.com/v1/deals?limit=8&status=open&api_token=${encodeURIComponent(token)}`,
    { headers: { Accept: "application/json" } }
  );
  if (!resp.ok) throw new Error(`Pipedrive API HTTP ${resp.status}.`);
  const data = (await resp.json()) as {
    data?: Array<{ id: number; title?: string; value?: number; currency?: string; org_name?: string; status?: string }>;
  };
  return {
    provider: "pipedrive",
    deals: (data.data || []).map((d) => ({
      id: String(d.id),
      title: d.title || "Oportunitate Pipedrive",
      value: Number(d.value || 0),
      currency: d.currency || "EUR",
      organization: d.org_name || "",
      status: d.status || "open",
    })),
  };
}

export async function fetchDocuSealTemplates() {
  const gate = apConnectorUniversal.assertCallable("docuseal");
  if (!gate.ok) throw new Error(gate.error);

  const base = process.env.DOCUSEAL_URL?.trim()
    ? assertSafeServerConfiguredUrl(process.env.DOCUSEAL_URL.trim(), true).toString().replace(/\/+$/, "")
    : "https://api.docuseal.co";

  const resp = await safeConnectorFetch(`${base}/templates?limit=10`, {
    headers: {
      "X-Auth-Token": process.env.DOCUSEAL_API_KEY!.trim(),
      Accept: "application/json",
    },
  });
  if (!resp.ok) throw new Error(`DocuSeal API HTTP ${resp.status}.`);
  const raw = (await resp.json()) as
    | { data?: Array<{ id: number; name?: string; created_at?: string; slug?: string }> }
    | Array<{ id: number; name?: string; created_at?: string; slug?: string }>;
  const list = Array.isArray(raw) ? raw : raw.data || [];
  return {
    provider: "docuseal",
    host: new URL(base).hostname,
    templates: list.slice(0, 10).map((t) => ({
      id: String(t.id),
      name: t.name || `Șablon #${t.id}`,
      slug: t.slug || "",
      createdAt: t.created_at || "",
    })),
  };
}
