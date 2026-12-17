-dontwarn io.netty.**
-keep class hev.sockstun.TProxyService { *; }
-keep class com.burpimpure.android.bridge.NativeBridge { *; }
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes *Annotation*
