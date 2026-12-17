package com.burpimpure.android.net

import io.netty.channel.ChannelHandlerContext
import io.netty.channel.ChannelInboundHandlerAdapter
import io.netty.handler.codec.socksx.v5.DefaultSocks5CommandResponse
import io.netty.handler.codec.socksx.v5.Socks5AddressType
import io.netty.handler.codec.socksx.v5.Socks5CommandRequest
import io.netty.handler.codec.socksx.v5.Socks5CommandStatus
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.SocketTimeoutException
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

object UdpRelay {
    fun associate(ctx: ChannelHandlerContext, req: Socks5CommandRequest) {
        val clientSocket = try {
            DatagramSocket(InetSocketAddress(InetAddress.getByName("127.0.0.1"), 0))
        } catch (e: Exception) {
            ctx.writeAndFlush(
                DefaultSocks5CommandResponse(Socks5CommandStatus.FAILURE, Socks5AddressType.IPv4),
            )
            ctx.close()
            return
        }

        val port = clientSocket.localPort
        ctx.writeAndFlush(
            DefaultSocks5CommandResponse(
                Socks5CommandStatus.SUCCESS,
                Socks5AddressType.IPv4,
                "127.0.0.1",
                port,
            ),
        )

        val closed = AtomicBoolean(false)
        val upstreamSocket = DatagramSocket()
        ProxyServer.bindUpstream(upstreamSocket)
        val clientAddress = AtomicReference<InetSocketAddress?>()
        upstreamSocket.soTimeout = 1000

        val outbound = Thread({
            val buf = ByteArray(65535)
            while (!closed.get()) {
                try {
                    val packet = DatagramPacket(buf, buf.size)
                    clientSocket.receive(packet)
                    val parsed = parse(packet.data, packet.length) ?: continue
                    clientAddress.set(packet.socketAddress as? InetSocketAddress)
                    upstreamSocket.send(
                        DatagramPacket(parsed.data, parsed.data.size, parsed.address, parsed.port),
                    )
                } catch (_: Exception) {
                    // keep the relay alive for the next datagram
                }
            }
        }, "bipx-udp-out").apply { isDaemon = true }
        outbound.start()

        val inbound = Thread({
            val rbuf = ByteArray(65535)
            while (!closed.get()) {
                try {
                    val response = DatagramPacket(rbuf, rbuf.size)
                    upstreamSocket.receive(response)
                    val target = clientAddress.get() ?: continue
                    val out = build(response.address, response.port, response.data, response.length)
                    clientSocket.send(DatagramPacket(out, out.size, target))
                } catch (_: SocketTimeoutException) {
                    // normal: let the loop check closed
                } catch (_: Exception) {
                    // keep the relay alive for the next datagram
                }
            }
        }, "bipx-udp-in").apply { isDaemon = true }
        inbound.start()

        val pipeline = ctx.pipeline()
        if (pipeline.get(io.netty.handler.codec.socksx.v5.Socks5CommandRequestDecoder::class.java) != null) {
            pipeline.remove(io.netty.handler.codec.socksx.v5.Socks5CommandRequestDecoder::class.java)
        }
        if (pipeline.get(Socks5CommandHandler::class.java) != null) {
            pipeline.remove(Socks5CommandHandler::class.java)
        }
        ctx.pipeline().addLast(object : ChannelInboundHandlerAdapter() {
            override fun channelInactive(ctx2: ChannelHandlerContext) {
                closed.set(true)
                try { clientSocket.close() } catch (_: Exception) {}
                try { upstreamSocket.close() } catch (_: Exception) {}
            }
        })
    }

    private data class Parsed(
        val address: InetAddress,
        val port: Int,
        val data: ByteArray,
    )

    private fun parse(bytes: ByteArray, length: Int): Parsed? {
        if (length < 10) return null
        if (bytes[0].toInt() != 0 || bytes[1].toInt() != 0) return null
        if (bytes[2].toInt() != 0) return null // fragmentation is not supported
        var offset = 4
        val atyp = bytes[3].toInt() and 0xff
        val address: InetAddress
        when (atyp) {
            1 -> {
                if (length < offset + 4 + 2) return null
                address = InetAddress.getByAddress(bytes.copyOfRange(offset, offset + 4))
                offset += 4
            }

            3 -> {
                if (length < offset + 1) return null
                val len = bytes[offset].toInt() and 0xff
                offset += 1
                if (length < offset + len + 2) return null
                val host = String(bytes, offset, len, Charsets.UTF_8)
                address = InetAddress.getByName(host)
                offset += len
            }

            4 -> {
                if (length < offset + 16 + 2) return null
                address = InetAddress.getByAddress(bytes.copyOfRange(offset, offset + 16))
                offset += 16
            }

            else -> return null
        }
        val port = ((bytes[offset].toInt() and 0xff) shl 8) or (bytes[offset + 1].toInt() and 0xff)
        offset += 2
        return Parsed(address, port, bytes.copyOfRange(offset, length))
    }

    private fun build(address: InetAddress, port: Int, data: ByteArray, length: Int): ByteArray {
        val addr = address.address
        val atyp = if (addr.size == 16) 4 else 1
        val out = ByteArray(4 + addr.size + 2 + length)
        out[0] = 0
        out[1] = 0
        out[2] = 0
        out[3] = atyp.toByte()
        System.arraycopy(addr, 0, out, 4, addr.size)
        var offset = 4 + addr.size
        out[offset++] = ((port shr 8) and 0xff).toByte()
        out[offset++] = (port and 0xff).toByte()
        System.arraycopy(data, 0, out, offset, length)
        return out
    }
}
