package com.sabbogota.idiger;

import android.content.Context;
import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

/**
 * Runs every ~15 minutes in the background, even when the app is closed: the safety net under RainAlarm's
 * 5-minute chain and WeatherService. Mends the chain if it broke, and refreshes if nothing else did.
 */
public class RainWorker extends Worker {
    public RainWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    @NonNull
    @Override
    public Result doWork() {
        Context ctx = getApplicationContext();
        try {
            RainAlarm.ensureScheduled(ctx);
            boolean wasRunning = WeatherService.isRunning();
            WeatherService.start(ctx, false); // may be refused from the background; the alarm restarts it
            if (!wasRunning) RainChecker.checkIfDue(ctx, WeatherService.DUE_MS);
        } catch (Exception ignored) {
        }
        return Result.success();
    }
}
