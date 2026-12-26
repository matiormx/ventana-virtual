package com.ventanavirtual.tv

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.KeyEvent
import android.view.View
import android.view.WindowManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.TextView
import android.widget.Toast

class MainActivity : Activity() {

    private lateinit var prefs: Prefs
    private lateinit var container: FrameLayout
    private lateinit var status: TextView
    private var web: WebView? = null
    private var loadedUrl: String? = null
    private var failed = false
    private var retries = 0
    private var lastBack = 0L
    private var okPressed = false

    private val handler = Handler(Looper.getMainLooper())
    private val retry = Runnable { load() }
    private val longOk = Runnable {
        okPressed = false
        openSettings()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        setContentView(R.layout.activity_main)
        prefs = Prefs(this)
        container = findViewById(R.id.web_container)
        status = findViewById(R.id.status)
        createWebView()
        if (!prefs.isConfigured()) openSettings()
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createWebView() {
        val view = try {
            WebView(this)
        } catch (e: Exception) {
            // TV sin Android System WebView o actualizándose.
            showStatus(getString(R.string.no_webview))
            return
        }
        view.setBackgroundColor(Color.BLACK)
        view.isVerticalScrollBarEnabled = false
        view.isHorizontalScrollBarEnabled = false
        view.overScrollMode = View.OVER_SCROLL_NEVER
        view.isFocusable = false
        view.setOnLongClickListener { true }
        view.setLayerType(View.LAYER_TYPE_HARDWARE, null)
        view.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            cacheMode = WebSettings.LOAD_DEFAULT
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        }
        view.webViewClient = SceneClient()
        container.addView(view, FrameLayout.LayoutParams(-1, -1))
        web = view
    }

    private inner class SceneClient : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
            request.url.host != Uri.parse(prefs.serverUrl).host

        override fun onPageFinished(view: WebView, url: String) {
            if (!failed) {
                retries = 0
                status.visibility = View.GONE
                view.visibility = View.VISIBLE
            }
        }

        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
            if (request.isForMainFrame) scheduleRetry()
        }

        override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, errorResponse: WebResourceResponse) {
            if (request.isForMainFrame) scheduleRetry()
        }

        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            // El sistema mató el proceso de render (poca memoria): se crea otro WebView.
            container.removeView(view)
            view.destroy()
            web = null
            loadedUrl = null
            handler.postDelayed({
                if (!isFinishing) {
                    createWebView()
                    load()
                }
            }, 2000)
            return true
        }
    }

    private fun load() {
        handler.removeCallbacks(retry)
        val view = web ?: return
        if (!prefs.isConfigured()) {
            showStatus(getString(R.string.not_configured))
            return
        }
        failed = false
        val url = prefs.sceneUrl()
        loadedUrl = url
        view.loadUrl(url)
    }

    private fun scheduleRetry() {
        if (failed) return
        failed = true
        web?.visibility = View.INVISIBLE
        showStatus(getString(R.string.offline))
        val delay = minOf(60_000L, 2_000L shl minOf(retries, 5))
        retries++
        handler.postDelayed(retry, delay)
    }

    private fun showStatus(text: String) {
        status.text = text
        status.visibility = View.VISIBLE
    }

    private fun openSettings() {
        startActivity(Intent(this, SettingsActivity::class.java))
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        val down = event.action == KeyEvent.ACTION_DOWN
        when (event.keyCode) {
            KeyEvent.KEYCODE_MENU, KeyEvent.KEYCODE_SETTINGS -> {
                if (!down) openSettings()
                return true
            }
            KeyEvent.KEYCODE_DPAD_UP, KeyEvent.KEYCODE_DPAD_DOWN,
            KeyEvent.KEYCODE_DPAD_LEFT, KeyEvent.KEYCODE_DPAD_RIGHT -> {
                if (down) sendKey(when (event.keyCode) {
                    KeyEvent.KEYCODE_DPAD_UP -> "up"
                    KeyEvent.KEYCODE_DPAD_DOWN -> "down"
                    KeyEvent.KEYCODE_DPAD_LEFT -> "left"
                    else -> "right"
                })
                return true
            }
            KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER -> {
                if (down && event.repeatCount == 0) {
                    okPressed = true
                    handler.postDelayed(longOk, 700)
                } else if (!down) {
                    handler.removeCallbacks(longOk)
                    // OK corto: menú de la escena. Si aún no está cargada, se explica la pulsación larga.
                    if (okPressed) sendKey("ok") { used ->
                        if (!used) Toast.makeText(this, R.string.hint, Toast.LENGTH_SHORT).show()
                    }
                    okPressed = false
                }
                return true
            }
        }
        return super.dispatchKeyEvent(event)
    }

    /** Pasa una tecla del mando al menú de la escena web. */
    private fun sendKey(key: String, done: (Boolean) -> Unit = {}) {
        val view = web
        if (view == null || failed) return done(false)
        view.evaluateJavascript("!!(window.ventana&&window.ventana.key&&window.ventana.key('$key'))") { done(it == "true") }
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        sendKey("back") { used -> if (!used) exitOnSecondBack() }
    }

    private fun exitOnSecondBack() {
        val now = SystemClock.elapsedRealtime()
        if (now - lastBack < 2000) {
            finish()
        } else {
            lastBack = now
            Toast.makeText(this, R.string.back_again, Toast.LENGTH_SHORT).show()
        }
    }

    override fun onStart() {
        super.onStart()
        web?.onResume()
        if (!prefs.isConfigured() || prefs.sceneUrl() != loadedUrl || failed) {
            retries = 0
            load()
        }
    }

    override fun onStop() {
        handler.removeCallbacks(retry)
        handler.removeCallbacks(longOk)
        web?.onPause()
        super.onStop()
    }

    @Suppress("DEPRECATION")
    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) {
            window.decorView.systemUiVisibility = (View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                or View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                or View.SYSTEM_UI_FLAG_LAYOUT_STABLE or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION)
        }
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        web?.let {
            container.removeView(it)
            it.destroy()
        }
        web = null
        super.onDestroy()
    }
}
