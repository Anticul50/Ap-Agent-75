/** Alege piesele unui ecran. Modelul nu primește și nu scrie datele: spune doar de unde să le ia aplicația (src/lib/dynamic-screen.ts verifică tot). */
import type { Request, Response } from "express";
import { askAi } from "../lib/ai.server";

const SYSTEM = [
  "Faci planul unui ecran mic pentru utilizator, din piese gata făcute. Răspunzi doar cu JSON: {\"title\":\"...\",\"pieces\":[...]}.",
  "Piese: {type:heading|text,text} {type:checklist,label,items:[...]} {type:data,source,view:list|table|number|chart,label,period?,query?} {type:field|date,name,label} {type:choice,name,label,options:[...]} {type:slider,name,label,min,max} {type:button,label,action:{type,...}}.",
  "source: tasks, reminders, calendar, things (lucruri, garanții, reparații), offers, invoices (facturi neîncasate), money (venituri și cheltuieli), conversation (cere query). period: azi, maine, saptamana, luna. query: numele persoanei sau subiectul, un cuvânt sau două.",
  "Cifrele, listele și tabelele cu datele utilizatorului vin NUMAI prin data. Nu scrii în text sau checklist nicio informație despre el pe care nu ți-a dat-o în cerere; checklist este pentru pași sau întrebări propuse de tine.",
  "Acțiuni pentru butoane: add_task {title,dueDate}, add_reminder {title,remindAt \"AAAA-LL-ZZTHH:mm\"}, create_calendar_event {title,startIso}, whatsapp_message {to,value}, gmail_draft {to,subject,body}, finance_add {kind,amount,party}, thing_add {title,value}. Un câmp completat de utilizator intră în acțiune ca {{nume}}.",
  "Pui butoane doar dacă ajută la cerere, cel mult 3. Cel mult 10 piese, cele mai utile sus. Fără linkuri, imagini, HTML sau cod. name: litere mici, fără diacritice și spații.",
  "Scrii scurt, în română, cu diacritice.",
].join("\n");

export async function screenPlanRoute(req: Request, res: Response, ask: typeof askAi = askAi): Promise<void> {
  const query = String(req.body?.query || "").trim().slice(0, 300);
  if (!query) return void res.status(400).json({ error: "Spune-mi pentru ce e ecranul." });
  const have = (Array.isArray(req.body?.have) ? req.body.have : []).slice(0, 12).map((x: unknown) => String(x).slice(0, 40)).join(", ");
  try {
    const out = await ask({
      systemInstruction: SYSTEM,
      messages: [{ role: "user", content: `CEREREA: ${query}\nAZI: ${String(req.body?.today || "").slice(0, 10)}\nCÂTE RÂNDURI SUNT ÎN FIECARE SURSĂ: ${have || "necunoscut"}` }],
      responseFormat: "json",
      temperature: 0.2,
      maxTokens: 1400,
      taskId: "plan-ecran",
    });
    res.json(JSON.parse(out.text.slice(out.text.indexOf("{"), out.text.lastIndexOf("}") + 1)));
  } catch (e: any) {
    res.status(e?.budgetBlocked ? 402 : 502).json({ error: e instanceof SyntaxError ? "Modelul nu a dat un ecran bun" : e?.message || "Nu am putut face ecranul acum" });
  }
}
