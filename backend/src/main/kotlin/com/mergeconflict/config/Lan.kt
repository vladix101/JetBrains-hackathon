package com.mergeconflict.config

import java.net.Inet4Address
import java.net.NetworkInterface

object Lan {
    private val VIRTUAL = listOf("docker", "br-", "veth", "virbr", "vmnet", "vboxnet")

    // Windows names adapters generically (ethernet_32774), so look at the description too.
    private val VIRTUAL_DESCRIPTIONS = listOf("hyper-v", "virtualbox", "vmware", "wsl", "tap-windows", "wintun")

    private fun isVirtual(nic: NetworkInterface): Boolean =
        nic.isVirtual || VIRTUAL.any { nic.name.startsWith(it) } ||
            VIRTUAL_DESCRIPTIONS.any { nic.displayName.orEmpty().lowercase().contains(it) }

    /** IPv4 addresses of this machine, the most likely LAN address first. */
    fun addresses(): List<String> = NetworkInterface.getNetworkInterfaces().asSequence()
        .filter { it.isUp && !it.isLoopback }
        .flatMap { nic ->
            val virtual = isVirtual(nic)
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
