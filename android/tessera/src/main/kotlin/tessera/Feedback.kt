package tessera

import android.os.Build
import android.view.HapticFeedbackConstants
import android.view.View

/** What someone feels in the phone when they do something. Someone who turned the system's haptics off feels none. */
enum class TesseraFeedback {
    /** Another one of some choices. */
    Selection,

    /** Something was pressed or put down, from a small thing to a large one. */
    Light, Medium, Heavy,

    /** The same, of something that gives, and of something that does not. */
    Soft, Rigid,

    /** How something ended. */
    Success, Warning, Error;

    fun play(view: View) {
        view.performHapticFeedback(
            when (this) {
                Selection -> HapticFeedbackConstants.CLOCK_TICK
                Light, Soft -> HapticFeedbackConstants.KEYBOARD_TAP
                Medium, Rigid -> HapticFeedbackConstants.VIRTUAL_KEY
                Heavy -> HapticFeedbackConstants.LONG_PRESS
                Success -> if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.VIRTUAL_KEY
                Warning, Error -> if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.REJECT else HapticFeedbackConstants.LONG_PRESS
            },
        )
    }

    internal companion object {
        /** `none` is none of them. */
        fun of(name: String) = entries.firstOrNull { it.name.equals(name, ignoreCase = true) }
    }
}
