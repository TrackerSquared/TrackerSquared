/// Version 2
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

    return payload
}
