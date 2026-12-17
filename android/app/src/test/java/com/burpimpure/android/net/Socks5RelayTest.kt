package com.burpimpure.android.net

import io.netty.bootstrap.ServerBootstrap
import io.netty.channel.Channel
import io.netty.channel.ChannelInitializer
import io.netty.channel.nio.NioEventLoopGroup
import io.netty.channel.socket.SocketChannel
import io.netty.channel.socket.nio.NioServerSocketChannel
import io.netty.handler.codec.socksx.v5.Socks5InitialRequestDecoder
import io.netty.handler.codec.socksx.v5.Socks5ServerEncoder
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.io.DataInputStream
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import kotlin.concurrent.thread

class Socks5RelayTest {
    private lateinit var boss: NioEventLoopGroup
    private lateinit var worker: NioEventLoopGroup
    private lateinit var server: Channel
    private lateinit var tcpEcho: ServerSocket
    private lateinit var udpEcho: DatagramSocket
    private var proxyPort = 0

    @Before
    fun setUp() {
        tcpEcho = ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"))
        thread(isDaemon = true) {
            while (!tcpEcho.isClosed) {
                try {
                    val s = tcpEcho.accept()
                    thread(isDaemon = true) {
                        s.use {
                            val buf = ByteArray(4096)
                            while (true) {
                                val n = it.getInputStream().read(buf)
                                if (n < 0) break
                                it.getOutputStream().write(buf, 0, n)
                                it.getOutputStream().flush()
                            }
                        }
                    }
                } catch (_: Exception) {
                }
            }
        }
        udpEcho = DatagramSocket(0, InetAddress.getByName("127.0.0.1"))
        thread(isDaemon = true) {
            val buf = ByteArray(65535)
            while (!udpEcho.isClosed) {
                try {
                    val p = DatagramPacket(buf, buf.size)
                    udpEcho.receive(p)
                    udpEcho.send(DatagramPacket(p.data, p.length, p.socketAddress))
                } catch (_: Exception) {
                }
            }
        }

        boss = NioEventLoopGroup(1)
        worker = NioEventLoopGroup(1)
        server = ServerBootstrap()
            .group(boss, worker)
            .channel(NioServerSocketChannel::class.java)
            .childHandler(object : ChannelInitializer<SocketChannel>() {
                override fun initChannel(ch: SocketChannel) {
                    ch.pipeline().addLast(Socks5ServerEncoder.DEFAULT)
                    ch.pipeline().addLast(Socks5InitialRequestDecoder())
                    ch.pipeline().addLast(Socks5InitialHandler())
                }
            })
            .bind("127.0.0.1", 0)
            .sync()
            .channel()
        proxyPort = (server.localAddress() as InetSocketAddress).port
    }

    @After
    fun tearDown() {
        try { server.close().sync() } catch (_: Exception) {}
        boss.shutdownGracefully()
        worker.shutdownGracefully()
        try { tcpEcho.close() } catch (_: Exception) {}
        try { udpEcho.close() } catch (_: Exception) {}
    }

    @Test
    fun tcpConnectRelaysBytes() {
        Socket("127.0.0.1", proxyPort).use { s ->
            s.soTimeout = 5000
            val out = s.getOutputStream()
            val inp = DataInputStream(s.getInputStream())
            out.write(byteArrayOf(5, 1, 0))
            out.flush()
            assertArrayEquals(byteArrayOf(5, 0), readN(inp, 2))

            out.write(connectRequest(tcpEcho.localPort))
            out.flush()
            val resp = readN(inp, 10)
            assertEquals(5, resp[0].toInt())
            assertEquals(0, resp[1].toInt())

            out.write("hello".toByteArray())
            out.flush()
            assertEquals("hello", String(readN(inp, 5)))
        }
    }

    @Test
    fun udpAssociateRelaysDatagrams() {
        Socket("127.0.0.1", proxyPort).use { s ->
            s.soTimeout = 5000
            val out = s.getOutputStream()
            val inp = DataInputStream(s.getInputStream())
            out.write(byteArrayOf(5, 1, 0))
            out.flush()
            assertArrayEquals(byteArrayOf(5, 0), readN(inp, 2))

            out.write(byteArrayOf(5, 3, 0, 1, 0, 0, 0, 0, 0, 0))
            out.flush()
            val resp = readN(inp, 10)
            assertEquals(5, resp[0].toInt())
            assertEquals(0, resp[1].toInt())
            val bndPort = ((resp[8].toInt() and 0xff) shl 8) or (resp[9].toInt() and 0xff)
            assertTrue(bndPort > 0)

            DatagramSocket().use { udp ->
                udp.soTimeout = 5000
                val payload = "ping".toByteArray()
                val packet = ByteArray(4 + 4 + 2 + payload.size)
                packet[3] = 1
                System.arraycopy(udpEcho.localAddress.address, 0, packet, 4, 4)
                packet[8] = ((udpEcho.localPort shr 8) and 0xff).toByte()
                packet[9] = (udpEcho.localPort and 0xff).toByte()
                System.arraycopy(payload, 0, packet, 10, payload.size)
                udp.send(DatagramPacket(packet, packet.size, InetAddress.getByName("127.0.0.1"), bndPort))

                val buf = ByteArray(1024)
                val received = DatagramPacket(buf, buf.size)
                udp.receive(received)
                val data = buf.copyOfRange(10, received.length)
                assertEquals("ping", String(data))
            }
        }
    }

    @Test
    fun pipelinedInitialAndCommandAreHandled() {
        Socket("127.0.0.1", proxyPort).use { s ->
            s.soTimeout = 5000
            val out = s.getOutputStream()
            val inp = DataInputStream(s.getInputStream())
            out.write(byteArrayOf(5, 1, 0) + connectRequest(tcpEcho.localPort))
            out.flush()
            assertArrayEquals(byteArrayOf(5, 0), readN(inp, 2))
            val resp = readN(inp, 10)
            assertEquals(5, resp[0].toInt())
            assertEquals(0, resp[1].toInt())
        }
    }

    private fun connectRequest(port: Int): ByteArray {
        val addr = InetAddress.getByName("127.0.0.1").address
        val out = ByteArray(4 + 4 + 2)
        out[0] = 5
        out[1] = 1
        out[2] = 0
        out[3] = 1
        System.arraycopy(addr, 0, out, 4, 4)
        out[8] = ((port shr 8) and 0xff).toByte()
        out[9] = (port and 0xff).toByte()
        return out
    }

    private fun readN(input: DataInputStream, n: Int): ByteArray {
        val out = ByteArray(n)
        input.readFully(out)
        return out
    }
}
