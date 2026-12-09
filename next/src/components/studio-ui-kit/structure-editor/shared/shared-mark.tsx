import { cn } from "@/lib/utils";

/**
 * 공유 페이지(`StructurePage.shared`) 표식: 썸네일 왼쪽 위의 겹친 종이 모양 작은 배지. 오류 색이 아닌
 * 중립 토큰으로 그리고, 이름은 썸네일 버튼(또는 `role="img"`)의 접근성 이름이 맡는다(`aria-hidden`).
 * 썸네일 칸이 `relative` 여야 한다.
 */
export function SharedMark({
  testId,
  className,
}: {
  testId?: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      data-testid={testId}
      className={cn(
        "pointer-events-none absolute top-1 left-1 flex size-4 items-center justify-center rounded-full border border-border bg-muted text-muted-foreground shadow-xs",
        className,
      )}
    >
      <span className="relative block size-2.5">
        <span className="absolute top-0 left-0 block size-[7px] rounded-[2px] border border-current" />
        <span className="absolute right-0 bottom-0 block size-[7px] rounded-[2px] border border-current bg-muted" />
      </span>
    </span>
  );
}
