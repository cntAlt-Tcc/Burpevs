package com.burpimpure.android.net

import android.content.Context
import android.net.Network
import android.util.Log
import com.burpimpure.android.ca.CaManager
import io.netty.bootstrap.ServerBootstrap
import io.netty.channel.Channel
import io.netty.channel.ChannelInitializer
import io.netty.channel.ChannelOption
import io.netty.channel.EventLoopGroup
import io.netty.channel.nio.NioEventLoopGroup
import io.netty.channel.socket.SocketChannel
import io.netty.channel.socket.nio.NioServerSocketChannel
import io.netty.handler.codec.socksx.v5.Socks5InitialRequestDecoder
import io.netty.handler.codec.socksx.v5.Socks5ServerEncoder

object ProxyServer {
    private var boss: EventLoopGroup? = null
    private var worker: EventLoopGroup? = null
    private var server: Channel? = null

    @Volatile
    var running: Boolean = false
        private set

    @Volatile
    private var boundPort: Int = 0

    @Volatile
    private var upstreamNetwork: Network? = null

    fun isRunning(): Boolean = running

    fun port(): Int = boundPort

    fun selfTest(timeoutMs: Int = 1500): String {
        if (!running || boundPort <= 0) return "parado"
        return try {
            java.net.Socket().use { socket ->
                socket.connect(java.net.InetSocketAddress("127.0.0.1", boundPort), timeoutMs)
                socket.soTimeout = timeoutMs
                socket.getOutputStream().apply {
                    write(byteArrayOf(5, 1, 0))
                    flush()
                }
                val input = socket.getInputStream()
                val reply = ByteArray(2)
                var read = 0
                while (read < reply.size) {
                    val n = input.read(reply, read, reply.size - read)
                    if (n < 0) break
                    read += n
                }
                if (read != 2 || reply[0].toInt() != 5 || reply[1].toInt() != 0) {
                    return "SOCKS5 sem resposta"
                }
                val output = socket.getOutputStream()
                // Port 53 is relayed raw (not MITM), so this checks the
                // upstream network without polluting the capture history.
                output.write(byteArrayOf(5, 1, 0, 1, 1, 1, 1, 1, 0, 53))
                output.flush()
                val connect = ByteArray(10)
                var got = 0
                while (got < connect.size) {
                    val n = input.read(connect, got, connect.size - got)
                    if (n < 0) break
                    got += n
                }
                if (got >= 2 && connect[1].toInt() == 0) "SOCKS5 ok, upstream ok"
                else "SOCKS5 ok, upstream falhou"
            }
        } catch (e: Exception) {
            "SOCKS5 erro: ${e.message}"
        }
    }

    fun start(context: Context, port: Int = 0, network: Network? = null): Int {
        if (running) return boundPort
        upstreamNetwork = network

        Thread({
            try {
                CaManager.ensure()
            } catch (_: Exception) {
            }
        }, "bipx-ca-init").start()

        boss = NioEventLoopGroup(1)
        worker = NioEventLoopGroup()
        try {
            val bootstrap = ServerBootstrap()
            bootstrap
                .group(boss, worker)
                .channel(NioServerSocketChannel::class.java)
                .option(ChannelOption.SO_REUSEADDR, true)
                .childHandler(object : ChannelInitializer<SocketChannel>() {
                    override fun initChannel(ch: SocketChannel) {
                        ch.pipeline().addLast(Socks5ServerEncoder.DEFAULT)
                        ch.pipeline().addLast(Socks5InitialRequestDecoder())
                        ch.pipeline().addLast(Socks5InitialHandler())
                    }
                })
            server = bootstrap.bind("127.0.0.1", port).sync().channel()
            boundPort = (server!!.localAddress() as java.net.InetSocketAddress).port
            running = true
        } catch (e: Exception) {
            ProxyState.recordError("Proxy local: ${e.javaClass.simpleName}: ${e.message}")
            Log.e("BIPX", "proxy start failed", e)
            stop()
        }
        return boundPort
    }

    fun bindUpstream(socket: java.net.Socket): Boolean {
        val network = upstreamNetwork ?: return false
        return try {
            network.bindSocket(socket)
            true
        } catch (e: Exception) {
            Log.w("BIPX", "bind socket to underlying network failed", e)
            false
        }
    }

    fun bindUpstream(socket: java.net.DatagramSocket): Boolean {
        val network = upstreamNetwork ?: return false
        return try {
            network.bindSocket(socket)
            true
        } catch (e: Exception) {
            Log.w("BIPX", "bind datagram to underlying network failed", e)
            false
        }
    }

    fun stop() {
        running = false
        upstreamNetwork = null
        boundPort = 0
        try {
            server?.close()?.sync()
        } catch (_: Exception) {
        }
        server = null
        boss?.shutdownGracefully()
        worker?.shutdownGracefully()
        boss = null
        worker = null
    }
}
