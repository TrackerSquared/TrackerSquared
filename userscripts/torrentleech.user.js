/// Version 4
const toBinaryUnit = (str) => str?.replace(/([KMGTPE])B\b/i, "$1iB").trim();
const userClassMap = new Map([
    ["profile-username", "Registered"],
    ["user_poweruser", "Power User"],
    ["user_superuser", "Super User"],
    ["user_extremeuser", "Extreme User"],
    ["user_tlgoduser", "TL GOD"],
])

const scrape = async () => {
    const elemBonusPoints = document.querySelector(".total-TL-points")
    if (!elemBonusPoints) {
        return null
    }

    const rawBonusPoints = elemBonusPoints.textContent
    const bonusPoints = rawBonusPoints.replaceAll(',', '')
    const upload = document.querySelectorAll("span.link[onclick*=seeding]")[0].textContent
    const download = document.querySelectorAll("span.link[onclick*=leeching]")[0].textContent
    const seedingElement = document.querySelectorAll(".div-menu-item[title*=Seeding]")[0].textContent
    const seeding = seedingElement.match(/\((\d+)\)/)?.[1]
    const userClassClass = document.querySelector("div.centerTopBar span.centerTopBar span.link[onclick*='/view'] span").classList[0]
    const user_group = userClassMap.get(userClassClass)

    const payload = {
        bonus_points: parseFloat(bonusPoints),
        upload: toBinaryUnit(upload),
        download: toBinaryUnit(download),
        seeding: parseInt(seeding),
        user_group,
    }
    return payload
}

