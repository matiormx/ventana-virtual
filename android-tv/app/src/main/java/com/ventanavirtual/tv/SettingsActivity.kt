package com.ventanavirtual.tv

import android.app.Activity
import android.os.Bundle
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

    private val biomes = listOf("" to "Del servidor", "dunes" to "Dunas", "coast" to "Costa y acantilado")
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

        edit(R.id.server).setText(prefs.serverUrl)
        edit(R.id.window_id).setText(prefs.windowId)
        edit(R.id.token).setText(prefs.token)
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

    private fun edit(id: Int): EditText = findViewById(id)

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
        val server = edit(R.id.server).text.toString().trim().trimEnd('/')
        val windowId = edit(R.id.window_id).text.toString().trim()
        if (!Prefs.isValidServer(server)) {
            edit(R.id.server).error = getString(R.string.bad_url)
            edit(R.id.server).requestFocus()
            return false
        }
        if (!Prefs.isValidWindow(windowId)) {
            edit(R.id.window_id).error = getString(R.string.bad_window)
            edit(R.id.window_id).requestFocus()
            return false
        }
        prefs.serverUrl = server
        prefs.windowId = windowId
        prefs.token = edit(R.id.token).text.toString()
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
