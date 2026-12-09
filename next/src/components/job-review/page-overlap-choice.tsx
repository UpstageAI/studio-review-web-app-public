"use client";

import { useTranslations } from "next-intl";
import { useId } from "react";

/** 다른 문서에 있는 페이지를 범위에 넣을 때: 그 문서에서 빼 오기(옮기기) · 그 문서에도 남기기(함께 두기). */
export type PageOverlapChoiceValue = "move" | "share";

export interface PageOverlapChoiceProps {
  value: PageOverlapChoiceValue;
  onChange: (value: PageOverlapChoiceValue) => void;
  disabled?: boolean;
  /** 라디오 testid 앞부분. `<testId>-radio-move`·`<testId>-radio-share`. */
  testId: string;
}

/**
 * 범위 입력이 다른 문서의 페이지와 겹칠 때 보이는 "옮기기 / 함께 두기" 선택. 문서끼리 페이지를 함께
 * 가질 수 있는 Job 에서 겹침이 있을 때만 그린다(호출처가 정한다). 기본은 옮기기(지금과 같은 결과).
 */
export function PageOverlapChoice({
  value,
  onChange,
  disabled = false,
  testId,
}: PageOverlapChoiceProps) {
  const t = useTranslations("review.structure.overlapChoice");
  const name = useId();
  return (
    <fieldset
      className="flex min-w-0 flex-col gap-1.5 rounded-md border border-border bg-muted/50 px-3 py-2"
      disabled={disabled}
      data-testid={testId}
    >
      <legend className="sr-only">{t("legend")}</legend>
      <p className="text-xs text-muted-foreground">{t("description")}</p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        {(["move", "share"] as const).map(choice => (
          <label key={choice} className="flex items-center gap-1.5">
            <input
              type="radio"
              name={name}
              value={choice}
              checked={value === choice}
              onChange={() => onChange(choice)}
              className="accent-primary"
              data-testid={`${testId}-radio-${choice}`}
            />
            {t(choice)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
