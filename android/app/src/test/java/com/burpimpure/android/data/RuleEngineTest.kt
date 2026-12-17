package com.burpimpure.android.data

import com.burpimpure.android.util.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class RuleEngineTest {

    private fun apply(
        body: String?,
        rules: List<Rule>,
        url: String = "https://api.example.com/v1",
        method: String = "GET",
        phase: String = "response",
        status: Int? = 200,
    ): RuleResult = RuleEngine.apply(body, url, method, phase, status, rules)

    @Test
    fun textReplacesEveryOccurrence() {
        val result = apply("foo foo", listOf(Rule(mode = "text", find = "foo", replace = "bar")))
        assertEquals("bar bar", result.body)
        assertTrue(result.patched)
    }

    @Test
    fun textRespectsPhase() {
        val rule = Rule(mode = "text", find = "foo", replace = "bar", phase = "request")
        val result = apply("foo", listOf(rule), phase = "response")
        assertEquals("foo", result.body)
        assertFalse(result.patched)
    }

    @Test
    fun textRespectsGetAndPostFlags() {
        val getOnlyOff = Rule(mode = "text", find = "foo", replace = "bar", applyGet = false)
        assertEquals("foo", apply("foo", listOf(getOnlyOff), method = "GET").body)
        assertEquals("bar", apply("foo", listOf(getOnlyOff), method = "POST").body)

        val postOnlyOff = Rule(mode = "text", find = "foo", replace = "bar", applyPost = false)
        assertEquals("bar", apply("foo", listOf(postOnlyOff), method = "GET").body)
        assertEquals("foo", apply("foo", listOf(postOnlyOff), method = "POST").body)
    }

    @Test
    fun regexReplacesWithGroups() {
        val rule = Rule(mode = "regex", find = "\"id\":(\\d+)", replace = "\"id\":$1$1")
        val result = apply("{\"id\":12}", listOf(rule))
        assertEquals("{\"id\":1212}", result.body)
        assertTrue(result.patched)
    }

    @Test
    fun invalidRegexLeavesBodyUntouched() {
        val rule = Rule(mode = "regex", find = "(", replace = "x")
        val result = apply("unchanged", listOf(rule))
        assertEquals("unchanged", result.body)
        assertFalse(result.patched)
    }

    @Test
    fun varReplacesTopLevelKeyOnlyByDefault() {
        val rule = Rule(mode = "var", find = "success", replace = "true")
        val result = apply("{\"success\":false,\"data\":{\"success\":false}}", listOf(rule))
        val root = Json.parse(result.body!!)!!.asJsonObject
        assertTrue(root.get("success").asBoolean)
        assertFalse(root.getAsJsonObject("data").get("success").asBoolean)
        assertTrue(result.patched)
    }

    @Test
    fun varDeepSearchReplacesNestedKeys() {
        val rule = Rule(mode = "var", find = "success", replace = "true", deepSearch = true)
        val result = apply("{\"success\":false,\"data\":{\"success\":false}}", listOf(rule))
        val root = Json.parse(result.body!!)!!.asJsonObject
        assertTrue(root.get("success").asBoolean)
        assertTrue(root.getAsJsonObject("data").get("success").asBoolean)
    }

    @Test
    fun varNormalizesPastedKeyAndValue() {
        assertEquals("success", RuleEngine.normalizeVarKey("\"success\": false"))
        assertEquals("success", RuleEngine.normalizeVarKey(" success "))
    }

    @Test
    fun varFallsBackToRegexForMalformedJson() {
        val rule = Rule(mode = "var", find = "success", replace = "true")
        val result = apply("{\"success\": false", listOf(rule))
        assertTrue(result.body!!.contains("\"success\": true"))
        assertTrue(result.patched)
    }

    @Test
    fun codeOverrideChangesStatus() {
        val rule = Rule(mode = "code", url = "api", replace = "418")
        val result = apply("body", listOf(rule), status = 200)
        assertEquals(418, result.status)
        assertTrue(result.patched)
    }

    @Test
    fun codeOverrideOnlyRunsForResponses() {
        val rule = Rule(mode = "code", url = "api", replace = "418")
        val result = apply("body", listOf(rule), phase = "request", status = 200)
        assertEquals(200, result.status)
        assertFalse(result.patched)
    }

    @Test
    fun urlFilterLimitsRules() {
        val rule = Rule(mode = "text", find = "foo", replace = "bar", url = "api")
        assertEquals("foo", apply("foo", listOf(rule), url = "https://other.example/x").body)
        assertEquals("bar", apply("foo", listOf(rule), url = "https://api.example/x").body)
    }

    @Test
    fun blockRuleMatchesMethodPhaseAndUrl() {
        val rule = BlockRule(url = "ads", method = "GET", phase = "request")
        assertNotNull(RuleEngine.matchBlock("https://ads.example/x", "GET", "request", listOf(rule)))
        assertNull(RuleEngine.matchBlock("https://ads.example/x", "POST", "request", listOf(rule)))
        assertNull(RuleEngine.matchBlock("https://ads.example/x", "GET", "response", listOf(rule)))
        assertNull(RuleEngine.matchBlock("https://other.example/x", "GET", "request", listOf(rule)))
        assertNull(RuleEngine.matchBlock("https://ads.example/x", "GET", "request", listOf(rule.copy(enabled = false))))
    }

    @Test
    fun ignoredPatternsMatchSubstrings() {
        assertTrue(RuleEngine.isIgnored("https://ads.example/x", listOf("ads")))
        assertFalse(RuleEngine.isIgnored("https://ads.example/x", listOf("nope")))
        assertFalse(RuleEngine.isIgnored("https://ads.example/x", listOf(" ")))
    }
}
