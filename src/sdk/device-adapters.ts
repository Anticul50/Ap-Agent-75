import { requestPhoneResourceAccess } from "../lib/device-bridge";
import type { DeviceActionRequest, DeviceActionResult, DeviceAdapter } from "./types";

/**
 * Browser Web APIs adapter (Contact Picker, Geolocation, Clipboard, File Picker).
 * Never fakes unavailable Android telephony/accessibility intents.
 */
export class BrowserDeviceAdapter implements DeviceAdapter {
  public readonly id = "ap-browser-device-bridge";
  public readonly runtime = "browser" as const;

  public supportsResource(resource: DeviceActionRequest["resource"]): boolean {
    return (
      resource === "contacts" ||
      resource === "location" ||
      resource === "clipboard" ||
      resource === "files"
    );
  }

  public async execute(req: DeviceActionRequest): Promise<DeviceActionResult> {
    if (req.resource === "android_intent") {
      return {
        ok: false,
        runtime: "unavailable",
        summary:
          "Comenzile Android native (OpenPhoneUse / AccessibilityService / Intent dialer/SMS/alarmă) nu pot fi executate dintr-un browser standard.",
        nativeRequirement:
          "Necesită aplicația Android nativă (APAgentNativeBridge + OpenPhoneUse AccessibilityService).",
      };
    }

    const res = await requestPhoneResourceAccess(req.resource);
    return {
      ok: res.ok,
      runtime: res.ok ? "browser" : "unavailable",
      summary: res.summary,
      data: res.data,
    };
  }
}

/**
 * Clean-room bridge contract compatible with OpenPhoneUse & Google ADK Kotlin
 * (`APAgentNativeBridge.dispatchAndroidIntent`). Invokes window.APAgentNativeBridge when hosted in Android WebView.
 */
export class OpenPhoneUseBridgeAdapter implements DeviceAdapter {
  public readonly id = "openphoneuse-android-bridge";
  public readonly runtime = "native-android" as const;

  private getNativeBridge(): {
    dispatchAndroidIntent?: (action: string, target: string, details: string) => string;
  } | null {
    if (typeof window === "undefined") return null;
    const bridge = (window as any).APAgentNativeBridge;
    return bridge && typeof bridge.dispatchAndroidIntent === "function" ? bridge : null;
  }

  public supportsResource(resource: DeviceActionRequest["resource"]): boolean {
    if (resource === "android_intent") return Boolean(this.getNativeBridge());
    return false;
  }

  public async execute(req: DeviceActionRequest): Promise<DeviceActionResult> {
    const bridge = this.getNativeBridge();
    if (!bridge?.dispatchAndroidIntent) {
      return {
        ok: false,
        runtime: "unavailable",
        summary:
          "Bridge-ul nativ Android / OpenPhoneUse nu este montat în mediul curent web.",
        nativeRequirement:
          "Rulează în containerul Android APK cu permisiunile Accessibility / Intent aprobate de utilizator.",
      };
    }

    const raw = bridge.dispatchAndroidIntent(
      req.action || "INSPECT",
      req.target || "",
      req.details || ""
    );
    return {
      ok: true,
      runtime: "native-android",
      summary: raw || "Comandă Android executată via OpenPhoneUse / APAgentNativeBridge.",
      data: raw,
    };
  }
}
