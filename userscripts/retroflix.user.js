/// Version 5
const fetchSeedsize = async (url) => {
    const response = await fetch(url);
    if (!response.ok) {
        return {};
    }

    const html = await response.text();
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, "text/html");

    const rows = doc.querySelectorAll("table tr:not(:first-child)")
    const sizes = []
    rows.forEach(row => {
        const cells = row.querySelectorAll("td")
        const size = cells[2].textContent
        const byteIndex = size.indexOf("B")
        const sizeIbi = size.slice(0, byteIndex) + "i" + size.slice(byteIndex)
        sizes.push(sizeIbi)
    })
    if (sizes.length === 0) {
        return {}
    }
    return {
        seedsize: sizes
    }
}

const scrape = async () => {
    const infoBlock = document.querySelector("#info_block")
    if (!infoBlock) {
        return null
    }

    const seeding = document.querySelector("div#info_block img.arrowup").nextSibling.textContent
        .trim()
    const bonus_points = document.querySelectorAll("div#info_block font.color_invite")[0].previousSibling.textContent
        .slice(2)
        .trim()
        .replaceAll(",", "")


    const profileLink = document.querySelector("div#info_block a[href*='/userdetails']").href
    const userID = profileLink.slice(profileLink.indexOf("id=") + 3)
    const seedingListLink = `/getusertorrentlistajax.php?userid=${userID}&type=seeding`
    const extraStats = await fetchSeedsize(seedingListLink)

    const payload = {
        ...extraStats,
        seeding: parseInt(seeding),
        bonus_points: parseFloat(bonus_points)
    }

    return payload
}
