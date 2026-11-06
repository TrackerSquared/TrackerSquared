export type SortDirection = "asc" | "desc";

// The sort after clicking a column: the sorted column flips, another column
// starts high to low, or A to Z for text columns.
export function nextSort<F extends string>(
    current: { field: F; direction: SortDirection },
    clicked: F,
    textFields: readonly F[] = []
): { field: F; direction: SortDirection } {
    if (current.field === clicked) {
        return { field: clicked, direction: current.direction === "asc" ? "desc" : "asc" };
    }
    return { field: clicked, direction: textFields.includes(clicked) ? "asc" : "desc" };
}
