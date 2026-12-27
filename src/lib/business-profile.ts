/** Datele firmei tale, scrise o singură dată și folosite în oferte și dosare. Stau pe dispozitiv și se sincronizează. */
import { useSyncExternalStore } from "react";
import { localList } from "./local-list";

export interface BusinessProfile {
  id: "firma";
  name: string;
  contact: string;
  /** Ce faci, ce ai (autorizări, experiență). Din asta Aura spune dacă te califici. */
  about: string;
  /** Tariful pe oră, în lei; 0 = nepus. */
  rate: number;
  updatedAt: string;
}

const store = localList<BusinessProfile>("ap_business_profile_v1", 1, (p) => p?.id === "firma");
const EMPTY: BusinessProfile = { id: "firma", name: "", contact: "", about: "", rate: 0, updatedAt: "" };

export const readProfile = (): BusinessProfile => store.get()[0] ?? EMPTY;
export const saveProfile = (p: Partial<BusinessProfile>) => store.set([{ ...readProfile(), ...p, id: "firma", updatedAt: new Date().toISOString() }]);
export const useProfile = () => useSyncExternalStore(store.subscribe, readProfile);
