/// Version 3
const fetchProfileStats = async (profileUrl) => {
    const response = await fetch(profileUrl);
    if (!response.ok) {
        return {};
    }

    const html = await response.text();
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, "text/html");

    const seedsize = Array.from(doc.querySelectorAll("div.box_userinfo_stats ul li.tooltip"))
        .find(el => el.textContent.includes("Seeding Size"))
        .getAttribute("title")
        .replaceAll(",", "")

    const tokens = doc.querySelector("div.box_userinfo_stats a[href*='token']").parentElement.textContent.slice(8)
    const required_ratio = Array.from(doc.querySelectorAll("div.box_userinfo_stats li"))
        .find(el => el.textContent.includes("Required Ratio"))
        .textContent
        .slice(16)
    const average_seedtime = doc.querySelector("li#comm_seed_time span").textContent.replaceAll(",", "").trim()
    return {
        seedsize: parseInt(seedsize),
        tokens: parseInt(tokens),
        required_ratio: parseFloat(required_ratio),
        average_seedtime
    }
}

const scrape = async () => {
    const userInfoBar = document.querySelector("ul#userinfo_major")
    if (!userInfoBar) {
        return null
    }

    const bonus_points = document.querySelector("a.tooltip[href='bonus.php']").textContent.slice(7, -1).replaceAll(",", "")
    const profileLink = document.querySelector("a.username").href
    const extraStats = await fetchProfileStats(profileLink)

    const payload = {
        ...extraStats,
        bonus_points: parseInt(bonus_points),
    }

    return payload
}
