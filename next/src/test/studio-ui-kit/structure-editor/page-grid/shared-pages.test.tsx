import {
  cleanup,
  createEvent,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import {
  PageGrid,
  type PageGridLabels,
  type StructureDocument,
  type StructurePage,
} from "@/components/studio-ui-kit/structure-editor";

const page = (
  fileRef: string,
  n: number,
  thumbnailUrl: string | null = `data:image/png;base64,${fileRef}${n}`,
): StructurePage => ({
  key: `${fileRef}#${n}`,
  fileRef,
  page: n,
  thumbnailUrl,
});

const documents: readonly StructureDocument[] = [
  {
    documentId: "doc-1",
    label: "Invoice",
    labelChoices: ["Invoice", "Receipt"],
    groupId: "file-a",
    pages: [page("file-a.pdf", 1), page("file-a.pdf", 2)],
  },
  {
    documentId: "doc-2",
    label: null,
    groupId: "file-a",
    pages: [page("file-a.pdf", 3, null)],
  },
];

const viewLabels: PageGridLabels = {
  region: "Page grid",
  document: index => `Document ${index}`,
  untitled: "Untitled",
  notInConfigBadge: "Not in config",
  notInConfigHint: "This label is not in the configuration.",
  pageCount: count => (count === 1 ? "1 page" : `${count} pages`),
  page: p => `${p.fileRef} p${p.page}`,
  noImage: "No image",
  excluded: "Excluded pages",
  excludedEmpty: "No excluded pages",
  unplaced: "Unplaced pages",
  missing: "Missing page",
  overlap: "Overlapping page",
  groupBoundary: "File boundary",
};

const editLabels: PageGridLabels = {
  ...viewLabels,
  label: "Label",
  noLabel: "(no label)",
  notInConfigOption: label => `${label} (not in config)`,
  pageMenu: p => `${p.fileRef} p${p.page} menu`,
  movePageEarlier: "Move earlier",
  movePageLater: "Move later",
  moveToDocument: "Move to document",
  documentOption: (index, label) => `Document ${index} · ${label ?? "-"}`,
  noOtherDocument: "No other document",
  excludePage: "Exclude page",
  restorePage: "Restore to document",
  restoreToNewDocument: "Restore as new document",
  documentMenu: index => `Document ${index} menu`,
  mergeWithPrevious: "Merge with previous",
  moveDocumentEarlier: "Move document earlier",
  moveDocumentLater: "Move document later",
  moveDocumentTo: "Move to position…",
  documentExclusion: {
    exclude: "Exclude document",
    restore: "Restore document",
    badge: "Excluded",
  },
  splitBefore: p => `Split before p${p.page}`,
  multiDrag: {
    dragCount: count => `${count} pages`,
    dragging: count => `Moving ${count} pages`,
  },
  sizeToggle: {
    size: "Thumbnail size",
    sizeSmall: "Small",
    sizeMedium: "Medium",
  },
};

const editCallbacks = () => ({
  onReorderPage: vi.fn(),
  onMovePage: vi.fn(),
  onSplit: vi.fn(),
  onMergeInto: vi.fn(),
  onReorderDocument: vi.fn(),
  onExcludePage: vi.fn(),
  onRestorePage: vi.fn(),
  onRestoreToNewDocument: vi.fn(),
  onLabelChange: vi.fn(),
  onExcludeDocument: vi.fn(),
  onRestoreDocument: vi.fn(),
  onRequestDocumentPosition: vi.fn(),
  onDropPages: vi.fn(),
});

const openMenu = (trigger: HTMLElement) => {
  fireEvent.keyDown(trigger, { key: "Enter" });
  return screen.getByRole("menu");
};

const fakeDataTransfer = () => ({
  effectAllowed: "all",
  dropEffect: "none",
  types: [] as string[],
  setData: vi.fn(),
  getData: vi.fn(),
  setDragImage: vi.fn(),
});

const copyLabels: PageGridLabels = {
  ...editLabels,
  shared: "Shared with another document",
  copy: {
    toDocument: "Also add to document",
    dragHint: "Hold Alt while dragging to keep the page in both documents",
    dropMove: "Move",
    dropCopy: "Keep in both",
  },
  dropRejectedDuplicate: "Already in that document",
  multiDrag: {
    ...editLabels.multiDrag!,
    copying: count => `Adding ${count} pages to another document`,
  },
};

/**
 * drag 이벤트를 보낸다. jsdom 에는 `DragEvent` 가 없어 이벤트 init 의 `altKey` 가 버려지므로 이벤트에 직접
 * 붙인다.
 */
const fireDrag = (
  type: "dragOver" | "drop",
  element: Element,
  dataTransfer: object,
  altKey = false,
) => {
  const event = createEvent[type](element, { dataTransfer, clientX: 0 });
  Object.defineProperty(event, "altKey", { value: altKey });
  fireEvent(element, event);
};

/** 셀 `from` 을 끌어 `to`(문서 머리 — 그 문서 끝)에 놓는다. */
const dragCell = (
  from: Element,
  to: Element,
  { altKey = false, drop = true }: { altKey?: boolean; drop?: boolean } = {},
) => {
  const dataTransfer = {
    ...fakeDataTransfer(),
    types: ["application/x-review-page-grid"],
  };
  fireEvent.dragStart(from, { dataTransfer });
  fireDrag("dragOver", to, dataTransfer, altKey);
  const over = {
    effectAllowed: dataTransfer.effectAllowed,
    dropEffect: dataTransfer.dropEffect,
  };
  if (drop) fireDrag("drop", to, dataTransfer, altKey);
  return { dataTransfer, over };
};

// doc-1 의 1 쪽을 doc-2 도 함께 가진 구조(Classify 로 나눈 문서끼리의 공유).
const sharedDocuments: readonly StructureDocument[] = [
  {
    ...documents[0]!,
    pages: [{ ...page("file-a.pdf", 1), shared: true }, page("file-a.pdf", 2)],
  },
  {
    ...documents[1]!,
    pages: [
      { ...page("file-a.pdf", 1), shared: true },
      page("file-a.pdf", 3, null),
    ],
  },
];

describe("PageGrid", () => {
  describe("shared pages and copying", () => {
    const cellOf = (documentId: string, key: string) =>
      screen
        .getByTestId("pg")
        .querySelector(
          `[data-document-id="${documentId}"] [data-page-grid-page="${key}"]`,
        )!;
    const headerOf = (documentId: string) =>
      screen
        .getAllByTestId("pg-header")
        .find(item => item.getAttribute("data-document-id") === documentId)!;
    const status = () => screen.getByTestId("pg-drop-rejected");

    it("marks a shared cell with a neutral badge unless it has an issue", () => {
      render(
        <PageGrid
          documents={[
            {
              ...documents[0]!,
              pages: [
                { ...page("file-a.pdf", 1), shared: true },
                { ...page("file-a.pdf", 2), shared: true, issue: "missing" },
              ],
            },
          ]}
          excluded={[]}
          labels={copyLabels}
          testId="pg"
          onThumbnailClick={vi.fn()}
        />,
      );

      const shared = screen.getByRole("button", {
        name: "file-a.pdf p1 · Shared with another document",
      });
      expect(shared).toHaveAttribute("title", "Shared with another document");
      expect(within(shared).getByTestId("pg-cell-shared")).toHaveAttribute(
        "aria-hidden",
        "true",
      );
      expect(cellOf("doc-1", "file-a.pdf#1")).toHaveAttribute(
        "data-shared",
        "true",
      );
      expect(cellOf("doc-1", "file-a.pdf#2")).not.toHaveAttribute(
        "data-shared",
      );
      expect(screen.getAllByTestId("pg-cell-shared")).toHaveLength(1);
    });

    it("copies a page from the cell menu and disables documents that already have it", () => {
      const callbacks = { ...editCallbacks(), onCopyPage: vi.fn() };
      render(
        <PageGrid
          {...callbacks}
          documents={[
            ...sharedDocuments,
            {
              documentId: "doc-3",
              label: "Memo",
              groupId: "file-a",
              pages: [page("file-a.pdf", 5)],
            },
          ]}
          excluded={[]}
          labels={copyLabels}
          testId="pg"
        />,
      );

      const menu = openMenu(
        within(cellOf("doc-1", "file-a.pdf#1") as HTMLElement).getByTestId(
          "pg-cell-menu-open",
        ),
      );
      expect(
        within(menu)
          .getAllByRole("menuitem")
          .map(item => item.textContent),
      ).toEqual([
        "Move earlier",
        "Move later",
        "Move to document",
        "Also add to document",
        "Split before p1",
        "Exclude page",
      ]);
      fireEvent.keyDown(screen.getByTestId("pg-cell-menu-copy"), {
        key: "ArrowRight",
      });
      const targets = screen.getAllByTestId("pg-cell-menu-copy-select");
      expect(targets.map(item => item.textContent)).toEqual([
        "Document 2 · -",
        "Document 3 · Memo",
      ]);
      expect(targets[0]).toHaveAttribute("data-disabled");
      fireEvent.click(targets[1]!);
      expect(callbacks.onCopyPage).toHaveBeenCalledWith(
        "doc-1",
        "file-a.pdf#1",
        "doc-3",
        1,
      );
      cleanup();

      // 옮기기 하위 메뉴도 이미 가진 문서는 비활성이다(복사 콜백과 상관없이).
      render(
        <PageGrid
          {...editCallbacks()}
          documents={sharedDocuments}
          excluded={[]}
          labels={editLabels}
          testId="pg"
        />,
      );
      openMenu(
        within(cellOf("doc-1", "file-a.pdf#1") as HTMLElement).getByTestId(
          "pg-cell-menu-open",
        ),
      );
      expect(screen.queryByTestId("pg-cell-menu-copy")).toBeNull();
      fireEvent.keyDown(screen.getByTestId("pg-cell-menu-move"), {
        key: "ArrowRight",
      });
      expect(screen.getByTestId("pg-cell-menu-move-select")).toHaveAttribute(
        "data-disabled",
      );
    });

    it("copies one page on an Alt drop onto another document and moves without Alt", () => {
      const callbacks = { ...editCallbacks(), onCopyPage: vi.fn() };
      render(
        <PageGrid
          {...callbacks}
          documents={documents}
          excluded={[]}
          labels={copyLabels}
          testId="pg"
          onThumbnailClick={vi.fn()}
        />,
      );
      expect(
        screen.getByRole("button", { name: "file-a.pdf p2" }),
      ).toHaveAccessibleDescription(copyLabels.copy!.dragHint);

      const copied = dragCell(
        cellOf("doc-1", "file-a.pdf#2"),
        headerOf("doc-2"),
        { altKey: true, drop: false },
      );
      expect(copied.over).toEqual({
        effectAllowed: "copyMove",
        dropEffect: "copy",
      });
      expect(status()).toHaveTextContent("Keep in both");
      fireDrag("drop", headerOf("doc-2"), copied.dataTransfer, true);
      expect(callbacks.onCopyPage).toHaveBeenCalledWith(
        "doc-1",
        "file-a.pdf#2",
        "doc-2",
        1,
      );
      expect(callbacks.onMovePage).not.toHaveBeenCalled();

      const moved = dragCell(
        cellOf("doc-1", "file-a.pdf#2"),
        headerOf("doc-2"),
        {
          drop: false,
        },
      );
      expect(moved.over.dropEffect).toBe("move");
      expect(status()).toHaveTextContent("Move");
      fireDrag("drop", headerOf("doc-2"), moved.dataTransfer);
      expect(callbacks.onMovePage).toHaveBeenCalledWith(
        "doc-1",
        "file-a.pdf#2",
        "doc-2",
        1,
      );
      expect(callbacks.onCopyPage).toHaveBeenCalledTimes(1);
    });

    it("copies several pages on an Alt drop with onCopyPages", () => {
      const callbacks = {
        ...editCallbacks(),
        onCopyPage: vi.fn(),
        onCopyPages: vi.fn(),
      };
      render(
        <PageGrid
          {...callbacks}
          documents={documents}
          excluded={[]}
          labels={copyLabels}
          multiSelected={new Set(["file-a.pdf#1", "file-a.pdf#2"])}
          testId="pg"
        />,
      );

      const { over, dataTransfer } = dragCell(
        cellOf("doc-1", "file-a.pdf#1"),
        headerOf("doc-2"),
        { altKey: true, drop: false },
      );
      expect(over).toEqual({ effectAllowed: "copyMove", dropEffect: "copy" });
      expect(status()).toHaveTextContent("Adding 2 pages to another document");
      fireDrag("drop", headerOf("doc-2"), dataTransfer, true);
      expect(callbacks.onCopyPages).toHaveBeenCalledWith(
        ["file-a.pdf#1", "file-a.pdf#2"],
        { kind: "pages", documentId: "doc-2", index: 1 },
      );
      expect(callbacks.onDropPages).not.toHaveBeenCalled();
    });

    it("rejects a drop onto a document that already has the page", () => {
      const callbacks = { ...editCallbacks(), onCopyPage: vi.fn() };
      render(
        <PageGrid
          {...callbacks}
          documents={sharedDocuments}
          excluded={[{ ...page("file-a.pdf", 3), groupId: "file-a" }]}
          labels={copyLabels}
          testId="pg"
        />,
      );

      for (const altKey of [false, true]) {
        const { over, dataTransfer } = dragCell(
          cellOf("doc-1", "file-a.pdf#1"),
          headerOf("doc-2"),
          { altKey, drop: false },
        );
        expect(over.dropEffect).toBe("none");
        expect(status()).toHaveTextContent("Already in that document");
        fireDrag("drop", headerOf("doc-2"), dataTransfer, altKey);
      }
      expect(callbacks.onMovePage).not.toHaveBeenCalled();
      expect(callbacks.onCopyPage).not.toHaveBeenCalled();

      // 제외 칸의 페이지도 그 페이지를 가진 문서로는 되돌리지 않는다.
      const excludedCell = screen
        .getByTestId("pg")
        .querySelector(
          '[data-page-grid-page="file-a.pdf#3"]:not([data-shared])',
        )!;
      const restored = dragCell(excludedCell, headerOf("doc-2"));
      expect(restored.over.dropEffect).toBe("none");
      expect(callbacks.onRestorePage).not.toHaveBeenCalled();
    });

    it("keeps moving on an Alt drop with exclusivePages and draws no copy controls", () => {
      const callbacks = {
        ...editCallbacks(),
        onCopyPage: vi.fn(),
        onCopyPages: vi.fn(),
      };
      render(
        <PageGrid
          {...callbacks}
          documents={documents}
          excluded={[]}
          labels={copyLabels}
          testId="pg"
          exclusivePages
          onThumbnailClick={vi.fn()}
        />,
      );

      expect(
        screen.getByRole("button", { name: "file-a.pdf p2" }),
      ).not.toHaveAttribute("aria-describedby");
      const { over } = dragCell(
        cellOf("doc-1", "file-a.pdf#2"),
        headerOf("doc-2"),
        { altKey: true },
      );
      expect(over).toEqual({ effectAllowed: "move", dropEffect: "move" });
      expect(callbacks.onMovePage).toHaveBeenCalledTimes(1);
      expect(callbacks.onCopyPage).not.toHaveBeenCalled();
      openMenu(
        within(cellOf("doc-1", "file-a.pdf#2") as HTMLElement).getByTestId(
          "pg-cell-menu-open",
        ),
      );
      expect(screen.queryByTestId("pg-cell-menu-copy")).toBeNull();
    });
  });
});
