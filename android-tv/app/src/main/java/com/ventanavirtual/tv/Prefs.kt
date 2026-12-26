package com.ventanavirtual.tv

import android.content.Context
import android.net.Uri

/** Ajustes persistentes de esta TV. */
class Prefs(context: Context) {
    private val sp = context.getSharedPreferences("ventana", Context.MODE_PRIVATE)

    var serverUrl: String
        get() = sp.getString("serverUrl", "").orEmpty().ifEmpty { DEFAULT_SERVER }
        set(v) = sp.edit().putString("serverUrl", v.trim().trimEnd('/')).apply()
    var windowId: String
        get() = sp.getString("windowId", "sotano").orEmpty()
        set(v) = sp.edit().putString("windowId", v.trim()).apply()
    var token: String
        get() = sp.getString("token", "").orEmpty()
        set(v) = sp.edit().putString("token", v.trim()).apply()

    /** "" = el bioma configurado en el servidor. */
    var biome: String
        get() = sp.getString("biome", "").orEmpty()
        set(v) = sp.edit().putString("biome", v).apply()

    /** -1 = el volumen configurado en el servidor; si no, 0..100. */
    var volume: Int
        get() = sp.getInt("volume", -1)
        set(v) = sp.edit().putInt("volume", v).apply()
    var quality: String
        get() = sp.getString("quality", "medium").orEmpty()
        set(v) = sp.edit().putString("quality", v).apply()
    /** "wood", "metal" o "none". */
    var frameStyle: String
        get() = sp.getString("frameStyle", "wood").orEmpty()
        set(v) = sp.edit().putString("frameStyle", v).apply()
    var diagnostics: Boolean
        get() = sp.getBoolean("diagnostics", false)
        set(v) = sp.edit().putBoolean("diagnostics", v).apply()

    /** Modo prueba local: "" y -1 significan automático. */
    var testWeather: String
        get() = sp.getString("testWeather", "").orEmpty()
        set(v) = sp.edit().putString("testWeather", v).apply()
    var testHour: Int
        get() = sp.getInt("testHour", -1)
        set(v) = sp.edit().putInt("testHour", v).apply()

    fun isConfigured(): Boolean = isValidServer(serverUrl) && isValidWindow(windowId)

    fun sceneUrl(): String {
        val b = Uri.parse(serverUrl).buildUpon().path("/")
            .appendQueryParameter("window", windowId)
            .appendQueryParameter("quality", quality)
            .appendQueryParameter("frame", frameStyle)
        if (diagnostics) b.appendQueryParameter("debug", "1")
        if (biome.isNotEmpty()) b.appendQueryParameter("biome", biome)
        if (volume >= 0) b.appendQueryParameter("volume", (volume / 100.0).toString())
        if (testWeather.isNotEmpty()) b.appendQueryParameter("weather", testWeather)
        if (testHour >= 0) b.appendQueryParameter("hour", testHour.toString())
        return b.build().toString()
    }

    companion object {
        const val DEFAULT_SERVER = "https://tv.ngradio.es"

        fun isValidServer(url: String): Boolean {
            val u = Uri.parse(url)
            return u.scheme == "https" && !u.host.isNullOrEmpty()
        }

        fun isValidWindow(id: String): Boolean = Regex("^[a-z0-9][a-z0-9_-]{0,31}$").matches(id)
    }
}
