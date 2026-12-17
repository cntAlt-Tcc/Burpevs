package com.burpimpure.android.data

data class Capture(
    val id: String = "",
    val kind: String = "xhr",
    val phase: String? = null,
    val method: String = "GET",
    val url: String = "",
    val reqH: Map<String, String> = emptyMap(),
    val reqB: String? = null,
    val resH: Map<String, String> = emptyMap(),
    val resB: String? = null,
    val status: Int? = null,
    val stxt: String? = null,
    val ts: String = "",
    val dur: Long? = null,
    val patched: Boolean = false,
    val blocked: Boolean = false,
    val overrideStatus: Int? = null,
    val pageUrl: String? = null,
    val size: Long? = null,
    val hasBody: Boolean = false,
    val hasResBody: Boolean = false,
) {
    fun meta(): Capture {
        val reqLen = reqB?.length ?: 0
        val resLen = resB?.length ?: 0
        return copy(
            reqB = null,
            resB = null,
            hasBody = reqB != null,
            hasResBody = resB != null,
            size = (reqLen + resLen).toLong(),
        )
    }
}

data class Rule(
    val id: String = "",
    val enabled: Boolean = true,
    val mode: String = "text",
    val url: String = "",
    val find: String = "",
    val replace: String = "",
    val phase: String = "response",
    val applyGet: Boolean = true,
    val applyPost: Boolean = true,
    val deepSearch: Boolean = false,
)

data class BlockRule(
    val id: String = "",
    val enabled: Boolean = true,
    val url: String = "",
    val method: String = "ANY",
    val phase: String = "request",
)

data class ReqEdit(
    val method: String? = null,
    val url: String? = null,
    val headers: Map<String, String>? = null,
    val body: String? = null,
)

data class Decision(
    val drop: Boolean = false,
    val req: ReqEdit? = null,
    val resBody: String? = null,
    val resStatus: Int? = null,
)

data class RepeaterResult(
    val id: String = "",
    val ok: Boolean = false,
    val status: Int? = null,
    val statusText: String? = null,
    val headers: Map<String, String> = emptyMap(),
    val body: String = "",
    val dur: Long? = null,
    val error: String? = null,
)

data class RuleResult(
    val body: String?,
    val patched: Boolean,
    val status: Int?,
)
