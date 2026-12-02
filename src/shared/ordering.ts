/**
 * Reorder a subset of a list in place: the items in `orderedSubset` keep the
 * slots they occupy in `all`, but are written into those slots in the new
 * order. Ids in `orderedSubset` that are not in `all` are ignored.
 *
 * Example: all = [a, x, b, y, c], orderedSubset = [c, b, a] -> [c, x, b, y, a]
 */
export function applySubsetOrder(all: readonly string[], orderedSubset: readonly string[]): string[] {
  const present = new Set(all)
  const moving = orderedSubset.filter((id) => present.has(id))
  const movingSet = new Set(moving)
  if (movingSet.size !== moving.length) throw new Error('Duplicate ids in reorder request')
  let next = 0
  return all.map((id) => (movingSet.has(id) ? moving[next++] : id))
}
