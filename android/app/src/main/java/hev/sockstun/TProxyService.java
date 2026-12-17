package hev.sockstun;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.net.ConnectivityManager;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.VpnService;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.util.Log;

import androidx.core.app.NotificationCompat;

import com.burpimpure.android.MainActivity;
import com.burpimpure.android.R;
import com.burpimpure.android.ca.CaManager;
import com.burpimpure.android.data.ConfigStore;
import com.burpimpure.android.data.HistoryStore;
import com.burpimpure.android.net.ProxyServer;
import com.burpimpure.android.net.ProxyState;

import java.io.File;
import java.io.FileOutputStream;
import java.net.Inet4Address;
import java.net.InetAddress;

public class TProxyService extends VpnService {
    public static final String ACTION_START = "com.burpimpure.android.START";
    public static final String ACTION_STOP = "com.burpimpure.android.STOP";
    private static final String CHANNEL = "bipx_vpn";

    private static native boolean TProxyStartService(String configPath, int fd);

    private static native boolean TProxyStopService();

    private static native boolean TProxyIsRunning();

    private static native long[] TProxyGetStats();

    public static boolean isNativeRunning() {
        try {
            return TProxyIsRunning();
        } catch (Throwable t) {
            return false;
        }
    }

    static {
        System.loadLibrary("hev-socks5-tunnel");
    }

    private ParcelFileDescriptor tunFd = null;
    private final Handler watchdogHandler = new Handler(Looper.getMainLooper());
    private final Runnable watchdog = new Runnable() {
        @Override
        public void run() {
            if (tunFd == null) return;
            if (!isNativeRunning()) {
                ProxyState.INSTANCE.recordError("tun2socks parou; VPN encerrada");
                stopVpn();
                return;
            }
            if (!ProxyServer.INSTANCE.isRunning()) {
                ProxyState.INSTANCE.recordError("proxy local parou; VPN encerrada");
                stopVpn();
                return;
            }
            watchdogHandler.postDelayed(this, 2000);
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        ConfigStore.INSTANCE.init(this);
        HistoryStore.INSTANCE.init(this);
        CaManager.INSTANCE.init(this);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            stopVpn();
            return START_NOT_STICKY;
        }
        startVpn();
        return START_STICKY;
    }

    private void startVpn() {
        if (tunFd != null) return;

        try {
            Builder builder = new Builder();
            builder.setSession("BurpImpure X");
            builder.setMtu(1500);
            builder.setBlocking(false);
            builder.addAddress("10.8.0.2", 32);
            builder.addRoute("0.0.0.0", 0);
            // IPv4-only VPN: an IPv6 default route can blackhole apps when the
            // native tunnel or the underlying network has no working IPv6 path.
            LinkProperties lp = linkProperties();
            addDnsServers(builder, lp);
            Network upstream = underlyingNetwork();
            try {
                builder.addDisallowedApplication(getPackageName());
            } catch (PackageManager.NameNotFoundException e) {
                ProxyState.INSTANCE.recordError("Não foi possível excluir o app da VPN: " + e.getMessage());
            }

            tunFd = builder.establish();
            if (tunFd == null) {
                ProxyState.INSTANCE.recordError("VPN não autorizada ou interface TUN indisponível");
                stopSelf();
                return;
            }

            showNotification();
            int proxyPort = ProxyServer.INSTANCE.start(this, 0, upstream);
            if (!ProxyServer.INSTANCE.isRunning() || proxyPort <= 0) {
                ProxyState.INSTANCE.recordError("Proxy local não conseguiu abrir uma porta");
                stopVpn();
                return;
            }

            File config = new File(getCacheDir(), "tproxy.conf");
            File nativeLog = new File(getCacheDir(), "tproxy.log");
            nativeLog.delete();
            String conf = "tunnel:\n" +
                    "  mtu: 1500\n" +
                    "  icmp: 'reply'\n" +
                    "socks5:\n" +
                    "  port: " + proxyPort + "\n" +
                    "  address: '127.0.0.1'\n" +
                    "  udp: 'udp'\n" +
                    "misc:\n" +
                    "  task-stack-size: 81920\n" +
                    "  log-file: '" + nativeLog.getAbsolutePath() + "'\n" +
                    "  log-level: info\n";
            try (FileOutputStream out = new FileOutputStream(config, false)) {
                out.write(conf.getBytes());
            }

            boolean started = TProxyStartService(config.getAbsolutePath(), tunFd.getFd());
            Log.i("BIPX", "proxyPort=" + proxyPort + " nativeStarted=" + started);
            if (!started) {
                ProxyState.INSTANCE.recordError("tun2socks não iniciou (config/ABI nativa)");
                stopVpn();
                return;
            }
            ProxyState.INSTANCE.recordError(null);
            ProxyState.INSTANCE.setVpnRunning(true);
            watchdogHandler.removeCallbacks(watchdog);
            watchdogHandler.postDelayed(watchdog, 2000);
        } catch (Throwable t) {
            Log.e("BIPX", "startVpn failed", t);
            ProxyState.INSTANCE.recordError(t.getClass().getSimpleName() + ": " + t.getMessage());
            stopVpn();
        }
    }

    private void stopVpn() {
        watchdogHandler.removeCallbacks(watchdog);
        try {
            TProxyStopService();
        } catch (Throwable ignored) {
        }
        ProxyServer.INSTANCE.stop();
        HistoryStore.INSTANCE.flush();
        ProxyState.INSTANCE.setVpnRunning(false);
        if (tunFd != null) {
            try {
                tunFd.close();
            } catch (Throwable ignored) {
            }
            tunFd = null;
        }
        stopForeground(true);
        Log.i("BIPX", "VPN stopped");
        stopSelf();
    }

    @Override
    public void onRevoke() {
        stopVpn();
        super.onRevoke();
    }

    @Override
    public void onDestroy() {
        stopVpn();
        super.onDestroy();
    }

    private Network underlyingNetwork() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return null;
            Network active = cm.getActiveNetwork();
            NetworkCapabilities activeCaps = active != null ? cm.getNetworkCapabilities(active) : null;
            if (active != null && activeCaps != null
                    && activeCaps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                    && !activeCaps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) {
                return active;
            }
            for (Network network : cm.getAllNetworks()) {
                NetworkCapabilities caps = cm.getNetworkCapabilities(network);
                if (caps == null) continue;
                if (caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                        && !caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) {
                    return network;
                }
            }
            return null;
        } catch (Throwable t) {
            return null;
        }
    }

    private LinkProperties linkProperties() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null || cm.getActiveNetwork() == null) return null;
            return cm.getLinkProperties(cm.getActiveNetwork());
        } catch (Throwable t) {
            return null;
        }
    }

    private void addDnsServers(Builder builder, LinkProperties lp) {
        java.util.List<InetAddress> dns = lp != null ? lp.getDnsServers() : null;
        java.util.List<InetAddress> ipv4 = new java.util.ArrayList<>();
        if (dns != null) {
            for (InetAddress address : dns) {
                if (address instanceof Inet4Address) ipv4.add(address);
            }
        }
        if (!ipv4.isEmpty()) {
            int added = 0;
            for (InetAddress address : ipv4) {
                if (added >= 2) break;
                if (addDnsServer(builder, address)) added++;
            }
            if (added > 0) return;
        }
        // The VPN is IPv4-only, so prefer IPv4 resolvers. If the underlying
        // network only advertises IPv6 DNS, those queries bypass the tunnel.
        if (dns != null) {
            int added = 0;
            for (InetAddress address : dns) {
                if (added >= 2) break;
                if (addDnsServer(builder, address)) added++;
            }
            if (added > 0) return;
        }
        builder.addDnsServer("1.1.1.1");
        builder.addDnsServer("8.8.8.8");
    }

    private boolean addDnsServer(Builder builder, InetAddress address) {
        try {
            builder.addDnsServer(address);
            return true;
        } catch (Throwable t) {
            return false;
        }
    }

    private void showNotification() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL,
                    getString(R.string.notification_channel),
                    NotificationManager.IMPORTANCE_LOW
            );
            manager.createNotificationChannel(channel);
        }

        Intent open = new Intent(this, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pending = PendingIntent.getActivity(
                this,
                0,
                open,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT
        );

        Notification notification = new NotificationCompat.Builder(this, CHANNEL)
                .setContentTitle(getString(R.string.notification_title))
                .setContentText(getString(R.string.notification_text))
                .setSmallIcon(R.drawable.ic_stat_shield)
                .setOngoing(true)
                .setContentIntent(pending)
                .build();

        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(1, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        } else {
            startForeground(1, notification);
        }
    }
}
