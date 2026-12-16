/// Version 3
const scrape = async () => {
    const statsBar = document.querySelector("ul#userinfo_stats")
    if (!statsBar) {
        return null
    }
    const bonus_points = parseInt(document.querySelector("#bonus_points span a").textContent.replaceAll(",", ""))
    const tokens = parseInt(document.querySelector("#fl_tokens span a").textContent.replaceAll(",", ""))

    const payload = {
        bonus_points,
        tokens,
    }

    const eventAlert = Array.from(document.querySelectorAll("div.alertbar")).find(el => el.textContent.includes("Freeleech Activated until"))
    if (eventAlert) {
        const dateText = eventAlert.textContent.split("Global Freeleech Activated until ")[1].trim()
        if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(dateText)) {
            throw new Error(`can't read date "${dateText}"`)
        }
        payload.tracker_events = {"freeleech": {
            state: "active",
            ends_at: new Date(dateText.replace(" ", "T") + "Z").toISOString(),
        }}
    } else {
        payload.tracker_events = {"freeleech": {
            state: "none",
        }}
    }


    return payload
}
