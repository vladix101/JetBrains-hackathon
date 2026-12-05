package com.mergeconflict.config

import java.net.Inet4Address
import java.net.NetworkInterface

object Lan {
    private val VIRTUAL = listOf("docker", "br-", "veth", "virbr", "vmnet", "vboxnet")

    /** IPv4 addresses of this machine, the most likely LAN address first. */
    fun addresses(): List<String> = NetworkInterface.getNetworkInterfaces().asSequence()
        .filter { it.isUp && !it.isLoopback }
        .flatMap { nic ->
            val virtual = VIRTUAL.any { nic.name.startsWith(it) }
            nic.inetAddresses.asSequence()
                .filterIsInstance<Inet4Address>()
                .filterNot { it.isLoopbackAddress || it.isLinkLocalAddress }
                .map { address -> address to virtual }
        }
        // Private addresses on real interfaces come first.
        .sortedWith(compareBy({ it.second }, { !it.first.isSiteLocalAddress }))
        .map { it.first.hostAddress }
        .toList()

    fun baseUrl(config: AppConfig, port: Int = config.port): String =
        config.publicBaseUrl ?: "http://${addresses().firstOrNull() ?: "localhost"}:$port"
}
