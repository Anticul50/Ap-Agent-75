import React, { useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, Plus, Scale, Trash2 } from "lucide-react";

type QuestionKind = "yes_no" | "choice" | "score";

interface DecisionQuestionDraft {
  id: string;
  key: string;
  kind: QuestionKind;
  prompt: string;
  choices: string;
}

export function GeminiDecisionsPanel() {
  const [inputText, setInputText] = useState(
    "Contract de furnizare echipamente accesibile: livrare în 14 zile, garanție 24 de luni, plată 50% avans și 50% la recepție."
  );
  const [questions, setQuestions] = useState<DecisionQuestionDraft[]>([
    {
      id: "q1",
      key: "are_garantie_24_luni",
      kind: "yes_no",
      prompt: "Textul include o garanție de cel puțin 24 de luni?",
      choices: "",
    },
    {
      id: "q2",
      key: "nivel_risc_plata",
      kind: "choice",
      prompt: "Care este riscul termenelor de plată?",
      choices: "scazut, mediu, ridicat",
    },
  ]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    model: string;
    outputTokens: number;
    answers: Record<string, any>;
  } | null>(null);

  const handleAddQuestion = () => {
    const idx = questions.length + 1;
    setQuestions((prev) => [
      ...prev,
      {
        id: `q-${Date.now()}`,
        key: `intrebare_${idx}`,
        kind: "yes_no",
        prompt: "",
        choices: "",
      },
    ]);
  };

  const handleRemoveQuestion = (id: string) => {
    setQuestions((prev) => prev.filter((q) => q.id !== id));
  };

  const handleEvaluate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResult(null);
    const cleanInput = inputText.trim();
    if (!cleanInput) {
      setError("Introdu textul sau situația de evaluat.");
      return;
    }

    const questionsPayload: Record<string, any> = {};
    for (const q of questions) {
      const key = q.key.trim().replace(/\s+/g, "_");
      const prompt = q.prompt.trim();
      if (!key || !prompt) continue;

      if (q.kind === "yes_no") {
        questionsPayload[key] = { type: "boolean", question: prompt };
      } else if (q.kind === "choice") {
        const opts = q.choices
          .split(",")
          .map((c) => c.trim())
          .filter(Boolean);
        if (opts.length < 2) {
          setError(`Întrebarea „${key}” (alegere) are nevoie de cel puțin 2 opțiuni separate prin virgulă.`);
          return;
        }
        questionsPayload[key] = { type: "choice", question: prompt, choices: opts };
      } else {
        questionsPayload[key] = { type: "score", question: prompt, min: 0, max: 10 };
      }
    }

    if (Object.keys(questionsPayload).length === 0) {
      setError("Completează cel puțin o întrebare validă (cheie și enunț).");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/decisions/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input: cleanInput, questions: questionsPayload }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data?.error || "Evaluarea decizională a eșuat.");
      }
      setResult({
        model: data.model || "gemini-decision-2",
        outputTokens: Number(data.outputTokens ?? 0),
        answers: data.answers || {},
      });
    } catch (err: any) {
      setError(err?.message || "Nu am putut evalua decizia.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <section
      aria-label="Evaluare decizională Gemini Decisions"
      className="p-4 sm:p-5 bg-[#0f0b1e] border border-purple-900/50 rounded-2xl flex flex-col gap-4 text-white text-sm overflow-x-hidden"
    >
      <div className="flex items-start gap-3 border-b border-purple-900/40 pb-4">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-violet-600 to-cyan-600 flex items-center justify-center shrink-0">
          <Scale className="w-5 h-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h3 className="text-base font-bold text-white">Gemini Decisions (evaluare calibrată)</h3>
          <p className="text-sm text-purple-200/85">
            Trimite textul și întrebările la ruta <code>/api/decisions/evaluate</code> (modelul <code>gemini-decision-2</code>, 0 tokeni la ieșire).
          </p>
        </div>
      </div>

      {error && (
        <div role="alert" className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/40 text-rose-200 text-sm flex items-start gap-2">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <span className="break-words">{error}</span>
        </div>
      )}

      <form onSubmit={handleEvaluate} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="decisions-input" className="text-sm font-semibold text-purple-100">
            Text sau document de evaluat
          </label>
          <textarea
            id="decisions-input"
            rows={4}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="Introdu textul analizat..."
            className="w-full bg-[#1a1533] border border-purple-900/60 rounded-xl p-3 text-sm text-white focus-visible:outline-2 focus-visible:outline-cyan-400"
            required
          />
        </div>

        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-semibold text-purple-100">Întrebări ({questions.length})</span>
            <button
              type="button"
              onClick={handleAddQuestion}
              className="min-h-[44px] px-4 rounded-xl border border-purple-700/60 text-sm text-purple-100 hover:bg-purple-950/60 inline-flex items-center gap-2 focus-visible:outline-2 focus-visible:outline-cyan-400"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Adaugă întrebare</span>
            </button>
          </div>

          {questions.map((q, idx) => (
            <div
              key={q.id}
              className="p-3 rounded-xl bg-[#141029] border border-purple-900/40 grid grid-cols-1 sm:grid-cols-12 gap-2.5"
            >
              <div className="sm:col-span-4 flex flex-col gap-1">
                <label htmlFor={`dec-key-${q.id}`} className="text-sm text-purple-200">
                  Cheie #{idx + 1}
                </label>
                <input
                  id={`dec-key-${q.id}`}
                  type="text"
                  value={q.key}
                  onChange={(e) =>
                    setQuestions((prev) => prev.map((it) => (it.id === q.id ? { ...it, key: e.target.value } : it)))
                  }
                  className="min-h-[44px] bg-[#1b1538] border border-purple-900/60 rounded-lg px-3 text-sm text-white"
                />
              </div>

              <div className="sm:col-span-3 flex flex-col gap-1">
                <label htmlFor={`dec-kind-${q.id}`} className="text-sm text-purple-200">
                  Tip
                </label>
                <select
                  id={`dec-kind-${q.id}`}
                  value={q.kind}
                  onChange={(e) =>
                    setQuestions((prev) =>
                      prev.map((it) => (it.id === q.id ? { ...it, kind: e.target.value as QuestionKind } : it))
                    )
                  }
                  className="min-h-[44px] bg-[#1b1538] border border-purple-900/60 rounded-lg px-3 text-sm text-white"
                >
                  <option value="yes_no">Da / Nu</option>
                  <option value="choice">Alegere</option>
                  <option value="score">Scor (0–10)</option>
                </select>
              </div>

              <div className="sm:col-span-4 flex flex-col gap-1">
                <label htmlFor={`dec-prompt-${q.id}`} className="text-sm text-purple-200">
                  Întrebare
                </label>
                <input
                  id={`dec-prompt-${q.id}`}
                  type="text"
                  value={q.prompt}
                  onChange={(e) =>
                    setQuestions((prev) => prev.map((it) => (it.id === q.id ? { ...it, prompt: e.target.value } : it)))
                  }
                  className="min-h-[44px] bg-[#1b1538] border border-purple-900/60 rounded-lg px-3 text-sm text-white"
                />
              </div>

              <div className="sm:col-span-1 flex items-end">
                <button
                  type="button"
                  aria-label={`Șterge întrebarea ${q.key || idx + 1}`}
                  disabled={questions.length <= 1}
                  onClick={() => handleRemoveQuestion(q.id)}
                  className="min-h-[44px] w-full rounded-lg border border-rose-500/40 text-rose-300 flex items-center justify-center disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-rose-400"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              {q.kind === "choice" && (
                <div className="sm:col-span-12 flex flex-col gap-1">
                  <label htmlFor={`dec-choices-${q.id}`} className="text-sm text-purple-200">
                    Opțiuni (separate prin virgulă)
                  </label>
                  <input
                    id={`dec-choices-${q.id}`}
                    type="text"
                    value={q.choices}
                    onChange={(e) =>
                      setQuestions((prev) =>
                        prev.map((it) => (it.id === q.id ? { ...it, choices: e.target.value } : it))
                      )
                    }
                    placeholder="scazut, mediu, ridicat"
                    className="min-h-[44px] bg-[#1b1538] border border-purple-900/60 rounded-lg px-3 text-sm text-white"
                  />
                </div>
              )}
            </div>
          ))}
        </div>

        <button
          type="submit"
          disabled={loading}
          className="self-start min-h-[44px] px-5 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-600 hover:from-violet-500 hover:to-cyan-500 text-white font-semibold text-sm flex items-center gap-2 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-cyan-400"
        >
          {loading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
          <span>Evaluează decizia</span>
        </button>
      </form>

      {result && (
        <div role="status" className="p-4 rounded-xl bg-[#141029] border border-emerald-500/40 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-emerald-300 font-semibold">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
              <span>Model: {result.model}</span>
            </span>
            <span>Tokeni ieșire: {result.outputTokens}</span>
          </div>
          <pre className="p-3 bg-slate-950 rounded-lg text-sm font-mono text-purple-100 overflow-x-auto max-w-full">
            {JSON.stringify(result.answers, null, 2)}
          </pre>
        </div>
      )}
    </section>
  );
}
