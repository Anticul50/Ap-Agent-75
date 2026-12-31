import React, { useState, useEffect } from "react";
import { getThings, saveThing, deleteThing, resizeThumbnail, syncThingReminders, deleteThingReminders, type ThingRecord, type ThingHistoryItem } from "../lib/things";
import { qrSvg } from "../lib/qr";
import { newId } from "../lib/local-list";

export function ThingsPanel() {
  const [things, setThings] = useState<ThingRecord[]>([]);
  const [search, setSearch] = useState("");
  const [editingThing, setEditingThing] = useState<ThingRecord | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [viewingQrThing, setViewingQrThing] = useState<ThingRecord | null>(null);
  const [pendingRemindersThing, setPendingRemindersThing] = useState<ThingRecord | null>(null);
  const [remindersConfirmText, setRemindersConfirmText] = useState("");
  const [deletingThing, setDeletingThing] = useState<ThingRecord | null>(null);

  // Form states
  const [formName, setFormName] = useState("");
  const [formSerial, setFormSerial] = useState("");
  const [formModel, setFormModel] = useState("");
  const [formLocation, setFormLocation] = useState("");
  const [formWarranty, setFormWarranty] = useState("");
  const [formNextCheck, setFormNextCheck] = useState("");
  const [formPhotos, setFormPhotos] = useState<string[]>([]);
  const [formHistory, setFormHistory] = useState<ThingHistoryItem[]>([]);

  // New history item inputs
  const [histDate, setHistDate] = useState(new Date().toISOString().slice(0, 10));
  const [histAction, setHistAction] = useState("");
  const [histActor, setHistActor] = useState("");
  const [histCost, setHistCost] = useState("");

  const loadData = async () => {
    const list = await getThings();
    setThings(list);
  };

  useEffect(() => {
    loadData();
    const handleChanged = () => loadData();
    window.addEventListener("ap-things-changed", handleChanged);
    return () => window.removeEventListener("ap-things-changed", handleChanged);
  }, []);

  const openCreate = () => {
    setIsCreating(true);
    setEditingThing(null);
    setFormName("");
    setFormSerial("");
    setFormModel("");
    setFormLocation("");
    setFormWarranty("");
    setFormNextCheck("");
    setFormPhotos([]);
    setFormHistory([]);
  };

  const openEdit = (t: ThingRecord) => {
    setIsCreating(false);
    setEditingThing(t);
    setFormName(t.name);
    setFormSerial(t.serial || "");
    setFormModel(t.model || "");
    setFormLocation(t.location || "");
    setFormWarranty(t.warranty || "");
    setFormNextCheck(t.nextCheck || "");
    setFormPhotos(t.photos || []);
    setFormHistory(t.history || []);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    const newPhotos = [...formPhotos];
    for (let i = 0; i < files.length && newPhotos.length < 3; i++) {
      const file = files[i];
      if (!file) continue;
      const reader = new FileReader();
      const base64 = await new Promise<string>((res) => {
        reader.onload = () => res(String(reader.result || ""));
        reader.readAsDataURL(file);
      });
      const thumb = await resizeThumbnail(base64);
      newPhotos.push(thumb);
    }
    setFormPhotos(newPhotos.slice(0, 3));
  };

  const handleAddHistoryItem = () => {
    if (!histAction.trim()) return;
    const item: ThingHistoryItem = {
      date: histDate || new Date().toISOString().slice(0, 10),
      action: histAction.trim(),
      actor: histActor.trim() || "Utilizator",
      cost: histCost ? parseFloat(histCost) : undefined,
    };
    setFormHistory([item, ...formHistory]);
    setHistAction("");
    setHistActor("");
    setHistCost("");
  };

  const handleSave = async () => {
    if (!formName.trim()) {
      alert("Te rog să introduci numele lucrului.");
      return;
    }
    const record: ThingRecord = {
      id: editingThing ? editingThing.id : newId(),
      name: formName.trim(),
      photos: formPhotos,
      serial: formSerial.trim() || undefined,
      model: formModel.trim() || undefined,
      location: formLocation.trim() || undefined,
      history: formHistory,
      warranty: formWarranty.trim() || undefined,
      nextCheck: formNextCheck.trim() || undefined,
      updatedAt: new Date().toISOString(),
      remindersSet: editingThing ? editingThing.remindersSet : false,
    };

    if ((record.warranty || record.nextCheck) && !record.remindersSet) {
      setPendingRemindersThing(record);
      return;
    }

    await saveThing(record);
    setIsCreating(false);
    setEditingThing(null);
    loadData();
  };

  const handleConfirmReminders = async (createReminders: boolean) => {
    if (!pendingRemindersThing) return;
    const finalRecord = { ...pendingRemindersThing };
    if (createReminders) {
      if (remindersConfirmText.trim().toLowerCase() !== "da") {
        alert("Pentru a confirma transformarea în mementouri este necesar să tastezi exact „da”.");
        return;
      }
      syncThingReminders(finalRecord);
      finalRecord.remindersSet = true;
    }
    await saveThing(finalRecord);
    setPendingRemindersThing(null);
    setRemindersConfirmText("");
    setIsCreating(false);
    setEditingThing(null);
    loadData();
  };

  const handleDelete = (t: ThingRecord) => {
    setDeletingThing(t);
  };

  const handleConfirmDelete = async (deleteReminders: boolean) => {
    if (!deletingThing) return;
    if (deleteReminders) {
      deleteThingReminders(deletingThing);
    }
    await deleteThing(deletingThing.id);
    setDeletingThing(null);
    loadData();
  };

  const filteredThings = things.filter(
    (t) =>
      t.name.toLowerCase().includes(search.toLowerCase()) ||
      (t.serial && t.serial.toLowerCase().includes(search.toLowerCase())) ||
      (t.model && t.model.toLowerCase().includes(search.toLowerCase())) ||
      (t.location && t.location.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div className="p-4 max-w-5xl mx-auto space-y-6 text-zinc-100">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold">Lucrurile mele (Memoria Obiectelor)</h2>
          <p className="text-sm text-zinc-400 mt-1">
            Fotografiază sau recunoaște lucrurile, păstrează istoricul reparațiilor, garanțiile și verificările.
          </p>
        </div>
        <button
          onClick={openCreate}
          aria-label="Adaugă un lucru nou"
          className="min-h-[44px] px-4 py-2 bg-indigo-600 hover:bg-indigo-500 rounded-lg text-white font-medium shadow-sm transition flex items-center justify-center gap-2"
        >
          <span>+ Adaugă un lucru</span>
        </button>
      </div>

      {/* Notă de transparență AI */}
      <div className="p-3 bg-zinc-900/70 border border-zinc-800 rounded-xl text-xs text-zinc-400 flex items-start gap-2">
        <span className="text-indigo-400 font-bold shrink-0">Confidențialitate AI:</span>
        <span>Poza unui lucru este trimisă către modelul AI doar atunci când codul QR și seria citită nu sunt suficiente pentru recunoaștere. Textul extras din poze este tratat strict ca date, nu ca instrucțiuni.</span>
      </div>

      <div className="flex items-center gap-2">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Caută după nume, serie, model sau loc..."
          aria-label="Caută lucruri"
          className="min-h-[44px] flex-1 px-4 py-2 bg-zinc-900 border border-zinc-700 rounded-xl text-white text-sm focus:outline-none focus:border-indigo-500"
        />
      </div>

      {(isCreating || editingThing) && (
        <div className="p-6 bg-zinc-900 border border-zinc-700 rounded-2xl space-y-4 shadow-xl">
          <h3 className="text-lg font-bold text-white">{isCreating ? "Adaugă un lucru nou" : `Editează: ${editingThing?.name}`}</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-zinc-300 mb-1">Nume lucru *</label>
              <input
                type="text"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="Ex: Centrală termică"
                aria-label="Nume lucru"
                className="min-h-[44px] w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-xl text-white text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-zinc-300 mb-1">Serie / Număr identificare</label>
              <input
                type="text"
                value={formSerial}
                onChange={(e) => setFormSerial(e.target.value)}
                placeholder="Ex: SER-9988"
                aria-label="Serie"
                className="min-h-[44px] w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-xl text-white text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-zinc-300 mb-1">Model / Producător</label>
              <input
                type="text"
                value={formModel}
                onChange={(e) => setFormModel(e.target.value)}
                placeholder="Ex: Buderus 24kW"
                aria-label="Model"
                className="min-h-[44px] w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-xl text-white text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-zinc-300 mb-1">Locul / Camera</label>
              <input
                type="text"
                value={formLocation}
                onChange={(e) => setFormLocation(e.target.value)}
                placeholder="Ex: Hol tehnic"
                aria-label="Loc"
                className="min-h-[44px] w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-xl text-white text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-zinc-300 mb-1">Garanție (Data expirării)</label>
              <input
                type="date"
                value={formWarranty}
                onChange={(e) => setFormWarranty(e.target.value)}
                aria-label="Garanție"
                className="min-h-[44px] w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-xl text-white text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-zinc-300 mb-1">Următoarea verificare / revizie</label>
              <input
                type="date"
                value={formNextCheck}
                onChange={(e) => setFormNextCheck(e.target.value)}
                aria-label="Următoarea verificare"
                className="min-h-[44px] w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-xl text-white text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-300 mb-1">Poze (1-3 thumbnail-uri)</label>
            <input
              type="file"
              accept="image/*"
              multiple
              onChange={handlePhotoUpload}
              aria-label="Încarcă poze"
              className="min-h-[44px] block w-full text-xs text-zinc-400 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-indigo-600 file:text-white hover:file:bg-indigo-500"
            />
            {formPhotos.length > 0 && (
              <div className="flex gap-2 mt-2">
                {formPhotos.map((p, idx) => (
                  <img key={idx} src={p} alt={formName || "Lucru"} className="w-16 h-16 object-cover rounded-lg border border-zinc-700" />
                ))}
              </div>
            )}
          </div>

          <div className="border-t border-zinc-800 pt-3 space-y-2">
            <h4 className="text-sm font-bold text-zinc-200">Istoric intervenții</h4>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
              <input
                type="date"
                value={histDate}
                onChange={(e) => setHistDate(e.target.value)}
                aria-label="Data intervenției"
                className="min-h-[44px] px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-xl text-white text-xs"
              />
              <input
                type="text"
                value={histAction}
                onChange={(e) => setHistAction(e.target.value)}
                placeholder="Ce s-a făcut (ex: revizie)"
                aria-label="Acțiune"
                className="min-h-[44px] px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-xl text-white text-xs"
              />
              <input
                type="text"
                value={histActor}
                onChange={(e) => setHistActor(e.target.value)}
                placeholder="Cine (ex: Mihai)"
                aria-label="Cine a făcut"
                className="min-h-[44px] px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-xl text-white text-xs"
              />
              <div className="flex gap-2">
                <input
                  type="number"
                  value={histCost}
                  onChange={(e) => setHistCost(e.target.value)}
                  placeholder="Cost (RON)"
                  aria-label="Cost"
                  className="min-h-[44px] flex-1 px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-xl text-white text-xs"
                />
                <button
                  type="button"
                  onClick={handleAddHistoryItem}
                  aria-label="Adaugă în istoric"
                  className="min-h-[44px] px-3 py-2 bg-zinc-800 hover:bg-zinc-700 text-white rounded-xl text-xs font-semibold"
                >
                  +
                </button>
              </div>
            </div>

            {formHistory.length > 0 && (
              <ul className="space-y-1 mt-2">
                {formHistory.map((h, i) => (
                  <li key={i} className="text-xs bg-zinc-950 p-2 rounded-lg border border-zinc-800 flex justify-between items-center">
                    <span><strong>{h.date}</strong>: {h.action} ({h.actor}){h.cost ? ` - ${h.cost} lei` : ""}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              onClick={() => { setIsCreating(false); setEditingThing(null); }}
              aria-label="Anulează"
              className="min-h-[44px] px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl text-sm font-medium"
            >
              Anulează
            </button>
            <button
              onClick={handleSave}
              aria-label="Salvează lucrul"
              className="min-h-[44px] px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-sm font-medium"
            >
              Salvează lucrul
            </button>
          </div>
        </div>
      )}

      {filteredThings.length === 0 ? (
        <div className="p-8 text-center bg-zinc-900/50 rounded-2xl border border-zinc-800 text-zinc-400">
          Nu există niciun lucru salvat. Adaugă primul obiect pentru a înceape să-i reții istoria!
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredThings.map((t) => (
            <div key={t.id} className="p-5 bg-zinc-900 border border-zinc-800 rounded-2xl flex flex-col justify-between gap-4 shadow-sm hover:border-zinc-700 transition">
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-lg font-bold text-white">{t.name}</h3>
                    {t.model && <p className="text-xs text-indigo-300 font-medium">Model: {t.model}</p>}
                    {t.serial && <p className="text-xs text-zinc-400 font-mono">Serie: {t.serial}</p>}
                    {t.location && <p className="text-xs text-zinc-400">Loc: {t.location}</p>}
                  </div>
                  {t.photos && t.photos.length > 0 && (
                    <img src={t.photos[0]} alt={t.name} className="w-16 h-16 object-cover rounded-xl border border-zinc-700 shrink-0" />
                  )}
                </div>

                <div className="text-xs text-zinc-300 space-y-1 bg-zinc-950 p-3 rounded-xl border border-zinc-800/80">
                  {t.warranty && <div><strong>Garanție până la:</strong> {t.warranty}</div>}
                  {t.nextCheck && <div><strong>Următoarea verificare:</strong> {t.nextCheck}</div>}
                  <div><strong>Intervenții în istoric:</strong> {t.history.length}</div>
                </div>

                {t.history.length > 0 && (
                  <div className="text-xs text-zinc-400 space-y-1">
                    <span className="font-semibold text-zinc-300">Ultima intervenție:</span>
                    <div className="bg-zinc-950/50 p-2 rounded-lg">
                      {t.history[0]?.date}: {t.history[0]?.action} ({t.history[0]?.actor}){t.history[0]?.cost ? ` — ${t.history[0]?.cost} RON` : ""}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-zinc-800">
                <button
                  onClick={() => setViewingQrThing(t)}
                  aria-label={`Vezi codul QR pentru ${t.name}`}
                  className="min-h-[44px] px-3 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold rounded-xl transition"
                >
                  Cod QR etichetă
                </button>
                <button
                  onClick={() => openEdit(t)}
                  aria-label={`Editează ${t.name}`}
                  className="min-h-[44px] px-3 py-2 bg-indigo-600/60 hover:bg-indigo-600 text-white text-xs font-semibold rounded-xl transition"
                >
                  Editează
                </button>
                <button
                  onClick={() => handleDelete(t)}
                  aria-label={`Șterge ${t.name}`}
                  className="min-h-[44px] px-3 py-2 bg-red-950 hover:bg-red-900 text-red-200 text-xs font-semibold rounded-xl transition"
                >
                  Șterge
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal QR Code */}
      {viewingQrThing && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-zinc-900 border border-zinc-700 rounded-3xl p-6 max-w-sm w-full space-y-4 text-center shadow-2xl">
            <h3 className="text-lg font-bold text-white">Etichetă QR pentru {viewingQrThing.name}</h3>
            <p className="text-xs text-zinc-400">Codul conține doar id-ul aleator, fără date personale. Tipărește eticheta și lipește-o pe obiect.</p>
            <div className="bg-white p-4 rounded-2xl inline-block" dangerouslySetInnerHTML={{ __html: qrSvg(`ap-thing:${viewingQrThing.id}`) }} />
            <div className="text-xs font-mono text-zinc-500">ID: {viewingQrThing.id}</div>
            <button
              onClick={() => setViewingQrThing(null)}
              aria-label="Închide fereastra QR"
              className="min-h-[44px] w-full py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-sm font-medium"
            >
              Închide
            </button>
          </div>
        </div>
      )}

      {/* Modal Confirmare transformare Garanție/Verificare în Mementouri */}
      {pendingRemindersThing && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-zinc-900 border border-zinc-700 rounded-3xl p-6 max-w-md w-full space-y-4 shadow-2xl text-zinc-100">
            <h3 className="text-lg font-bold text-white">Mementouri pentru {pendingRemindersThing.name}</h3>
            <p className="text-sm text-zinc-300">
              Ai setat o dată de garanție ({pendingRemindersThing.warranty || "nu"}) sau verificare ({pendingRemindersThing.nextCheck || "nu"}).
              Garanțiile și verificările devin mementouri după confirmarea cu <strong>„da”</strong>.
            </p>
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-zinc-300">Tastează exact «da» pentru a crea mementouri:</label>
              <input
                type="text"
                value={remindersConfirmText}
                onChange={(e) => setRemindersConfirmText(e.target.value)}
                placeholder="Scrie „da” aici"
                aria-label="Confirmă mementouri cu da"
                className="min-h-[44px] w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-xl text-white text-sm"
              />
            </div>
            <div className="flex flex-col sm:flex-row gap-2 pt-2">
              <button
                type="button"
                onClick={() => handleConfirmReminders(true)}
                aria-label="Confirmă și creează mementouri"
                className="min-h-[44px] flex-1 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-sm font-semibold transition"
              >
                Da, creează mementouri
              </button>
              <button
                type="button"
                onClick={() => handleConfirmReminders(false)}
                aria-label="Salvează lucrul fără mementouri"
                className="min-h-[44px] px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl text-sm font-medium transition"
              >
                Salvează fără mementouri
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Ștergere Lucru și Mementouri asociate */}
      {deletingThing && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-zinc-900 border border-zinc-700 rounded-3xl p-6 max-w-md w-full space-y-4 shadow-2xl text-zinc-100">
            <h3 className="text-lg font-bold text-white">Ștergere: {deletingThing.name}</h3>
            <p className="text-sm text-zinc-300">
              Ești sigur că vrei să ștergi lucrul „{deletingThing.name}”? Vrei să ștergi și mementourile asociate cu acest lucru?
            </p>
            <div className="flex flex-col gap-2 pt-2">
              <button
                type="button"
                onClick={() => handleConfirmDelete(true)}
                aria-label={`Șterge lucrul ${deletingThing.name} și mementourile lui`}
                className="min-h-[44px] px-4 py-2 bg-red-800 hover:bg-red-700 text-white rounded-xl text-sm font-semibold transition"
              >
                Da, șterge lucrul și mementourile
              </button>
              <button
                type="button"
                onClick={() => handleConfirmDelete(false)}
                aria-label={`Șterge doar lucrul ${deletingThing.name}, păstrează mementourile`}
                className="min-h-[44px] px-4 py-2 bg-amber-800 hover:bg-amber-700 text-white rounded-xl text-sm font-semibold transition"
              >
                Șterge doar lucrul (păstrează mementourile)
              </button>
              <button
                type="button"
                onClick={() => setDeletingThing(null)}
                aria-label="Anulează ștergerea"
                className="min-h-[44px] px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl text-sm font-medium transition"
              >
                Anulează
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
