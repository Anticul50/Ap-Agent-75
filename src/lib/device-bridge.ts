export type DeviceResourceType = "contacts" | "location" | "clipboard" | "files";

export interface DeviceAccessResult {
  ok: boolean;
  resource: DeviceResourceType;
  summary: string;
  data?: any;
  requiresPermissionOrUnsupported?: boolean;
}

export async function requestPhoneResourceAccess(
  resource: DeviceResourceType
): Promise<DeviceAccessResult> {
  if (typeof window === "undefined") {
    return {
      ok: false,
      resource,
      summary: "Accesul la dispozitiv este disponibil doar în browserul telefonului sau desktopului.",
      requiresPermissionOrUnsupported: true,
    };
  }

  if (resource === "contacts") {
    const navAny = navigator as any;
    if (navAny.contacts && typeof navAny.contacts.select === "function") {
      try {
        const props = ["name", "tel", "email"];
        const selected = await navAny.contacts.select(props, { multiple: true });
        if (!Array.isArray(selected) || selected.length === 0) {
          return {
            ok: false,
            resource,
            summary: "Nu a fost selectat niciun contact din agendă.",
          };
        }
        const formatted = selected.map((c: any) => ({
          name: Array.isArray(c.name) ? c.name[0] : c.name || "Fără nume",
          tel: Array.isArray(c.tel) ? c.tel[0] : c.tel || "",
          email: Array.isArray(c.email) ? c.email[0] : c.email || "",
        }));
        return {
          ok: true,
          resource,
          summary: `Am importat ${formatted.length} contact(e) din agenda telefonului cu permisiunea ta.`,
          data: formatted,
        };
      } catch (err: any) {
        return {
          ok: false,
          resource,
          summary: "Accesul la contacte a fost anulat sau refuzat de utilizator.",
          requiresPermissionOrUnsupported: true,
        };
      }
    }
    return {
      ok: false,
      resource,
      summary:
        "Browserul curent nu suportă Contact Picker API (funcționează nativ în Chrome pe Android când aplicația este instalată ca PWA).",
      requiresPermissionOrUnsupported: true,
    };
  }

  if (resource === "location") {
    if (!navigator.geolocation) {
      return {
        ok: false,
        resource,
        summary: "Geolocalizarea nu este suportată pe acest dispozitiv.",
        requiresPermissionOrUnsupported: true,
      };
    }
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          resolve({
            ok: true,
            resource,
            summary: `Locație obținută: lat ${pos.coords.latitude.toFixed(4)}, lon ${pos.coords.longitude.toFixed(4)} (precizie ~${Math.round(pos.coords.accuracy)}m).`,
            data: {
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
              accuracyMeters: Math.round(pos.coords.accuracy),
            },
          });
        },
        (err) => {
          resolve({
            ok: false,
            resource,
            summary:
              err.code === 1
                ? "Accesul la locația telefonului a fost refuzat din setări."
                : "Nu s-a putut determina locația curentă.",
            requiresPermissionOrUnsupported: true,
          });
        },
        { enableHighAccuracy: false, timeout: 7000, maximumAge: 60000 }
      );
    });
  }

  if (resource === "clipboard") {
    if (!navigator.clipboard || typeof navigator.clipboard.readText !== "function") {
      return {
        ok: false,
        resource,
        summary: "Citirea clipboard-ului nu este permisă automat în acest browser.",
        requiresPermissionOrUnsupported: true,
      };
    }
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        return {
          ok: false,
          resource,
          summary: "Clipboard-ul telefonului este gol.",
        };
      }
      return {
        ok: true,
        resource,
        summary: `Text preluat din clipboard (${text.trim().length} caractere).`,
        data: { text: text.trim().slice(0, 2000) },
      };
    } catch {
      return {
        ok: false,
        resource,
        summary: "Browserul cere permisiunea explicită pentru citirea clipboard-ului.",
        requiresPermissionOrUnsupported: true,
      };
    }
  }

  return {
    ok: true,
    resource: "files",
    summary: "Folosește scannerul local de documente sau încărcarea de fișiere pentru a analiza fișiere din telefon 100% privat.",
  };
}
