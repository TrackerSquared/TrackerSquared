import type { Definition } from "../types/tracker";

// Buffer is how much more can be downloaded before the ratio falls to the
// site's buffer ratio: upload / ratio - download. Each site sets its own
// (LST 0.4, RED 0.65). It's a different thing from the required ratio,
// which decides ratio watch.

// The definition's buffer ratio, or 1.0 when it isn't set. A ratio of 0 or
// below can't be worked out against, so it counts as not set too.
export function bufferRatioOf(definition?: Pick<Definition, "buffer_ratio"> | null): number {
    const ratio = definition?.buffer_ratio;
    return ratio != null && ratio > 0 ? ratio : 1;
}

// Buffer in bytes, or null when upload or download is unknown. It's linear,
// so it gives the change in buffer when passed changes in upload and download.
export function bufferOf(
    upload: number | null | undefined,
    download: number | null | undefined,
    ratio: number
): number | null {
    if (upload == null || download == null) return null;
    return Math.round(upload / ratio) - download;
}

// How much buffer an amount of upload is worth, e.g. upload bought with
// bonus points.
export function uploadAsBuffer(bytes: number, ratio: number): number {
    return Math.round(bytes / ratio);
}
