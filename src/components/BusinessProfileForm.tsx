import { saveProfile, useProfile } from "../lib/business-profile";
import { field, label } from "./ui-kit";

/** Datele firmei, scrise o singură dată. Se salvează pe măsură ce le scrii. */
export function BusinessProfileForm({ rate = false }: { rate?: boolean }) {
  const p = useProfile();
  return (
    <div className="flex flex-col gap-3">
      <label className={label}>Numele firmei tale<input value={p.name} maxLength={120} onChange={(e) => saveProfile({ name: e.target.value })} className={field} /></label>
      <label className={label}>Contact (telefon, e-mail)<input value={p.contact} maxLength={160} onChange={(e) => saveProfile({ contact: e.target.value })} className={field} /></label>
      {rate ? (
        <label className={label}>Tariful tău pe oră, în lei<input type="number" inputMode="numeric" min={0} value={p.rate || ""} onChange={(e) => saveProfile({ rate: Math.max(0, Number(e.target.value) || 0) })} className={field} /></label>
      ) : (
        <label className={label}>
          Ce face firma, ce acte și ce experiență are
          <textarea rows={5} maxLength={4000} value={p.about} onChange={(e) => saveProfile({ about: e.target.value })} className={field} />
        </label>
      )}
    </div>
  );
}
