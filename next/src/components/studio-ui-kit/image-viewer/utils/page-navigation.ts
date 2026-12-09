export function normalizeNavigablePages(
  indexes: readonly number[] | null | undefined,
  pageCount: number,
): number[] | null {
  if (!indexes) return null;
  const unique = new Set<number>();
  for (const index of indexes) {
    if (Number.isInteger(index) && index >= 0 && index < pageCount) {
      unique.add(index);
    }
  }
  if (unique.size === 0) return null;
  return [...unique].sort((a, b) => a - b);
}

/**
 * `current` 에서 `direction` 쪽으로 가장 가까운 허용 쪽. 이전은 `current` 보다 작은
 * 값 중 가장 큰 쪽, 다음은 큰 값 중 가장 작은 쪽이다. `current` 가 목록 밖이어도
 * 같은 규칙을 쓴다. 갈 쪽이 없으면 `null`.
 *
 * @param navigable 정규화된(오름차순·중복 없음) 목록
 */
export function adjacentPageIndex(
  current: number,
  navigable: readonly number[],
  direction: 1 | -1,
): number | null {
  if (direction > 0) {
    for (const index of navigable) {
      if (index > current) return index;
    }
    return null;
  }
  for (let i = navigable.length - 1; i >= 0; i -= 1) {
    if (navigable[i] < current) return navigable[i];
  }
  return null;
}

export function isNavigablePage(
  index: number,
  navigable: readonly number[],
): boolean {
  return navigable.includes(index);
}
