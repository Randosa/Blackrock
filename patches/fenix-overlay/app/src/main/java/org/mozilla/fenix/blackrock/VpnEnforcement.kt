package org.mozilla.fenix.blackrock

import android.app.admin.DeviceAdminReceiver
import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.UserManager
import android.util.Base64
import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.PBEKeySpec

class BlackrockDeviceAdminReceiver : DeviceAdminReceiver()

internal class VpnEnforcement(context: Context) {
    private val policy = checkNotNull(context.getSystemService(DevicePolicyManager::class.java))
    private val admin = ComponentName(context, BlackrockDeviceAdminReceiver::class.java)
    private val credentials = context.getSharedPreferences("blackrock_vpn_admin", Context.MODE_PRIVATE)

    val isAdminActive: Boolean
        get() = policy.isAdminActive(admin)

    val isDeviceOwner: Boolean
        get() = policy.isDeviceOwnerApp(admin.packageName) && isAdminActive

    val hasPassphrase: Boolean
        get() = credentials.contains(PASSPHRASE)

    val isEnforced: Boolean
        get() = isDeviceOwner && policy.getAlwaysOnVpnPackage(admin) == TAILSCALE

    fun adminActivationIntent(explanation: String): Intent =
        Intent(DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN)
            .putExtra(DevicePolicyManager.EXTRA_DEVICE_ADMIN, admin)
            .putExtra(DevicePolicyManager.EXTRA_ADD_EXPLANATION, explanation)

    fun setPassphrase(passphrase: CharArray) {
        val salt = ByteArray(16).also { SecureRandom().nextBytes(it) }
        val hash = derive(passphrase, salt)
        val encoded = Base64.encodeToString(salt + hash, Base64.NO_WRAP)
        check(credentials.edit().putString(PASSPHRASE, encoded).commit())
    }

    fun matchesPassphrase(passphrase: CharArray): Boolean {
        val encoded = credentials.getString(PASSPHRASE, null) ?: return false
        val record = Base64.decode(encoded, Base64.NO_WRAP)
        val salt = record.copyOfRange(0, 16)
        return MessageDigest.isEqual(record.copyOfRange(16, record.size), derive(passphrase, salt))
    }

    fun enable() {
        check(isDeviceOwner && hasPassphrase)
        val existingVpn = policy.getAlwaysOnVpnPackage(admin)
        check(existingVpn == null || existingVpn == TAILSCALE)
        val existingRestrictions = policy.getApplicationRestrictions(admin, TAILSCALE)
        val managedRestrictions = Bundle(existingRestrictions).apply { putBoolean(FORCE_ENABLED, true) }
        val hadVpnRestriction = policy.getUserRestrictions(admin).getBoolean(UserManager.DISALLOW_CONFIG_VPN)
        val wasUninstallBlocked = policy.isUninstallBlocked(admin, TAILSCALE)
        try {
            policy.setAlwaysOnVpnPackage(admin, TAILSCALE, true)
            policy.setApplicationRestrictions(admin, TAILSCALE, managedRestrictions)
            policy.addUserRestriction(admin, UserManager.DISALLOW_CONFIG_VPN)
            policy.setUninstallBlocked(admin, TAILSCALE, true)
        } catch (error: Exception) {
            if (!wasUninstallBlocked) {
                runCatching { policy.setUninstallBlocked(admin, TAILSCALE, false) }
                    .onFailure(error::addSuppressed)
            }
            if (!hadVpnRestriction) {
                runCatching { policy.clearUserRestriction(admin, UserManager.DISALLOW_CONFIG_VPN) }
                    .onFailure(error::addSuppressed)
            }
            runCatching { policy.setApplicationRestrictions(admin, TAILSCALE, existingRestrictions) }
                .onFailure(error::addSuppressed)
            if (existingVpn == null) {
                runCatching { policy.setAlwaysOnVpnPackage(admin, null, false) }
                    .onFailure(error::addSuppressed)
            }
            throw error
        }
    }

    fun disable() {
        check(isEnforced)
        val restrictions = policy.getApplicationRestrictions(admin, TAILSCALE)
        restrictions.remove(FORCE_ENABLED)
        policy.setApplicationRestrictions(admin, TAILSCALE, restrictions)
        policy.clearUserRestriction(admin, UserManager.DISALLOW_CONFIG_VPN)
        policy.setUninstallBlocked(admin, TAILSCALE, false)
        policy.setAlwaysOnVpnPackage(admin, null, false)
    }

    private fun derive(passphrase: CharArray, salt: ByteArray): ByteArray {
        val spec = PBEKeySpec(passphrase, salt, 600_000, 256)
        return try {
            SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).encoded
        } finally {
            spec.clearPassword()
        }
    }

    private companion object {
        const val TAILSCALE = "com.tailscale.ipn"
        const val FORCE_ENABLED = "ForceEnabled"
        const val PASSPHRASE = "passphrase_verifier"
    }
}
