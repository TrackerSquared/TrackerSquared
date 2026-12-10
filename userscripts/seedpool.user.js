/// Version 4
const fetchProfileStats = async (profileUrl) => {
    const response = await fetch(profileUrl);
    if (!response.ok) {
        return {};
    }

    const html = await response.text();
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, "text/html");

    const tokens = Array.from(doc.querySelectorAll("dt")).find(el => el.textContent.includes("Tokens")).parentElement.parentElement.querySelector("dd").textContent
    const average_seedtime = doc.querySelector("abbr[title*='Average Seedtime']").parentElement.parentElement.querySelector("dd").textContent.trim()
    const join_date = new Date(doc.querySelector("time.profile__registration").getAttribute("datetime"))

    return {
        tokens: parseInt(tokens),
        average_seedtime,
        join_date,
    }
}

const scrape = async () => {
    const uploadBar = document.querySelector(".ratio-bar__uploaded")
    if (!uploadBar) {
        return null
    }
    const upload = uploadBar.querySelector("a[href*=uploads]").textContent.trim()
    const seeding = uploadBar.querySelector("a[href*=active]").textContent.replace(/[()]/g, '').trim()
    const download = document.querySelector(".ratio-bar__downloaded").querySelector("a[href*=downloaded]").textContent.trim()
    const seedsize = document.querySelector(".top-nav__left.large-size").querySelector("a[href*=seeding]").textContent


    const profileLink = document.querySelector(".top-nav__dropdown--nontouch").href
    const extraStats = await fetchProfileStats(profileLink)

    const payload = {
        upload: upload,
        download: download,
        seeding: parseInt(seeding),
        seedsize: seedsize,
        ...extraStats,
    }

    const eventAlert = document.querySelector("div.alert__content div")
    if (eventAlert) {
        const dateText = eventAlert.textContent.replace(/\s+/g, ' ').replace(' and ', ' ').trim()
        const date = countdownToEndAt(dateText)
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
