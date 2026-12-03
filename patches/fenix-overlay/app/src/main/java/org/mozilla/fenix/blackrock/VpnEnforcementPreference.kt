package org.mozilla.fenix.blackrock

import android.content.ActivityNotFoundException
import android.content.pm.PackageManager
import android.text.InputType
import android.widget.EditText
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.lifecycle.LifecycleCoroutineScope
import androidx.preference.Preference
import androidx.preference.SwitchPreference
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.mozilla.fenix.R

internal fun bindDeviceAdmin(preference: Preference) {
    val context = preference.context
    val enforcement = VpnEnforcement(context)
    preference.isEnabled = !enforcement.isAdminActive
    preference.setSummary(
        if (enforcement.isAdminActive) R.string.blackrock_device_admin_active
        else R.string.blackrock_device_admin_summary,
    )
    preference.setOnPreferenceClickListener {
        try {
            context.startActivity(
                enforcement.adminActivationIntent(context.getString(R.string.blackrock_device_admin_summary)),
            )
        } catch (error: ActivityNotFoundException) {
            Toast.makeText(context, R.string.blackrock_device_admin_unavailable, Toast.LENGTH_LONG).show()
        }
        true
    }
}

internal fun bindVpnEnforcement(preference: SwitchPreference, scope: LifecycleCoroutineScope) {
    val context = preference.context
    val enforcement = VpnEnforcement(context)
    fun refresh() {
        preference.isChecked = enforcement.isEnforced
        preference.setSummary(
            if (enforcement.isDeviceOwner) R.string.blackrock_vpn_enforcement_summary
            else R.string.blackrock_vpn_enrollment_required,
        )
    }

    refresh()
    preference.setOnPreferenceChangeListener { _, value ->
        val enabling = value == true
        if (!enforcement.isDeviceOwner) {
            AlertDialog.Builder(context)
                .setTitle(R.string.blackrock_vpn_enforcement)
                .setMessage(R.string.blackrock_vpn_enrollment_required)
                .setPositiveButton(android.R.string.ok, null)
                .show()
            return@setOnPreferenceChangeListener false
        }

        val creatingPassphrase = !enforcement.hasPassphrase && enabling
        val input = EditText(context).apply {
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            setHint(R.string.blackrock_vpn_passphrase)
            isSaveEnabled = false
        }
        val dialog = AlertDialog.Builder(context)
            .setTitle(
                if (enabling) R.string.blackrock_vpn_enable_title else R.string.blackrock_vpn_disable_title,
            )
            .setMessage(
                if (creatingPassphrase) R.string.blackrock_vpn_create_passphrase
                else R.string.blackrock_vpn_enter_passphrase,
            )
            .setView(input)
            .setPositiveButton(android.R.string.ok, null)
            .setNegativeButton(android.R.string.cancel, null)
            .create()

        dialog.show()
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
            if (creatingPassphrase && input.length() < 12) {
                input.setError(context.getString(R.string.blackrock_vpn_create_passphrase))
                return@setOnClickListener
            }
            val passphrase = CharArray(input.length()) { input.text[it] }
            input.text.clear()
            val button = dialog.getButton(AlertDialog.BUTTON_POSITIVE)
            button.isEnabled = false
            scope.launch {
                try {
                    val accepted = withContext(Dispatchers.IO) {
                        if (creatingPassphrase) {
                            enforcement.setPassphrase(passphrase)
                        } else if (!enforcement.matchesPassphrase(passphrase)) {
                            return@withContext false
                        }

                        if (enabling) enforcement.enable() else enforcement.disable()
                        true
                    }
                    if (accepted) {
                        dialog.dismiss()
                    } else {
                        input.setError(context.getString(R.string.blackrock_vpn_wrong_passphrase))
                    }
                } catch (error: IllegalArgumentException) {
                    input.setError(context.getString(R.string.blackrock_vpn_policy_error))
                } catch (error: IllegalStateException) {
                    input.setError(context.getString(R.string.blackrock_vpn_policy_error))
                } catch (error: SecurityException) {
                    input.setError(context.getString(R.string.blackrock_vpn_policy_error))
                } catch (error: PackageManager.NameNotFoundException) {
                    input.setError(context.getString(R.string.blackrock_vpn_policy_error))
                } finally {
                    passphrase.fill('\u0000')
                    button.isEnabled = true
                    refresh()
                }
            }
        }
        false
    }
}
