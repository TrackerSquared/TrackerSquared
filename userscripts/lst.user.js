/// Version 6
const fetchProfileStats = async (profileUrl) => {
    const response = await fetch(profileUrl);
    if (!response.ok) {
        return {};
    }

    const html = await response.text();
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, "text/html");

    const profileStatsGrid = doc.querySelector("div.profile-stats-grid")
    const upload = profileStatsGrid.querySelector("i.fa-arrow-up").parentElement.parentElement.querySelector("div.profile-stat-card__value").textContent
    const download = profileStatsGrid.querySelector("i.fa-arrow-down").parentElement.parentElement.querySelector("div.profile-stat-card__value").textContent
    const seeding = profileStatsGrid.querySelector("i.fa-seedling").parentElement.parentElement.querySelector("div.profile-stat-card__value").textContent
    const seedsize = profileStatsGrid.querySelector("i.fa-database").parentElement.parentElement.querySelector("div.profile-stat-card__value").textContent
    const bonusPoints = Array.from(doc.querySelectorAll("div.profile-mini-stat__label")).find(el => el.textContent == "BON").parentElement.querySelector("div.profile-mini-stat__value").textContent.replaceAll(" ", "") 
    const snatched = Array.from(doc.querySelectorAll("div.profile-mini-stat__label")).find(el => el.textContent == "Total downloads").parentElement.querySelector("div.profile-mini-stat__value").textContent.replaceAll(" ", "")
    const tokens = Array.from(doc.querySelectorAll("div.profile-mini-stat__label")).find(el => el.textContent == "FL tokens").parentElement.querySelector("div.profile-mini-stat__value").textContent.replaceAll(" ", "")
    const average_seedtime = doc.querySelector("abbr[title*='deleted']").parentElement.parentElement.querySelector("div.profile-mini-stat__value").textContent
    const join_date = new Date(doc.querySelector("span.profile-hero__meta-item time").getAttribute("datetime"))

    return {
        upload: upload,
        download: download,
        seeding: parseInt(seeding),
        seedsize: seedsize,
        bonus_points: parseInt(bonusPoints),
        snatched: parseInt(snatched),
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

    const profileLink = document.querySelector("a.top-nav__profile-trigger").href
    const extraStats = await fetchProfileStats(profileLink)

    const payload = {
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
