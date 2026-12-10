/// Version 5
const fetchProfileStats = async (profileUrl) => {
    const response = await fetch(profileUrl);
    if (!response.ok) {
        return {};
    }

    const html = await response.text();
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, "text/html");

    const seedsize = doc.querySelector("abbr[title*='Seeding size']").parentElement.parentElement.querySelector("dd").textContent.trim()
    const snatched = parseInt(doc.querySelector("div.key-value__group dt a[href*='downloaded=include']").parentElement.parentElement.querySelector("dd").textContent.trim())
    const average_seedtime = doc.querySelector("abbr[title*='Average seedtime']").parentElement.parentElement.querySelector("dd").textContent.trim()
    const join_date = new Date(doc.querySelector("time.profile__registration").getAttribute("datetime"))

    return {
        seedsize,
        snatched,
        average_seedtime,
        join_date,
    }
}

const scrape = async () => {
    const topBar = document.querySelector("ul.top-nav__ratio-bar")
    if (!topBar) {
        return null
    }
    const bonus_points = parseInt(document.querySelector("li.ratio-bar__points a").textContent.trim().replaceAll(/\s+/g, ''))
    const seeding = parseInt(document.querySelector("li.ratio-bar__seeding a").textContent.trim().replaceAll(/\s+/g, ''))
    const tokens = parseInt(document.querySelector("li.ratio-bar__tokens").textContent.trim().replaceAll(/\s+/g, ''))


    const profileLink = document.querySelector("li.ratio-bar__tokens a").href
    const extraStats = await fetchProfileStats(profileLink)

    const payload = {
        bonus_points,
        seeding,
        tokens,
        ...extraStats,
    }

    const eventAlert = document.querySelector("div.special-event-alert__date")
    if (eventAlert) {
        const dateText = eventAlert.textContent.split("Active until")[1].trim()
        const date = dateToEndsAt(dateText)
        payload.tracker_events = {"freeleech": {
            state: "active",
            ends_at: date,
        }}
    } else {
        payload.tracker_events = {"freeleech": {
            state: "none",
        }}
    }

    return payload
}
