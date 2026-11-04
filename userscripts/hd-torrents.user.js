/// Version 4
const fetchProfileStats = async (profileUrl) => {
    const response = await fetch(profileUrl);
    if (!response.ok) {
        return {};
    }

    const html = await response.text();
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, "text/html");

    const seedsize = Array.from(doc.querySelectorAll("td.header")).find(el => el.textContent.includes("Total Size of torrents")).parentElement.querySelectorAll("td.lista")[0].textContent
    const dateStr = Array.from(doc.querySelectorAll("table.lista tr td.header")).find(el => el.textContent.includes("Joined on")).parentElement.querySelector("td.lista").textContent
    const [datePart, timePart] = dateStr.split(" ");
    const [day, month, year] = datePart.split("/");

    const join_date = new Date(`${year}-${month}-${day}T${timePart}`);

    return {
        seedsize: seedsize,
        join_date,
    }
}

async function scrape() {
    const uploadElement = document.querySelector(".hdgreen")
    if (!uploadElement) {
        return null
    }

    const upload = uploadElement.textContent.substring(1).trim()
    const download = document.querySelector(".hdred").textContent.substring(1).trim()
    const seeding = document.querySelector("span[title=Seed]").textContent.trim()
    const bonusPoints = document.querySelector("a.nav[href='seedbonus.php']").textContent.trim()
    const user_group = Array.from(document.querySelectorAll("table.navus td.nav")).find(el => el.textContent.includes("Rank:")).textContent.substring(6).trim()

    const profileLink = document.querySelector("a.nav[href*='usercp.php?uid']:not([href*='do=pm'])").href
    const extraStats = await fetchProfileStats(profileLink)

    const payload = {
        upload: upload,
        download: download,
        seeding: parseInt(seeding),
        bonus_points: parseInt(bonusPoints),
        user_group,
        ...extraStats,
    }

    return payload
}
