package com.burpimpure.android

import android.Manifest
import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.net.VpnService
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.View
import android.webkit.WebResourceRequest
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import com.burpimpure.android.bridge.NativeBridge
import com.burpimpure.android.ca.CaManager
import com.burpimpure.android.net.ProxyState
import hev.sockstun.TProxyService
import java.io.File

class MainActivity : AppCompatActivity() {
    private lateinit var webView: WebView
    private lateinit var statusView: TextView
    private lateinit var badgeView: TextView
    private lateinit var vpnButton: Button
    private val handler = Handler(Looper.getMainLooper())
    private val tick = object : Runnable {
        override fun run() {
            updateStatus()
            handler.postDelayed(this, 1000)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = Color.parseColor("#0b0d12")
        window.navigationBarColor = Color.parseColor("#0b0d12")
        buildUi()
        requestNotificationPermission()
    }

    override fun onResume() {
        super.onResume()
        handler.post(tick)
    }

    override fun onPause() {
        handler.removeCallbacks(tick)
        super.onPause()
    }

    override fun onDestroy() {
        handler.removeCallbacks(tick)
        ProxyState.attach(null)
        try {
            webView.destroy()
        } catch (_: Exception) {
        }
        super.onDestroy()
    }

    private fun buildUi() {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#0b0d12"))
        }

        val bar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(12), dp(8), dp(8), dp(8))
            setBackgroundColor(Color.parseColor("#141821"))
        }

        val title = TextView(this).apply {
            text = "BurpImpure X"
            setTextColor(Color.parseColor("#f97316"))
            textSize = 16f
            typeface = Typeface.DEFAULT_BOLD
        }
        bar.addView(title, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))

        statusView = TextView(this).apply {
            text = getString(R.string.vpn_off)
            setTextColor(Color.parseColor("#9aa3b2"))
            textSize = 12f
        }
        bar.addView(statusView, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT,
        ).apply { marginEnd = dp(8) })

        badgeView = TextView(this).apply {
            text = ""
            setTextColor(Color.parseColor("#ffaa00"))
            textSize = 12f
        }
        bar.addView(badgeView, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT,
        ).apply { marginEnd = dp(8) })

        vpnButton = Button(this).apply {
            text = getString(R.string.start_vpn)
            textSize = 12f
            setTextColor(Color.parseColor("#111318"))
            backgroundTintList = ColorStateList.valueOf(Color.parseColor("#f97316"))
            setOnClickListener {
                if (ProxyState.vpnRunning) stopVpn() else startVpn()
            }
        }
        bar.addView(vpnButton, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT,
        ).apply { marginEnd = dp(6) })

        val caButton = Button(this).apply {
            text = getString(R.string.install_ca)
            textSize = 12f
            setTextColor(Color.parseColor("#e7e9ee"))
            backgroundTintList = ColorStateList.valueOf(Color.parseColor("#2a2f3a"))
            setOnClickListener { confirmInstallCa() }
        }
        bar.addView(caButton, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT,
        ))

        root.addView(bar, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT,
        ))

        webView = WebView(this)
        root.addView(webView, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            0,
            1f,
        ))

        setContentView(root)
        configureWebView()
    }

    private fun configureWebView() {
        webView.setBackgroundColor(Color.parseColor("#0b0d12"))
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = true
            allowContentAccess = true
            javaScriptCanOpenWindowsAutomatically = true
            mediaPlaybackRequiresUserGesture = false
            mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
            cacheMode = WebSettings.LOAD_DEFAULT
        }
        WebView.setWebContentsDebuggingEnabled(true)
        webView.addJavascriptInterface(NativeBridge(this), "Android")
        webView.webChromeClient = WebChromeClient()
        ProxyState.attach(webView)
        webView.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView?, url: String?) {
                ProxyState.attach(webView)
                webView.evaluateJavascript("window.__bipxNativeReady && window.__bipxNativeReady();", null)
            }

            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val target = request?.url?.toString() ?: return false
                if (target.startsWith("file:///android_asset/")) return false
                try {
                    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(target)))
                } catch (_: Exception) {
                }
                return true
            }
        }
        webView.loadUrl("file:///android_asset/panel/index.html")
    }

    private fun updateStatus() {
        val on = ProxyState.vpnRunning
        statusView.text = getString(if (on) R.string.vpn_on else R.string.vpn_off)
        statusView.setTextColor(Color.parseColor(if (on) "#22cc66" else "#9aa3b2"))
        vpnButton.text = getString(if (on) R.string.stop_vpn else R.string.start_vpn)
    }

    fun startVpn() {
        val prepare = VpnService.prepare(this)
        if (prepare != null) {
            startActivityForResult(prepare, REQ_VPN)
        } else {
            startVpnService()
        }
    }

    private fun startVpnService() {
        try {
            val intent = Intent(this, TProxyService::class.java).setAction(TProxyService.ACTION_START)
            ContextCompat.startForegroundService(this, intent)
            statusView.postDelayed({ updateStatus() }, 500)
        } catch (e: Exception) {
            toast("Falha ao iniciar VPN: ${e.message}")
        }
    }

    fun stopVpn() {
        try {
            startService(Intent(this, TProxyService::class.java).setAction(TProxyService.ACTION_STOP))
        } catch (e: Exception) {
            toast("Falha ao parar VPN: ${e.message}")
        }
    }

    private fun confirmInstallCa() {
        AlertDialog.Builder(this)
            .setTitle(R.string.install_ca)
            .setMessage(R.string.ca_help)
            .setPositiveButton("Instalar") { _, _ -> installCa() }
            .setNegativeButton("Cancelar", null)
            .show()
    }

    fun installCa() {
        Thread({
            try {
                CaManager.ensure()
                runOnUiThread {
                    try {
                        CaManager.install(this)
                    } catch (e: Exception) {
                        try {
                            showManualCaDialog(CaManager.saveCaFile(this), e.message)
                        } catch (saveError: Exception) {
                            toast("Falha ao abrir instalador e salvar CA: ${saveError.message}")
                        }
                    }
                }
            } catch (e: Exception) {
                runOnUiThread { toast("Falha ao gerar CA: ${e.message}") }
            }
        }, "bipx-ca-install").start()
    }

    fun saveCa() {
        Thread({
            try {
                val path = CaManager.saveCaFile(this)
                runOnUiThread {
                    copyToClipboard(path)
                    toast("CA salva em $path")
                }
            } catch (e: Exception) {
                runOnUiThread { toast("Falha ao salvar CA: ${e.message}") }
            }
        }, "bipx-ca-save").start()
    }

    private fun showManualCaDialog(path: String, error: String?) {
        val message = buildString {
            if (!error.isNullOrBlank()) {
                appendLine("O instalador automático falhou: $error")
                appendLine()
            }
            appendLine("O certificado foi salvo em:")
            appendLine(path)
            appendLine()
            appendLine("Instale manualmente:")
            appendLine("1. Abra Configurações → Segurança → Criptografia e credenciais.")
            appendLine("2. Toque em Instalar certificado → Certificado CA.")
            appendLine("3. Escolha o arquivo burpimpure-ca.crt (pasta burpimpure em Downloads).")
            appendLine("4. Confirme o aviso do Android.")
        }
        AlertDialog.Builder(this)
            .setTitle("Instalar CA manualmente")
            .setMessage(message)
            .setPositiveButton("Abrir Configurações") { _, _ ->
                try {
                    startActivity(Intent(android.provider.Settings.ACTION_SECURITY_SETTINGS))
                } catch (_: Exception) {
                    toast("Abra Configurações → Segurança manualmente")
                }
            }
            .setNeutralButton("Copiar caminho") { _, _ -> copyToClipboard(path) }
            .setNegativeButton("OK", null)
            .show()
    }

    fun setBadge(count: Int) {
        runOnUiThread {
            badgeView.text = if (count > 0) "$count presas" else ""
        }
    }

    fun copyToClipboard(text: String) {
        runOnUiThread {
            try {
                val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                cm.setPrimaryClip(ClipData.newPlainText("BurpImpure X", text))
                Toast.makeText(this, "Copiado", Toast.LENGTH_SHORT).show()
            } catch (e: Exception) {
                Toast.makeText(this, "Falha ao copiar", Toast.LENGTH_SHORT).show()
            }
        }
    }

    fun saveExport(name: String, text: String) {
        runOnUiThread {
            try {
                val dir = getExternalFilesDir("exports") ?: filesDir
                if (!dir.exists()) dir.mkdirs()
                val safe = name.replace(Regex("[^A-Za-z0-9._-]"), "_").ifBlank { "export.txt" }
                val file = File(dir, safe)
                file.writeText(text)
                val uri = FileProvider.getUriForFile(this, "$packageName.files", file)
                val mime = when {
                    safe.endsWith(".json", true) || safe.endsWith(".har", true) -> "application/json"
                    else -> "text/plain"
                }
                val send = Intent(Intent.ACTION_SEND).apply {
                    type = mime
                    putExtra(Intent.EXTRA_STREAM, uri)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                startActivity(Intent.createChooser(send, "Exportar"))
            } catch (e: Exception) {
                Toast.makeText(this, "Falha ao exportar: ${e.message}", Toast.LENGTH_LONG).show()
            }
        }
    }

    fun toast(message: String) {
        runOnUiThread {
            Toast.makeText(this, message, Toast.LENGTH_SHORT).show()
        }
    }

    private fun requestNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), REQ_NOTIF)
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == REQ_VPN && resultCode == Activity.RESULT_OK) {
            startVpnService()
        }
        if (requestCode == CaManager.REQUEST_INSTALL_CA && resultCode != Activity.RESULT_OK) {
            try {
                showManualCaDialog(CaManager.saveCaFile(this), null)
            } catch (e: Exception) {
                toast("Falha ao salvar CA: ${e.message}")
            }
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (this::webView.isInitialized && webView.canGoBack()) {
            webView.goBack()
        } else {
            super.onBackPressed()
        }
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    companion object {
        private const val REQ_VPN = 1001
        private const val REQ_NOTIF = 1002
    }
}
