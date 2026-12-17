package com.burpimpure.android.net

import android.content.Context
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

object ProxyServer {
    private var boss: EventLoopGroup? = null
    private var worker: EventLoopGroup? = null
    private var server: Channel? = null

    @Volatile
    var running: Boolean = false
        private set

    fun isRunning(): Boolean = running

    fun start(context: Context, port: Int = 1080) {
        if (running) return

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
                        ch.pipeline().addLast(Socks5InitialRequestDecoder())
                        ch.pipeline().addLast(Socks5InitialHandler())
                    }
                })
            server = bootstrap.bind("127.0.0.1", port).sync().channel()
            running = true
        } catch (_: Exception) {
            stop()
        }
    }

    fun stop() {
        running = false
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
