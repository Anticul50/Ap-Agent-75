package ro.accesspower.agent

import android.app.DownloadManager
import android.content.Context
import android.net.Uri
import android.os.Environment
import com.google.ai.edge.litertlm.Backend
import com.google.ai.edge.litertlm.Contents
import com.google.ai.edge.litertlm.Conversation
import com.google.ai.edge.litertlm.ConversationConfig
import com.google.ai.edge.litertlm.Engine
import com.google.ai.edge.litertlm.EngineConfig
import com.google.ai.edge.litertlm.SamplerConfig
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.Executors

/**
 * Modelul de limbaj de pe telefon (fără internet, fără chei), prin LiteRT-LM.
 *
 * - Modelul NU e în APK: se descarcă o dată cu DownloadManager-ul Android (implicit doar pe Wi-Fi),
 *   în folderul privat al aplicației de pe stocarea externă. Se verifică dimensiunea la final.
 * - Un singur fir de execuție deține motorul: încărcare, generare, închidere.
 * - Încearcă întâi placa video (GPU); dacă nu merge, trece pe procesor (CPU).
 * - Interfața (WebView) primește rezultatele prin ApEvents: { type: "llm", ... }.
 */
object LocalLlm {
    data class ModelSpec(val id: String, val label: String, val repo: String, val file: String, val approxBytes: Long)

    /** Modelele recomandate de Google pentru LiteRT-LM pe Android (CPU și GPU). */
    val MODELS = listOf(
        ModelSpec("gemma4-e2b", "Gemma 4 E2B", "litert-community/gemma-4-E2B-it-litert-lm", "gemma-4-E2B-it.litertlm", 2_580_000_000L),
        ModelSpec("qwen3-0.6b", "Qwen3 0.6B (mic, rezervă)", "litert-community/Qwen3-0.6B", "Qwen3-0.6B.litertlm", 600_000_000L),
    )

    private const val PREFS = "ap_local_llm"
    private val executor = Executors.newSingleThreadExecutor { r -> Thread(r, "ap-local-llm").apply { priority = Thread.NORM_PRIORITY } }
    @Volatile private var appContext: Context? = null
    private var engine: Engine? = null // doar pe executor
    private var loadedPath: String? = null
    private var loadedBackend: String = ""
    @Volatile private var busy = false
    @Volatile private var lastError: String = ""

    @JvmStatic
    fun init(context: Context) {
        appContext = context.applicationContext
    }

    private fun ctx(): Context = appContext ?: throw IllegalStateException("LocalLlm neinițializat")

    private fun modelsDir(): File = File(ctx().getExternalFilesDir(null) ?: ctx().filesDir, "models").apply { mkdirs() }

    private fun fileFor(m: ModelSpec) = File(modelsDir(), m.file)

    private fun spec(id: String?): ModelSpec = MODELS.firstOrNull { it.id == id } ?: MODELS[0]

    private fun prefs() = ctx().getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    /** Modelul ales (cel descărcat și preferat). */
    private fun activeSpec(): ModelSpec? {
        val pref = prefs().getString("active", null)
        val preferred = MODELS.firstOrNull { it.id == pref && isReady(it) }
        return preferred ?: MODELS.firstOrNull { isReady(it) }
    }

    private fun isReady(m: ModelSpec): Boolean {
        val f = fileFor(m)
        val expected = prefs().getLong("size_${m.id}", -1L)
        return f.exists() && f.length() > 100_000_000L && (expected <= 0 || f.length() == expected)
    }

    // ───────────────────────── Starea pentru interfață ─────────────────────────

    @JvmStatic
    fun statusJson(): String {
        val o = JSONObject()
        val arr = JSONArray()
        val dm = ctx().getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
        for (m in MODELS) {
            val mo = JSONObject()
                .put("id", m.id)
                .put("label", m.label)
                .put("approxBytes", m.approxBytes)
                .put("ready", isReady(m))
                .put("bytes", fileFor(m).takeIf { it.exists() }?.length() ?: 0L)
            val dlId = prefs().getLong("dl_${m.id}", -1L)
            if (dlId > 0) {
                dm.query(DownloadManager.Query().setFilterById(dlId))?.use { c ->
                    if (c.moveToFirst()) {
                        val status = c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS))
                        val done = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR))
                        val total = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES))
                        val reason = c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_REASON))
                        mo.put("download", JSONObject()
                            .put("status", when (status) {
                                DownloadManager.STATUS_PENDING -> "așteaptă"
                                DownloadManager.STATUS_RUNNING -> "descarcă"
                                DownloadManager.STATUS_PAUSED -> if (reason == DownloadManager.PAUSED_QUEUED_FOR_WIFI || reason == DownloadManager.PAUSED_WAITING_FOR_NETWORK) "așteaptă Wi-Fi" else "în pauză"
                                DownloadManager.STATUS_SUCCESSFUL -> "gata"
                                DownloadManager.STATUS_FAILED -> when (reason) {
                                    401, 403 -> "eșuat: Hugging Face cere autentificare pentru acest model; încearcă modelul mic"
                                    404 -> "eșuat: fișierul nu mai există la adresa știută"
                                    DownloadManager.ERROR_INSUFFICIENT_SPACE -> "eșuat: nu e destul spațiu"
                                    DownloadManager.ERROR_CANNOT_RESUME, DownloadManager.ERROR_HTTP_DATA_ERROR -> "eșuat: conexiunea s-a întrerupt; încearcă din nou"
                                    else -> "eșuat ($reason)"
                                }
                                else -> "necunoscut"
                            })
                            .put("done", done)
                            .put("total", total))
                        if (status == DownloadManager.STATUS_SUCCESSFUL && total > 0) {
                            prefs().edit().putLong("size_${m.id}", total).apply()
                        }
                    }
                }
            }
            arr.put(mo)
        }
        val active = activeSpec()
        o.put("models", arr)
            .put("active", active?.id ?: JSONObject.NULL)
            .put("activeLabel", active?.label ?: JSONObject.NULL)
            .put("loaded", loadedPath != null)
            .put("backend", loadedBackend)
            .put("busy", busy)
            .put("error", lastError)
        return o.toString()
    }

    // ───────────────────────── Descărcarea modelului ─────────────────────────

    /** Pornește descărcarea (implicit doar pe Wi-Fi). Întoarce un mesaj pentru utilizator. */
    @JvmStatic
    fun download(modelId: String?, allowMobileData: Boolean): String {
        val m = spec(modelId)
        if (isReady(m)) return "${m.label} e deja pe telefon."
        val free = modelsDir().usableSpace
        if (free < m.approxBytes + 500_000_000L) {
            return "Nu e destul spațiu: trebuie ~${m.approxBytes / 1_000_000_000.0} GB liberi."
        }
        val dm = ctx().getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
        prefs().getLong("dl_${m.id}", -1L).takeIf { it > 0 }?.let { dm.remove(it) }
        fileFor(m).delete()
        val url = "https://huggingface.co/${m.repo}/resolve/main/${m.file}?download=true"
        val req = DownloadManager.Request(Uri.parse(url))
            .setTitle("AP Agent: ${m.label}")
            .setDescription("Modelul AI care rulează pe telefon, fără internet")
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
            .setAllowedOverMetered(allowMobileData)
            .setAllowedOverRoaming(false)
            .setDestinationInExternalFilesDir(ctx(), null, "models/${m.file}")
        val id = dm.enqueue(req)
        prefs().edit().putLong("dl_${m.id}", id).putString("active", m.id).remove("size_${m.id}").apply()
        return if (allowMobileData) "Descarc ${m.label} (~${"%.1f".format(m.approxBytes / 1e9)} GB)." else
            "Descarc ${m.label} (~${"%.1f".format(m.approxBytes / 1e9)} GB) când ești pe Wi-Fi."
    }

    @JvmStatic
    fun cancelDownload(modelId: String?) {
        val m = spec(modelId)
        val dm = ctx().getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
        prefs().getLong("dl_${m.id}", -1L).takeIf { it > 0 }?.let { dm.remove(it) }
        prefs().edit().remove("dl_${m.id}").apply()
    }

    @JvmStatic
    fun deleteModel(modelId: String?) {
        val m = spec(modelId)
        executor.execute {
            if (loadedPath == fileFor(m).absolutePath) release()
            cancelDownload(m.id)
            fileFor(m).delete()
            prefs().edit().remove("size_${m.id}").apply()
        }
    }

    @JvmStatic
    fun setActive(modelId: String?) {
        prefs().edit().putString("active", spec(modelId).id).apply()
    }

    // ───────────────────────── Motorul ─────────────────────────

    private fun release() {
        try { engine?.close() } catch (_: Exception) {}
        engine = null
        loadedPath = null
        loadedBackend = ""
    }

    /** Încarcă modelul (pe executor). GPU întâi, apoi CPU. */
    private fun ensureEngine(m: ModelSpec, forceCpu: Boolean = false): Engine {
        val path = fileFor(m).absolutePath
        val current = engine
        if (current != null && loadedPath == path && (!forceCpu || loadedBackend == "CPU")) return current
        release()
        val attempts = if (forceCpu) listOf("CPU") else listOf("GPU", "CPU")
        var last: Exception? = null
        for (b in attempts) {
            try {
                val backend = if (b == "GPU") Backend.GPU() else Backend.CPU()
                val e = Engine(EngineConfig(modelPath = path, backend = backend, cacheDir = ctx().cacheDir.path))
                e.initialize() // poate dura câteva secunde
                engine = e // doar după ce initialize a reușit
                loadedPath = path
                loadedBackend = b
                return e
            } catch (e: Exception) {
                last = e
            }
        }
        throw last ?: IllegalStateException("Modelul nu s-a putut încărca")
    }

    /** Pregătește motorul din timp (de ex. la pornirea aplicației), ca primul răspuns să vină repede. */
    @JvmStatic
    fun warmUp() {
        val m = activeSpec() ?: return
        executor.execute {
            try { ensureEngine(m) } catch (e: Exception) { lastError = e.message ?: e.toString() }
        }
    }

    private fun runOnce(e: Engine, system: String, prompt: String, temperature: Double): String {
        var conv: Conversation? = null
        try {
            conv = e.createConversation(
                ConversationConfig(
                    systemInstruction = Contents.of(system),
                    samplerConfig = SamplerConfig(topK = 40, topP = 0.95, temperature = temperature),
                )
            )
            return conv.sendMessage(prompt).toString()
        } finally {
            try { conv?.close() } catch (_: Exception) {}
        }
    }

    /**
     * Generează un răspuns complet (fără istoric: tot contextul vine în system/prompt de la agent).
     * Rezultatul pleacă în interfață: { type:"llm", id, ok, text | error, model, backend, ms }.
     */
    @JvmStatic
    fun generate(requestId: String, system: String, prompt: String, temperature: Double) {
        val m = activeSpec()
        if (m == null) {
            emit(requestId, false, null, "Modelul de pe telefon nu e descărcat încă.", null, 0)
            return
        }
        busy = true
        executor.execute {
            val t0 = System.currentTimeMillis()
            try {
                val text = try {
                    runOnce(ensureEngine(m), system, prompt, temperature)
                } catch (gpuFail: Exception) {
                    if (loadedBackend == "GPU") runOnce(ensureEngine(m, forceCpu = true), system, prompt, temperature) else throw gpuFail
                }
                lastError = ""
                emit(requestId, true, text, null, m, System.currentTimeMillis() - t0)
            } catch (e: Exception) {
                lastError = e.message ?: e.toString()
                emit(requestId, false, null, lastError, m, System.currentTimeMillis() - t0)
            } finally {
                busy = false
            }
        }
    }

    private fun emit(id: String, ok: Boolean, text: String?, error: String?, m: ModelSpec?, ms: Long) {
        try {
            val o = JSONObject().put("type", "llm").put("id", id).put("ok", ok).put("ms", ms)
            if (text != null) o.put("text", text)
            if (error != null) o.put("error", error)
            if (m != null) o.put("model", m.label)
            o.put("backend", loadedBackend)
            ApEvents.emit(o)
        } catch (_: Exception) {}
    }
}
