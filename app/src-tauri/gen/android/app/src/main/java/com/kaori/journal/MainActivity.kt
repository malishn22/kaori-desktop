package com.kaori.journal

import android.graphics.Color
import android.os.Bundle
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : TauriActivity() {
  // The last insets, in CSS pixels, as the JSON the page reads (see app/src/insets.ts).
  @Volatile private var insetsJson = """{"top":0,"right":0,"bottom":0,"left":0}"""

  override fun onCreate(savedInstanceState: Bundle?) {
    // Draw behind the status and navigation bars (Android 15+ forces this anyway). Kaori is
    // always dark, so the bars always get light icons, whatever the phone's theme is.
    enableEdgeToEdge(
      statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
      navigationBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
    )
    super.onCreate(savedInstanceState)
  }

  override fun onWebViewCreate(webView: WebView) {
    // The page asks for the insets once it loads (also after a reload), then gets pushed
    // every change.
    webView.addJavascriptInterface(
      object {
        @JavascriptInterface fun get(): String = insetsJson
      },
      "KaoriInsets",
    )

    ViewCompat.setOnApplyWindowInsetsListener(webView) { view, insets ->
      val density = resources.displayMetrics.density
      val bars = insets.getInsets(
        WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
      )
      val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
      val keyboard = ime.bottom > bars.bottom

      // Edge-to-edge windows are not resized for the keyboard, so shrink the WebView from
      // below instead: the page reflows and the bottom bar (with the composer) sits on top
      // of the keyboard rather than under it.
      (view.parent as? View)?.setPadding(0, 0, 0, if (keyboard) ime.bottom else 0)

      fun css(px: Int) = Math.round(px / density)
      insetsJson = """{"top":${css(bars.top)},"right":${css(bars.right)},""" +
        """"bottom":${if (keyboard) 0 else css(bars.bottom)},"left":${css(bars.left)}}"""
      view.post { webView.evaluateJavascript("window.__kaoriInsets?.($insetsJson)", null) }

      insets
    }
    ViewCompat.requestApplyInsets(webView)
  }
}
