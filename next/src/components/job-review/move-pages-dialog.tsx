"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";
import {
  MovePagesDialog as CoreMovePagesDialog,
  type MovePagesDialogLabels,
  type MovePagesMode,
  type MovePagesResult,
} from "@/components/studio-ui-kit/move-pages-dialog";
import {
  DOCUMENT_LABEL_MAX_LENGTH,
  type DropReason,
  type PageRef,
} from "@/lib/review-model";
import type { MovePagesTarget } from "./move-pages-targets";
import { isKnownDropReason } from "./structure-view";
import type {
  MoveDestination,
  StructureActions,
} from "./use-structure-actions";

/** 이미 고른 여러 장을 옮길 때: 범위 입력 대신 요약 한 줄을 보이고 대상·위치만 받는다. */
export type MovePagesSelection = {
  count: number;
  /** 예: "3장 · 문서 2: 1, 3쪽 · 문서 5: 2쪽". */
  summary: string;
  /** `mode` 는 `allowCopy` 일 때만 있다(`"copy"` 면 원본 문서에도 남긴다). */
  onMove: (
    destination: MoveDestination,
    mode?: MovePagesMode,
  ) => { ok: true } | { ok: false; reason: DropReason };
};

type RangeSource = {
  /** 페이지를 내보내는(현재) 문서. */
  documentId: string;
  docPages: readonly PageRef[];
  /** 보고 있는 페이지(0-based). 범위의 기본값. */
  currentIndex: number;
  onMove: StructureActions["onMovePages"];
  selection?: undefined;
};

type SelectionSource = {
  selection: MovePagesSelection;
  documentId?: undefined;
  docPages?: undefined;
  currentIndex?: undefined;
  onMove?: undefined;
};

export type MovePagesDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 옮길 수 있는 문서. 호출처가 `movePagesTargets` 로 같은 규칙(같은 그룹 · 잠금 제외 · 원본이 한 문서면 제외)으로 만든다. */
  targets: readonly MovePagesTarget[];
  /** 새 문서 라벨로 고를 수 있는 설정 라벨. `null` 이면 자유 입력. */
  labelChoices: readonly string[] | null;
  /** 새 문서 라벨의 기본값(원본 문서 라벨). */
  defaultLabel: string | null;
  /** 열 때 "새 문서" 를 미리 고른다. */
  initialTarget?: "new-document";
  /** 옮기기 · 함께 두기를 고를 수 있다(문서끼리 페이지를 함께 가질 수 있는 Job). */
  allowCopy?: boolean;
  /** 열 때 고른 방식. `allowCopy` 일 때만 쓴다. 기본 옮기기. */
  defaultMode?: MovePagesMode;
} & (RangeSource | SelectionSource);

/**
 * 페이지를 같은 그룹의 다른 문서로 옮기거나, 라벨을 정한 새 문서(원본 문서 바로 뒤)로 분리하는
 * 대화 상자. 기본은 현재 문서의 페이지 범위를 고르고, `selection` 이 있으면 이미 고른
 * 페이지(여러 문서에 걸칠 수 있다)를 보낸다. 다른 문서가 없어도 새 문서는 늘 고를 수 있다.
 * `allowCopy` 면 원본 문서에도 남기는 "함께 두기"를 고를 수 있다.
 */
export function MovePagesDialog({
  open,
  onOpenChange,
  targets,
  labelChoices,
  defaultLabel,
  initialTarget,
  allowCopy = false,
  defaultMode,
  ...source
}: MovePagesDialogProps) {
  const tm = useTranslations("review.structure.movePages");
  const ts = useTranslations("review.organizer.selection");
  const t = useTranslations("review.structure");
  const tf = useTranslations("review.filmstrip");
  // 함께 두기를 고를 수 있으면 제목·대상 칸이 두 방식 모두에 맞는 문구다(옮기기만 되는 Job 은 그대로).
  const labels = useMemo<MovePagesDialogLabels>(
    () => ({
      title: allowCopy ? tm("copyAllowed.title") : tm("title"),
      description: tm("description"),
      selectionDescription: ts("dialogDescription"),
      from: tm("from"),
      to: tm("to"),
      target: allowCopy ? tm("copyAllowed.target") : tm("target"),
      documentOption: (index, label) =>
        tf("documentOption", { index, label: label ?? tf("untitled") }),
      newDocument: tm("newDocument"),
      onlyNewDocument: tm("onlyNewDocument"),
      newDocumentLabel: tm("newDocumentLabel"),
      noLabel: t("noLabel"),
      position: tm("position"),
      positions: { end: tm("end"), start: tm("start"), before: tm("before") },
      beforePage: max =>
        allowCopy
          ? tm("copyAllowed.beforePage", { max })
          : tm("beforePage", { max }),
      invalidRange: total => tm("invalidRange", { total }),
      invalidBefore: total => tm("invalidBefore", { total }),
      targetMissing: t("errors.target_missing"),
      cancel: tm("cancel"),
      move: tm("move"),
      mode: {
        legend: tm("mode.legend"),
        move: tm("mode.move"),
        copy: tm("mode.copy"),
        submitCopy: tm("mode.submitCopy"),
      },
    }),
    [allowCopy, t, tm, tf, ts],
  );
  const toResult = (
    outcome: { ok: true } | { ok: false; reason: DropReason },
  ): MovePagesResult =>
    outcome.ok
      ? outcome
      : {
          ok: false,
          message: isKnownDropReason(outcome.reason)
            ? t(`errors.${outcome.reason}`)
            : t("errors.generic", { code: outcome.reason }),
        };
  const common = {
    open,
    onOpenChange,
    targets,
    labelChoices,
    defaultLabel,
    initialTarget,
    ...(allowCopy ? { allowCopy, defaultMode } : {}),
    labelMaxLength: DOCUMENT_LABEL_MAX_LENGTH,
    labels,
    testId: "job-review-move-pages-dialog",
  };
  if (source.selection) {
    const { selection } = source;
    return (
      <CoreMovePagesDialog
        {...common}
        source={{
          kind: "selection",
          count: selection.count,
          summary: selection.summary,
        }}
        onMove={request =>
          toResult(selection.onMove(request.destination, request.mode))
        }
      />
    );
  }
  const { documentId, docPages, currentIndex, onMove } = source;
  return (
    <CoreMovePagesDialog
      {...common}
      source={{ kind: "range", pageCount: docPages.length, currentIndex }}
      onMove={request => {
        // range 출처로 열었으니 요청도 range 다.
        if (request.kind !== "range") {
          throw new Error("range 출처의 요청에 range 가 없다");
        }
        return toResult(
          onMove({
            documentId,
            from: request.range.from,
            to: request.range.to,
            destination: request.destination,
            ...(request.mode === "copy" ? { copy: true } : {}),
          }),
        );
      }}
    />
  );
}
