/// Version 16
// ==UserScript==
// @name         {{ .Name }} Tracker
// @namespace    {{ .BaseURL }}
// @version      {{ .Version }}
// @match        {{ .BaseURL }}/*
{{ range .Matches }}// @match        {{ . }}
{{ end }}// @run-at       document-end
// @downloadURL  {{ .BaseURL }}/userscripts/{{ .Slug }}.user.js{{ .Queries }}
// @updateURL    {{ .BaseURL }}/userscripts/{{ .Slug }}.user.js{{ .Queries }}
// @icon         {{ .BaseURL }}/apple-touch-icon.png
// @grant        GM_xmlhttpRequest
// @grant        GM.getValue
// @grant        GM.setValue
// ==/UserScript==

(function() {
    'use strict';

    var cooldown_minutes = Number("{{ .CooldownMinutes }}")
    var cooldown_notif = Number("{{ .CooldownNotifs }}")
    var retry_count = Number("{{ .RetryCount }}")
    var backoff_minutes = Number("{{ .BackoffMinutes }}")

    function countdownToEndAt(text, from = new Date()) {
        const unitSeconds = { day: 86400, hour: 3600, minute: 60, second: 1 }
        const pattern = /(\d+)\s*(day|hour|minute|second)s?\b/gi
        let seconds = 0
        let matched = 0
        for (const [, value, unit] of text.matchAll(pattern)) {
            seconds += Number(value) * unitSeconds[unit.toLowerCase()]
            matched++
        }
        const leftover = text.replace(pattern, "").replace(/\band\b|,/gi, "").trim()
        if (matched === 0 || leftover !== "") {
            throw new Error(`can't read countdown "${text}"`)
        }
        if (seconds === 0) {
            return null
        }
        const minute = 60 * 1000
        const end = Math.round((from.getTime() + seconds * 1000) / minute) * minute
        return new Date(end).toISOString()
    }

    function dateToEndsAt(text) {
        const match = text.trim().match(/^(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]+)\s+(\d{4}),?\s+(\d{1,2}):(\d{2})\s+UTC$/i)
        if (!match) {
            throw new Error(`can't read date "${text}"`)
        }
        const [, day, monthName, year, hour, minute] = match
        const months = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"]
        const name = monthName.toLowerCase()
        const month = months.findIndex((m) => name.length >= 3 && m.startsWith(name))
        const date = new Date(Date.UTC(Number(year), month, Number(day), Number(hour), Number(minute)))
        if (month === -1 || date.getUTCDate() !== Number(day) || date.getUTCHours() !== Number(hour) || date.getUTCMinutes() !== Number(minute)) {
            throw new Error(`can't read date "${text}"`)
        }
        return date.toISOString()
    }

    // Tracker Script{{ .TrackerScript }}
    // End of Tracker Script

    async function main() {
        const backoff_end = await GM.getValue("{{ .Slug }}_backoff_end", 0);
        if (Date.now() < backoff_end) {
            showNotification("backed off", "#6c757d", true)
            return;
        }
        const lastRun = await GM.getValue("{{ .Slug }}_last_run", 0);
        if (Date.now() < lastRun + (cooldown_minutes * 60 * 1000)) {
            showNotification("skipped", "#6c757d", true)
            return;
        }

        await new Promise(r => setTimeout(r, 1000))

        let payload = {
            source: "userscript",
        }

        const cachedData = await GM.getValue("{{ .Slug }}_cached_data", null)
        let shouldScrape = true
        if (cachedData != null) {
            if (Date.now() -  new Date(cachedData.cachedTime) < cooldown_minutes * 60 * 1000) {
                shouldScrape = false
                payload = cachedData.data
            }
        }

        if (shouldScrape) {
            try {
                const data = await scrape();
                if (data == null) {
                    return
                }
                data.source = "userscript"
                data.polled_at = new Date()
                payload.data = data
                payload.status = "success"
            } catch(error) {
                const failureID = await GM.getValue("{{ .Slug }}_failure_id", crypto.randomUUID());
                GM.setValue("{{ .Slug }}_failure_id", failureID)
                const failure = {
                    failure_stage: "scrape",
                    failure_message: `failed to scrape data, error: ${error}`,
                    failure_session_id: failureID,
                }
                payload.status = "error"
                payload.failure = failure
            }
        }

        const response = await sendData(payload)


        if (response == "server connection error") {
            GM.setValue("{{ .Slug }}_cached_data", {
                data: payload,
                cachedTime: Date.now(),
            })
            showNotification("Server connection error", "#dc3545")
        } else if (payload.status == "success") {
            resetValues()
            GM.setValue("{{ .Slug }}_last_run", Date.now())
            if (response == "success") {
                showNotification("Success!", "#28a745")
            } else {
                showNotification("Ingestion error", "#dc3545")
            }
        } else if (payload.status == "error") {
            const failureCount = await GM.getValue("{{ .Slug }}_failure_count", 0);
            const newFailureCount = failureCount + 1
            GM.setValue("{{ .Slug }}_failure_count", newFailureCount)
            if (newFailureCount > retry_count) {
                resetValues()
                GM.setValue("{{ .Slug }}_backoff_end", Date.now() + backoff_minutes * 60 * 1000)
            }
        }
    }

    function resetValues() {
        GM.setValue("{{ .Slug }}_failure_count", 0)
        GM.setValue("{{ .Slug }}_cached_data", null)
        GM.setValue("{{ .Slug }}_failure_id")
    }

    function sendData(payload) {
        return new Promise((resolve) => GM_xmlhttpRequest({
            method: "POST",
            url: "{{ .BaseURL }}/api/trackers/{{ .Slug }}/ingest",
            headers: {
                "Content-Type": "application/json",
                "Authorization": "Bearer {{ .APIKey }}"
            },
            data: JSON.stringify(payload),
            onload: (response) => {
                if (response.status >= 200 && response.status < 300) {
                    resolve("success")
                } else {
                    resolve("server error")
                }
            },
            onerror: () => {
                resolve("server connection error")
            },
            ontimeout: () => {
                resolve("server connection error")
            },
            timeout: 10000
        }))
    }

    async function showNotification(text, color = "#28a745", useCooldown = false) {
        if (useCooldown) {
            const lastNotif = await GM.getValue("{{ .Slug }}_last_notif", 0);
            if (Date.now() - lastNotif < cooldown_notif * 60 * 1000) {
                return;
            }
        }
        showStatusBadge(text, color)
        GM.setValue("{{ .Slug }}_last_notif", Date.now())
    }

    async function showStatusBadge(text, color = "#28a745") {
        const host = document.createElement("div");
        host.style.cssText = `
        position: fixed;
        bottom: 24px;
        left: 24px;
        z-index: 2147483647;
        pointer-events: none;
    `;

        // Closed shadow DOM keeps internal nodes hidden from page scripts
        const shadow = host.attachShadow({ mode: "closed" });

        const badge = document.createElement("div");
        badge.textContent = text;
        badge.style.cssText = `
        background-color: ${color};
        color: #ffffff;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        font-size: 16px;
        font-weight: 700;
        letter-spacing: 0.3px;
        padding: 12px 22px;
        border-radius: 10px;
        box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35);
        opacity: 0.95;
        transition: opacity 0.5s ease;
    `;

        shadow.appendChild(badge);
        document.documentElement.appendChild(host);

        // Visible for 5 seconds, then fades out and cleans up
        setTimeout(() => {
            badge.style.opacity = "0";
            setTimeout(() => host.remove(), 500);
        }, 2500);
    }

    if (window.location.href.startsWith("{{ .BaseURL }}")) {
        const respond = () => {
            window.dispatchEvent(new CustomEvent("ts:userscript-pong", {
                detail: {
                    slug: "{{ .Slug }}",
                    version: "{{ .Version }}",
                    name: "{{ .Name }}",
                    cooldown_minutes: cooldown_minutes,
                    cooldown_notif: cooldown_notif,
                    backoff_minutes: backoff_minutes,
                    retry_count: retry_count,
                    key_prefix: "{{ .APIKey }}".slice(0, 10),
                }
            }));
        };
        window.addEventListener("ts:userscript-ping", respond);
        respond();
        return;
    }

    if (document.readyState == "loading") {
        document.addEventListener("DOMContentLoaded", main);
    } else {
        main();
    }
})();
