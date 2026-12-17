package com.burpimpure.android.ca

import android.app.Activity
import android.content.ContentValues
import android.content.Context
import android.content.SharedPreferences
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.security.KeyChain
import android.util.Base64
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKeys
import io.netty.handler.ssl.ApplicationProtocolConfig
import io.netty.handler.ssl.ApplicationProtocolNames
import io.netty.handler.ssl.SslContext
import io.netty.handler.ssl.SslContextBuilder
import io.netty.util.NetUtil
import org.bouncycastle.asn1.x500.X500Name
import org.bouncycastle.asn1.x500.X500NameBuilder
import org.bouncycastle.asn1.x500.style.BCStyle
import org.bouncycastle.asn1.x509.BasicConstraints
import org.bouncycastle.asn1.x509.ExtendedKeyUsage
import org.bouncycastle.asn1.x509.Extension
import org.bouncycastle.asn1.x509.GeneralName
import org.bouncycastle.asn1.x509.GeneralNames
import org.bouncycastle.asn1.x509.KeyPurposeId
import org.bouncycastle.asn1.x509.KeyUsage
import org.bouncycastle.cert.jcajce.JcaX509CertificateConverter
import org.bouncycastle.cert.jcajce.JcaX509ExtensionUtils
import org.bouncycastle.cert.jcajce.JcaX509v3CertificateBuilder
import org.bouncycastle.jce.provider.BouncyCastleProvider
import org.bouncycastle.operator.jcajce.JcaContentSignerBuilder
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.math.BigInteger
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.PrivateKey
import java.security.SecureRandom
import java.security.Security
import java.security.cert.Certificate
import java.security.cert.X509Certificate
import java.util.Date
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit

object CaManager {
    private const val CA_FILE = "bipx-ca.p12"
    private const val CA_ALIAS = "bipx-ca"
    private const val CA_CN = "BurpImpure X CA"
    private const val PREFS = "bipx_ca"
    const val REQUEST_INSTALL_CA = 0xCA01

    private val bc = BouncyCastleProvider()
    private var appContext: Context? = null
    private var caKey: PrivateKey? = null
    private var caCert: X509Certificate? = null
    private var leafKeyPair: KeyPair? = null
    private val leafCerts = ConcurrentHashMap<String, X509Certificate>()
    private val sslContexts = ConcurrentHashMap<String, SslContext>()
    private val lock = Any()

    fun init(context: Context) {
        appContext = context.applicationContext
    }

    fun ensure() {
        if (caCert != null && caKey != null) return
        synchronized(lock) {
            if (caCert != null && caKey != null) return
            try {
                Security.addProvider(bc)
            } catch (_: Exception) {
            }
            val ctx = appContext ?: error("CaManager.init() not called")
            val file = File(ctx.filesDir, CA_FILE)
            val password = password(ctx)
            if (file.exists()) {
                try {
                    val ks = KeyStore.getInstance("PKCS12")
                    FileInputStream(file).use { ks.load(it, password.toCharArray()) }
                    caKey = ks.getKey(CA_ALIAS, password.toCharArray()) as PrivateKey
                    caCert = ks.getCertificate(CA_ALIAS) as X509Certificate
                    leafKeyPair = generateKeyPair()
                    return
                } catch (_: Exception) {
                    file.delete()
                }
            }
            val pair = generateKeyPair(3072)
            val cert = buildCaCert(pair)
            val ks = KeyStore.getInstance("PKCS12")
            ks.load(null, null)
            ks.setKeyEntry(CA_ALIAS, pair.private, password.toCharArray(), arrayOf<Certificate>(cert))
            FileOutputStream(file).use { ks.store(it, password.toCharArray()) }
            caKey = pair.private
            caCert = cert
            leafKeyPair = generateKeyPair()
        }
    }

    fun caCertificate(): X509Certificate {
        ensure()
        return caCert!!
    }

    fun isReady(): Boolean = caCert != null && caKey != null

    fun caPem(): String {
        val der = caCertificate().encoded
        val b64 = Base64.encodeToString(der, Base64.NO_WRAP)
        return "-----BEGIN CERTIFICATE-----\n$b64\n-----END CERTIFICATE-----\n"
    }

    fun install(activity: Activity) {
        ensure()
        val intent = KeyChain.createInstallIntent()
        intent.putExtra(KeyChain.EXTRA_CERTIFICATE, caCertificate().encoded)
        intent.putExtra(KeyChain.EXTRA_NAME, CA_CN)
        activity.startActivityForResult(intent, REQUEST_INSTALL_CA)
    }

    fun saveCaFile(context: Context): String {
        ensure()
        val name = "burpimpure-ca.crt"
        val bytes = caPem().toByteArray(Charsets.UTF_8)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            try {
                val resolver = context.contentResolver
                val values = ContentValues().apply {
                    put(MediaStore.MediaColumns.DISPLAY_NAME, name)
                    put(MediaStore.MediaColumns.MIME_TYPE, "application/x-x509-ca-cert")
                    put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/burpimpure")
                    put(MediaStore.MediaColumns.IS_PENDING, 1)
                }
                val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                if (uri != null) {
                    resolver.openOutputStream(uri)?.use { it.write(bytes) }
                    values.clear()
                    values.put(MediaStore.MediaColumns.IS_PENDING, 0)
                    resolver.update(uri, values, null, null)
                    return "Download/burpimpure/$name"
                }
            } catch (_: Exception) {
            }
        }
        val base = context.getExternalFilesDir(null) ?: context.filesDir
        val dir = File(base, "burpimpure")
        dir.mkdirs()
        val file = File(dir, name)
        file.writeBytes(bytes)
        return file.absolutePath
    }

    fun leafContext(host: String): SslContext {
        ensure()
        val key = host.lowercase().trim().trimEnd('.')
        sslContexts[key]?.let { return it }
        synchronized(lock) {
            sslContexts[key]?.let { return it }
            val pair = leafKeyPair ?: generateKeyPair().also { leafKeyPair = it }
            val cert = leafCerts[key] ?: buildLeafCert(key, pair).also { leafCerts[key] = it }
            val ssl = SslContextBuilder.forServer(pair.private, cert)
                .applicationProtocolConfig(
                    ApplicationProtocolConfig(
                        ApplicationProtocolConfig.Protocol.ALPN,
                        ApplicationProtocolConfig.SelectorFailureBehavior.NO_ADVERTISE,
                        ApplicationProtocolConfig.SelectedListenerFailureBehavior.ACCEPT,
                        ApplicationProtocolNames.HTTP_1_1,
                    ),
                )
                .build()
            sslContexts[key] = ssl
            return ssl
        }
    }

    private fun buildCaCert(pair: KeyPair): X509Certificate {
        val subject = X500NameBuilder(BCStyle.INSTANCE)
            .addRDN(BCStyle.CN, CA_CN)
            .addRDN(BCStyle.O, "BurpImpure")
            .addRDN(BCStyle.C, "BR")
            .build()
        val now = System.currentTimeMillis()
        val builder = JcaX509v3CertificateBuilder(
            subject,
            BigInteger(64, SecureRandom()),
            Date(now - TimeUnit.DAYS.toMillis(1)),
            Date(now + TimeUnit.DAYS.toMillis(3650)),
            subject,
            pair.public,
        )
        val ext = JcaX509ExtensionUtils()
        builder.addExtension(Extension.basicConstraints, true, BasicConstraints(true))
        builder.addExtension(
            Extension.keyUsage,
            true,
            KeyUsage(KeyUsage.keyCertSign or KeyUsage.cRLSign or KeyUsage.digitalSignature),
        )
        builder.addExtension(Extension.subjectKeyIdentifier, false, ext.createSubjectKeyIdentifier(pair.public))
        builder.addExtension(Extension.authorityKeyIdentifier, false, ext.createAuthorityKeyIdentifier(pair.public))
        val signer = JcaContentSignerBuilder("SHA256withRSA").setProvider(bc).build(pair.private)
        return JcaX509CertificateConverter().setProvider(bc).getCertificate(builder.build(signer))
    }

    private fun buildLeafCert(host: String, pair: KeyPair): X509Certificate {
        val ca = caCert ?: error("CA not ready")
        val key = caKey ?: error("CA key not ready")
        val subject = X500NameBuilder(BCStyle.INSTANCE).addRDN(BCStyle.CN, host).build()
        val now = System.currentTimeMillis()
        val builder = JcaX509v3CertificateBuilder(
            X500Name.getInstance(ca.subjectX500Principal.encoded),
            BigInteger(64, SecureRandom()),
            Date(now - TimeUnit.DAYS.toMillis(1)),
            Date(now + TimeUnit.DAYS.toMillis(365)),
            subject,
            pair.public,
        )
        val ext = JcaX509ExtensionUtils()
        builder.addExtension(Extension.basicConstraints, true, BasicConstraints(false))
        builder.addExtension(
            Extension.keyUsage,
            true,
            KeyUsage(KeyUsage.digitalSignature or KeyUsage.keyEncipherment),
        )
        builder.addExtension(
            Extension.extendedKeyUsage,
            false,
            ExtendedKeyUsage(KeyPurposeId.id_kp_serverAuth),
        )
        val generalName = if (NetUtil.isValidIpV4Address(host) || NetUtil.isValidIpV6Address(host)) {
            GeneralName(GeneralName.iPAddress, host)
        } else {
            GeneralName(GeneralName.dNSName, host)
        }
        builder.addExtension(Extension.subjectAlternativeName, false, GeneralNames(generalName))
        builder.addExtension(Extension.subjectKeyIdentifier, false, ext.createSubjectKeyIdentifier(pair.public))
        builder.addExtension(Extension.authorityKeyIdentifier, false, ext.createAuthorityKeyIdentifier(ca))
        val signer = JcaContentSignerBuilder("SHA256withRSA").setProvider(bc).build(key)
        return JcaX509CertificateConverter().setProvider(bc).getCertificate(builder.build(signer))
    }

    private fun generateKeyPair(bits: Int = 2048): KeyPair {
        val gen = KeyPairGenerator.getInstance("RSA")
        gen.initialize(bits, SecureRandom())
        return gen.generateKeyPair()
    }

    private fun password(context: Context): String {
        val prefs = securePrefs(context)
        val existing = prefs.getString("ca_password", null)
        if (existing != null) return existing
        val bytes = ByteArray(32).also { SecureRandom().nextBytes(it) }
        val value = Base64.encodeToString(bytes, Base64.NO_WRAP)
        prefs.edit().putString("ca_password", value).apply()
        return value
    }

    private fun securePrefs(context: Context): SharedPreferences = try {
        val masterKeyAlias = MasterKeys.getOrCreate(MasterKeys.AES256_GCM_SPEC)
        EncryptedSharedPreferences.create(
            PREFS,
            masterKeyAlias,
            context,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
        )
    } catch (_: Exception) {
        context.getSharedPreferences(PREFS + "_fallback", Context.MODE_PRIVATE)
    }
}
