package com.burpimpure.android

import android.app.Application
import com.burpimpure.android.ca.CaManager
import com.burpimpure.android.data.ConfigStore
import com.burpimpure.android.data.HistoryStore

class App : Application() {
    override fun onCreate() {
        super.onCreate()
        ConfigStore.init(this)
        HistoryStore.init(this)
        CaManager.init(this)
        Thread({
            try {
                CaManager.ensure()
            } catch (_: Exception) {
            }
        }, "bipx-ca-boot").start()
    }
}
