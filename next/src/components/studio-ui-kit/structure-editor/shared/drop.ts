import type { StructureRejectReason } from "./types";

/**
 * 페이지를 `document` 에 놓을 때 문구로 알리는 거부 사유. 문서가 없거나 잠겼으면 `locked`, 끄는 페이지의
 * 그룹(`groupIds`) 중 하나라도 문서와 다르면 `group`, 다른 곳에서 들여오는 페이지(`incomingKeys`) 중
 * 하나라도 문서가 이미 가졌으면 `duplicate`, 셋 다 아니면 `null`(받을 수 있음 — 제자리 여부는 따로 본다).
 * 같은 문서 안에서 옮기는 페이지는 `incomingKeys` 에 넣지 않는다.
 */
export function pageDropRejectReason(
  document:
    | {
        groupId: string;
        locked?: boolean;
        pages?: readonly { key: string }[];
      }
    | undefined,
  groupIds: readonly string[],
  incomingKeys: readonly string[] = [],
): StructureRejectReason | null {
  if (!document || document.locked) return "locked";
  if (groupIds.some(groupId => groupId !== document.groupId)) return "group";
  if (hasAnyPage(document.pages, incomingKeys)) return "duplicate";
  return null;
}

/** `pages` 가 `keys` 중 하나라도 가졌는가. */
export function hasAnyPage(
  pages: readonly { key: string }[] | undefined,
  keys: readonly string[],
): boolean {
  if (!pages || keys.length === 0) return false;
  return pages.some(page => keys.includes(page.key));
}
