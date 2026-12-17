package com.burpimpure.android.net

import android.util.Log

import io.netty.bootstrap.Bootstrap
import io.netty.channel.ChannelFactory
import io.netty.channel.ChannelFutureListener
import io.netty.channel.ChannelHandlerContext
import io.netty.channel.ChannelInitializer
import io.netty.channel.ChannelOption
import io.netty.channel.SimpleChannelInboundHandler
import io.netty.channel.socket.SocketChannel
import io.netty.channel.socket.nio.NioSocketChannel
import java.nio.channels.SocketChannel as NioSocket
import io.netty.handler.codec.socksx.v5.DefaultSocks5CommandResponse
import io.netty.handler.codec.socksx.v5.DefaultSocks5InitialResponse
import io.netty.handler.codec.socksx.v5.Socks5AddressType
import io.netty.handler.codec.socksx.v5.Socks5AuthMethod
import io.netty.handler.codec.socksx.v5.Socks5CommandRequest
import io.netty.handler.codec.socksx.v5.Socks5CommandRequestDecoder
import io.netty.handler.codec.socksx.v5.Socks5CommandStatus
import io.netty.handler.codec.socksx.v5.Socks5CommandType
import io.netty.handler.codec.socksx.v5.Socks5InitialRequest
import io.netty.handler.codec.socksx.v5.Socks5InitialRequestDecoder

class Socks5InitialHandler : SimpleChannelInboundHandler<Socks5InitialRequest>() {
    override fun channelRead0(ctx: ChannelHandlerContext, msg: Socks5InitialRequest) {
        ctx.writeAndFlush(DefaultSocks5InitialResponse(Socks5AuthMethod.NO_AUTH))
        val pipeline = ctx.pipeline()
        // Add the command decoder before removing the initial decoder: if the
        // client pipelined the command in the same TCP segment, the initial
        // decoder forwards its remaining bytes to the next handler on removal.
        pipeline.addLast(Socks5CommandRequestDecoder())
        pipeline.addLast(Socks5CommandHandler())
        pipeline.remove(this)
        if (pipeline.get(Socks5InitialRequestDecoder::class.java) != null) {
            pipeline.remove(Socks5InitialRequestDecoder::class.java)
        }
    }

    override fun exceptionCaught(ctx: ChannelHandlerContext, cause: Throwable) {
        ProxyState.recordError("SOCKS: ${cause.javaClass.simpleName}: ${cause.message}")
        Log.w("BIPX", "SOCKS exception", cause)
        ctx.close()
    }
}

class Socks5CommandHandler : SimpleChannelInboundHandler<Socks5CommandRequest>() {
    override fun channelRead0(ctx: ChannelHandlerContext, req: Socks5CommandRequest) {
        when (req.type()) {
            Socks5CommandType.CONNECT -> connect(ctx, req)
            Socks5CommandType.UDP_ASSOCIATE -> UdpRelay.associate(ctx, req)
            else -> {
                ctx.writeAndFlush(
                    DefaultSocks5CommandResponse(Socks5CommandStatus.COMMAND_UNSUPPORTED, Socks5AddressType.IPv4),
                )
                ctx.close()
            }
        }
    }

    private fun connect(ctx: ChannelHandlerContext, req: Socks5CommandRequest) {
        val host = req.dstAddr()
        val port = req.dstPort()
        val client = ctx.channel()

        Bootstrap()
            .group(client.eventLoop())
            .channelFactory(object : ChannelFactory<NioSocketChannel> {
                override fun newChannel(): NioSocketChannel {
                    val socket = NioSocket.open()
                    ProxyServer.bindUpstream(socket.socket())
                    return NioSocketChannel(socket)
                }
            })
            .option(ChannelOption.CONNECT_TIMEOUT_MILLIS, 15000)
            .handler(object : ChannelInitializer<SocketChannel>() {
                override fun initChannel(ch: SocketChannel) {
                    ch.pipeline().addLast(RelayHandler(client))
                }
            })
            .connect(host, port)
            .addListener(ChannelFutureListener { future ->
                if (!future.isSuccess) {
                    val cause = future.cause()
                    val msg = "connect $host:$port: ${cause?.javaClass?.simpleName ?: "?"}: ${cause?.message ?: ""}"
                    ProxyState.recordError(msg)
                    Log.w("BIPX", msg, cause)
                    ctx.writeAndFlush(
                        DefaultSocks5CommandResponse(Socks5CommandStatus.FAILURE, Socks5AddressType.IPv4),
                    )
                    ctx.close()
                } else {
                    ctx.writeAndFlush(
                        DefaultSocks5CommandResponse(
                            Socks5CommandStatus.SUCCESS,
                            Socks5AddressType.IPv4,
                            "0.0.0.0",
                            0,
                        ),
                    )

                    val pipeline = ctx.pipeline()
                    if (pipeline.get(Socks5CommandRequestDecoder::class.java) != null) {
                        pipeline.remove(Socks5CommandRequestDecoder::class.java)
                    }
                    if (pipeline.get(Socks5CommandHandler::class.java) != null) {
                        pipeline.remove(Socks5CommandHandler::class.java)
                    }

                    val upstream = future.channel()
                    try {
                        if (port == 80 || port == 443) {
                            MitmInstaller.install(client, upstream, host, port)
                        } else {
                            pipeline.addLast(RelayHandler(upstream))
                        }
                    } catch (e: Exception) {
                        ProxyState.recordError("MITM $host:$port: ${e.message}")
                        Log.e("BIPX", "MITM install failed for $host:$port", e)
                        client.close()
                        upstream.close()
                    }
                }
            })
    }

    override fun exceptionCaught(ctx: ChannelHandlerContext, cause: Throwable) {
        ProxyState.recordError("SOCKS command: ${cause.javaClass.simpleName}: ${cause.message}")
        Log.w("BIPX", "SOCKS command exception", cause)
        ctx.close()
    }
}
