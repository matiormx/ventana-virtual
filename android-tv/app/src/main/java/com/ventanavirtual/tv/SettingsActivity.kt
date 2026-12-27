package com.ventanavirtual.tv

import android.app.Activity
import android.app.AlertDialog
import android.os.Bundle
import android.text.InputType
import android.view.WindowManager
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.Spinner
import android.widget.Toast
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread

class SettingsActivity : Activity() {

    private lateinit var prefs: Prefs
    private var token = ""

    private val biomes = listOf("" to "Del servidor", "porch" to "Porche y costa", "garden" to "Ventana al jardín", "dunes" to "Dunas", "coast" to "Costa y acantilado")
    private val frames = listOf("wood" to "Madera oscura", "metal" to "Metal mate", "none" to "Sin marco")
    private val qualities = listOf("low" to "Baja", "medium" to "Media", "high" to "Alta")
    private val volumes = listOf(-1 to "Del servidor", 0 to "Silencio") + (1..10).map { it * 10 to "${it * 10} %" }
    private val weathers = listOf("" to "Automático", "clear" to "Despejado", "cloudy" to "Nublado",
        "fog" to "Niebla", "rain" to "Lluvia", "snow" to "Nieve", "storm" to "Tormenta")
    private val hours = listOf(-1 to "Automática") + (0..23).map { it to "%02d:00".format(it) }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_settings)
        prefs = Prefs(this)

        field(R.id.server).text = prefs.serverUrl
        field(R.id.window_id).text = prefs.windowId
        token = prefs.token
        showToken()
        field(R.id.server).setOnClickListener {
            ask(R.string.label_server, field(R.id.server).text.toString(), InputType.TYPE_TEXT_VARIATION_URI) { field(R.id.server).text = it }
        }
        field(R.id.window_id).setOnClickListener {
            ask(R.string.label_window, field(R.id.window_id).text.toString(), InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS) { field(R.id.window_id).text = it }
        }
        field(R.id.token).setOnClickListener {
            ask(R.string.label_token, token, InputType.TYPE_TEXT_VARIATION_PASSWORD) {
                token = it
                showToken()
            }
        }
        fill(R.id.biome, biomes, prefs.biome)
        fill(R.id.quality, qualities, prefs.quality)
        fill(R.id.volume, volumes, prefs.volume)
        fill(R.id.weather, weathers, prefs.testWeather)
        fill(R.id.hour, hours, prefs.testHour)
        fill(R.id.frame, frames, prefs.frameStyle)
        findViewById<CheckBox>(R.id.diagnostics).isChecked = prefs.diagnostics

        findViewById<Button>(R.id.save).setOnClickListener { if (save()) finish() }
        findViewById<Button>(R.id.force_all).setOnClickListener { forceAll() }
        findViewById<Button>(R.id.auto_all).setOnClickListener { if (save()) send(JSONObject().put("mode", "auto")) }
    }

    private fun field(id: Int): Button = findViewById(id)

    private fun showToken() {
        field(R.id.token).text = if (token.isEmpty()) "(sin token)" else "••••••••"
    }

    /** Cuadro de escritura con teclado: en la TV, OK sobre un campo en línea saltaba al siguiente. */
    private fun ask(title: Int, current: String, type: Int, done: (String) -> Unit) {
        val input = EditText(this).apply {
            inputType = InputType.TYPE_CLASS_TEXT or type
            imeOptions = EditorInfo.IME_ACTION_DONE or EditorInfo.IME_FLAG_NO_EXTRACT_UI
            setText(current)
            setSelection(text.length)
        }
        val dialog = AlertDialog.Builder(this)
            .setTitle(title)
            .setView(input)
            .setPositiveButton(android.R.string.ok) { _, _ -> done(input.text.toString().trim()) }
            .setNegativeButton(android.R.string.cancel, null)
            .create()
        val keyboard = {
            input.requestFocus()
            getSystemService(InputMethodManager::class.java).showSoftInput(input, InputMethodManager.SHOW_FORCED)
            Unit
        }
        input.setOnClickListener { keyboard() }
        dialog.window?.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE)
        dialog.setOnShowListener { input.post { keyboard() } }
        dialog.show()
    }

    private fun <T> fill(id: Int, options: List<Pair<T, String>>, current: T) {
        val spinner = findViewById<Spinner>(id)
        val adapter = ArrayAdapter(this, android.R.layout.simple_spinner_item, options.map { it.second })
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item)
        spinner.adapter = adapter
        spinner.setSelection(options.indexOfFirst { it.first == current }.coerceAtLeast(0))
    }

    private fun <T> selected(id: Int, options: List<Pair<T, String>>): T =
        options[findViewById<Spinner>(id).selectedItemPosition.coerceIn(options.indices)].first

    private fun save(): Boolean {
        val server = field(R.id.server).text.toString().trim().trimEnd('/')
        val windowId = field(R.id.window_id).text.toString().trim()
        if (!Prefs.isValidServer(server)) {
            field(R.id.server).error = getString(R.string.bad_url)
            field(R.id.server).requestFocus()
            return false
        }
        if (!Prefs.isValidWindow(windowId)) {
            field(R.id.window_id).error = getString(R.string.bad_window)
            field(R.id.window_id).requestFocus()
            return false
        }
        prefs.serverUrl = server
        prefs.windowId = windowId
        prefs.token = token
        prefs.biome = selected(R.id.biome, biomes)
        prefs.quality = selected(R.id.quality, qualities)
        prefs.volume = selected(R.id.volume, volumes)
        prefs.testWeather = selected(R.id.weather, weathers)
        prefs.testHour = selected(R.id.hour, hours)
        prefs.frameStyle = selected(R.id.frame, frames)
        prefs.diagnostics = findViewById<CheckBox>(R.id.diagnostics).isChecked
        return true
    }

    /** Envía la prueba elegida a todas las TV de esta ventana durante 30 minutos. */
    private fun forceAll() {
        if (!save()) return
        val body = JSONObject().put("mode", "manual").put("ttlMinutes", 30)
        if (prefs.testWeather.isNotEmpty()) body.put("weather", prefs.testWeather)
        if (prefs.testHour >= 0) body.put("hour", prefs.testHour)
        if (!body.has("weather") && !body.has("hour")) {
            toast(getString(R.string.pick_test))
            return
        }
        // El cambio llega del servidor: se quita la prueba local para no taparlo.
        prefs.testWeather = ""
        prefs.testHour = -1
        send(body)
    }

    private fun send(body: JSONObject) {
        if (prefs.token.isEmpty()) {
            toast(getString(R.string.need_token))
            return
        }
        val url = "${prefs.serverUrl}/api/v1/window/${prefs.windowId}/override"
        val token = prefs.token
        thread {
            val message = try {
                val c = URL(url).openConnection() as HttpURLConnection
                try {
                    c.requestMethod = "POST"
                    c.connectTimeout = 8000
                    c.readTimeout = 8000
                    c.instanceFollowRedirects = false
                    c.doOutput = true
                    c.setRequestProperty("Authorization", "Bearer $token")
                    c.setRequestProperty("Content-Type", "application/json")
                    c.outputStream.use { it.write(body.toString().toByteArray()) }
                    val code = c.responseCode
                    if (code == 200) getString(R.string.sent) else getString(R.string.server_error, code)
                } finally {
                    c.disconnect()
                }
            } catch (e: Exception) {
                getString(R.string.offline)
            }
            runOnUiThread { toast(message) }
        }
    }

    private fun toast(text: String) = Toast.makeText(applicationContext, text, Toast.LENGTH_LONG).show()
}
