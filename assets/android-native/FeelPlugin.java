package com.sabbogota.idiger;

import android.os.Build;
import android.view.HapticFeedbackConstants;
import android.view.View;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Nova's tick under the finger: the phone's own touch feedback (so it follows the phone's setting), light and short.
 * "tap" for a button or a tab, "switch" for a switch's choice moving, "step" for each repeat of a held stepper.
 */
@CapacitorPlugin(name = "Feel")
public class FeelPlugin extends Plugin {
    @PluginMethod
    public void feel(PluginCall call) {
        final String kind = call.getString("kind", "tap");
        getActivity().runOnUiThread(() -> {
            View v = getBridge().getWebView();
            if (v != null) v.performHapticFeedback(constant(kind));
        });
        call.resolve();
    }

    private static int constant(String kind) {
        boolean u = Build.VERSION.SDK_INT >= 34;
        switch (kind) {
            case "switch":
                return u ? HapticFeedbackConstants.SEGMENT_TICK : HapticFeedbackConstants.CONTEXT_CLICK;
            case "step":
                return u ? HapticFeedbackConstants.SEGMENT_FREQUENT_TICK : HapticFeedbackConstants.CLOCK_TICK;
            default:
                return HapticFeedbackConstants.CONTEXT_CLICK;
        }
    }
}
