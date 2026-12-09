import {
  cleanup,
  createEvent,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import {
  Filmstrip,
  type FilmstripLabels,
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

const viewLabels: FilmstripLabels = {
  region: "Filmstrip",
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

const editLabels: FilmstripLabels = {
  ...viewLabels,
  label: "Label",
  noLabel: "(no label)",
  notInConfigOption: label => `${label} (not in config)`,
  pageMenu: p => `${p.fileRef} p${p.page} menu`,
  movePageEarlier: "Move left",
  movePageLater: "Move right",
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
  splitAfter: p => `Split after p${p.page}`,
  dragDocument: "Drag document",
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
});

const copyLabels: FilmstripLabels = {
  ...editLabels,
  shared: "Shared with another document",
  copy: {
    toDocument: "Also add to document",
    dragHint: "Hold Alt while dragging to keep the page in both documents",
    dropMove: "Move",
    dropCopy: "Keep in both",
  },
  dropRejectedDuplicate: "Already in that document",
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

/** 한 장을 `from` 썸네일에서 끌어 `to`(띠의 페이지 줄)에 놓는다. 끌기 데이터 형식을 실어 view 가 받게 한다. */
const dragPage = (
  from: Element,
  to: Element,
  { altKey = false, drop = true }: { altKey?: boolean; drop?: boolean } = {},
) => {
  const dataTransfer = {
    ...fakeDataTransfer(),
    types: ["application/x-review-filmstrip"],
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

describe("Filmstrip", () => {
  describe("shared pages and copying", () => {
    const thumbnailOf = (documentId: string, key: string) =>
      screen
        .getByRole("region", {
          name: documentId === "doc-1" ? "Document 1" : "Document 2",
        })
        .querySelector(`[data-filmstrip-page="${key}"]`)!;
    const pagesOf = (index: number) =>
      within(
        screen.getByRole("region", { name: `Document ${index}` }),
      ).getByTestId("fs-strip-pages");

    it("marks a shared page with a neutral badge unless it has an issue", () => {
      render(
        <Filmstrip
          documents={[
            {
              ...documents[0]!,
              pages: [
                { ...page("file-a.pdf", 1), shared: true },
                { ...page("file-a.pdf", 2), shared: true, issue: "overlap" },
              ],
            },
          ]}
          excluded={[]}
          labels={copyLabels}
          testId="fs"
          onThumbnailClick={vi.fn()}
        />,
      );

      const shared = screen.getByRole("button", {
        name: "file-a.pdf p1 · Shared with another document",
      });
      expect(shared).toHaveAttribute("title", "Shared with another document");
      expect(within(shared).getByTestId("fs-thumbnail-shared")).toHaveAttribute(
        "aria-hidden",
        "true",
      );
      expect(
        screen
          .getByTestId("fs")
          .querySelector('[data-filmstrip-page="file-a.pdf#1"]'),
      ).toHaveAttribute("data-shared", "true");
      // 오류 표시가 먼저다.
      const overlap = screen.getByRole("button", {
        name: "file-a.pdf p2 · Overlapping page",
      });
      expect(within(overlap).queryByTestId("fs-thumbnail-shared")).toBeNull();
      expect(screen.getAllByTestId("fs-thumbnail-shared")).toHaveLength(1);
    });

    it("draws the badge without a name when labels.shared is missing", () => {
      render(
        <Filmstrip
          documents={sharedDocuments}
          excluded={[]}
          labels={viewLabels}
          testId="fs"
        />,
      );
      expect(screen.getAllByTestId("fs-thumbnail-shared")).toHaveLength(2);
      expect(
        screen.getAllByRole("img", { name: "file-a.pdf p1" }),
      ).toHaveLength(2);
    });

    it("adds the copy submenu only with onCopyPage and its labels, outside exclusivePages", () => {
      const callbacks = { ...editCallbacks(), onCopyPage: vi.fn() };
      const { rerender } = render(
        <Filmstrip
          {...callbacks}
          documents={documents}
          excluded={[]}
          labels={copyLabels}
          testId="fs"
        />,
      );
      const items = () =>
        within(
          openMenu(screen.getByRole("button", { name: "file-a.pdf p1 menu" })),
        )
          .getAllByRole("menuitem")
          .map(item => item.textContent);
      expect(items()).toEqual([
        "Move left",
        "Move right",
        "Move to document",
        "Also add to document",
        "Exclude page",
      ]);
      fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });

      rerender(
        <Filmstrip
          {...callbacks}
          documents={documents}
          excluded={[]}
          labels={copyLabels}
          testId="fs"
          exclusivePages
        />,
      );
      expect(items()).not.toContain("Also add to document");
      fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });

      rerender(
        <Filmstrip
          {...callbacks}
          documents={documents}
          excluded={[]}
          labels={editLabels}
          testId="fs"
        />,
      );
      expect(items()).not.toContain("Also add to document");
    });

    it("copies a page from the menu and disables documents that already have it", () => {
      const callbacks = { ...editCallbacks(), onCopyPage: vi.fn() };
      render(
        <Filmstrip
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
          testId="fs"
        />,
      );

      openMenu(
        screen.getAllByRole("button", { name: "file-a.pdf p1 menu" })[0]!,
      );
      fireEvent.keyDown(screen.getByTestId("fs-page-menu-copy"), {
        key: "ArrowRight",
      });
      const copyTargets = screen.getAllByTestId("fs-page-menu-copy-select");
      expect(copyTargets.map(item => item.textContent)).toEqual([
        "Document 2 · -",
        "Document 3 · Memo",
      ]);
      expect(copyTargets[0]).toHaveAttribute("data-disabled");
      expect(copyTargets[1]).not.toHaveAttribute("data-disabled");
      fireEvent.click(copyTargets[1]!);
      expect(callbacks.onCopyPage).toHaveBeenCalledWith(
        "doc-1",
        "file-a.pdf#1",
        "doc-3",
        1,
      );
      expect(callbacks.onMovePage).not.toHaveBeenCalled();
    });

    it("disables move targets that already have the page even without copying", () => {
      const view = () =>
        render(
          <Filmstrip
            {...editCallbacks()}
            documents={sharedDocuments}
            excluded={[]}
            labels={editLabels}
            testId="fs"
          />,
        );
      view();
      openMenu(
        screen.getAllByRole("button", { name: "file-a.pdf p2 menu" })[0]!,
      );
      fireEvent.keyDown(screen.getByTestId("fs-page-menu-move"), {
        key: "ArrowRight",
      });
      expect(
        screen.getByTestId("fs-page-menu-move-select"),
      ).not.toHaveAttribute("data-disabled");
      cleanup();

      view();
      openMenu(
        screen.getAllByRole("button", { name: "file-a.pdf p1 menu" })[0]!,
      );
      fireEvent.keyDown(screen.getByTestId("fs-page-menu-move"), {
        key: "ArrowRight",
      });
      expect(screen.getByTestId("fs-page-menu-move-select")).toHaveAttribute(
        "data-disabled",
      );
    });

    it("copies on an Alt drop onto another document and moves without Alt", () => {
      const callbacks = { ...editCallbacks(), onCopyPage: vi.fn() };
      render(
        <Filmstrip
          {...callbacks}
          documents={documents}
          excluded={[]}
          labels={copyLabels}
          testId="fs"
        />,
      );

      const copied = dragPage(
        thumbnailOf("doc-1", "file-a.pdf#2"),
        pagesOf(2),
        {
          altKey: true,
          drop: false,
        },
      );
      expect(copied.over).toEqual({
        effectAllowed: "copyMove",
        dropEffect: "copy",
      });
      expect(
        within(screen.getByRole("region", { name: "Document 2" })).getByRole(
          "status",
        ),
      ).toHaveTextContent("Keep in both");
      fireDrag("drop", pagesOf(2), copied.dataTransfer, true);
      expect(callbacks.onCopyPage).toHaveBeenCalledWith(
        "doc-1",
        "file-a.pdf#2",
        "doc-2",
        0,
      );
      expect(callbacks.onMovePage).not.toHaveBeenCalled();

      const moved = dragPage(thumbnailOf("doc-1", "file-a.pdf#2"), pagesOf(2), {
        drop: false,
      });
      expect(moved.over.dropEffect).toBe("move");
      expect(
        within(screen.getByRole("region", { name: "Document 2" })).getByRole(
          "status",
        ),
      ).toHaveTextContent("Move");
      fireDrag("drop", pagesOf(2), moved.dataTransfer);
      expect(callbacks.onMovePage).toHaveBeenCalledWith(
        "doc-1",
        "file-a.pdf#2",
        "doc-2",
        0,
      );
      expect(callbacks.onCopyPage).toHaveBeenCalledTimes(1);
    });

    it("ignores Alt within the same document and keeps moving when copying is off", () => {
      const callbacks = { ...editCallbacks(), onCopyPage: vi.fn() };
      const { rerender } = render(
        <Filmstrip
          {...callbacks}
          documents={documents}
          excluded={[]}
          labels={copyLabels}
          testId="fs"
          exclusivePages
        />,
      );
      const moved = dragPage(thumbnailOf("doc-1", "file-a.pdf#2"), pagesOf(2), {
        altKey: true,
      });
      expect(moved.over).toEqual({ effectAllowed: "move", dropEffect: "move" });
      expect(callbacks.onMovePage).toHaveBeenCalledTimes(1);
      expect(callbacks.onCopyPage).not.toHaveBeenCalled();
      expect(screen.queryByText(copyLabels.copy!.dragHint)).toBeNull();

      rerender(
        <Filmstrip
          {...callbacks}
          documents={documents}
          excluded={[]}
          labels={copyLabels}
          testId="fs"
        />,
      );
      // 같은 문서 안: Alt 를 눌러도 순서 바꾸기다.
      dragPage(thumbnailOf("doc-1", "file-a.pdf#2"), pagesOf(1), {
        altKey: true,
      });
      expect(callbacks.onReorderPage).toHaveBeenCalledWith(
        "doc-1",
        "file-a.pdf#2",
        0,
      );
      expect(callbacks.onCopyPage).not.toHaveBeenCalled();
    });

    it("describes the Alt drag for screen readers only when copying is on", () => {
      render(
        <Filmstrip
          {...editCallbacks()}
          onCopyPage={vi.fn()}
          documents={documents}
          excluded={[]}
          labels={copyLabels}
          onThumbnailClick={vi.fn()}
        />,
      );
      expect(
        screen.getByRole("button", { name: "file-a.pdf p1" }),
      ).toHaveAccessibleDescription(copyLabels.copy!.dragHint);
    });

    it("rejects a drop onto a document that already has the page", () => {
      const callbacks = { ...editCallbacks(), onCopyPage: vi.fn() };
      render(
        <Filmstrip
          {...callbacks}
          documents={sharedDocuments}
          excluded={[]}
          labels={copyLabels}
          testId="fs"
        />,
      );

      for (const altKey of [false, true]) {
        const { over } = dragPage(
          thumbnailOf("doc-1", "file-a.pdf#1"),
          pagesOf(2),
          {
            altKey,
            drop: false,
          },
        );
        expect(over.dropEffect).toBe("none");
        expect(
          within(screen.getByRole("region", { name: "Document 2" })).getByRole(
            "status",
          ),
        ).toHaveTextContent("Already in that document");
        fireDrag("drop", pagesOf(2), fakeDataTransfer(), altKey);
      }
      expect(callbacks.onMovePage).not.toHaveBeenCalled();
      expect(callbacks.onCopyPage).not.toHaveBeenCalled();
    });

    it("rejects restoring an excluded page into a document that already has it", () => {
      const callbacks = editCallbacks();
      render(
        <Filmstrip
          {...callbacks}
          documents={documents}
          excluded={[{ ...page("file-a.pdf", 3), groupId: "file-a" }]}
          labels={copyLabels}
          testId="fs"
        />,
      );
      const excludedThumb = screen
        .getByTestId("fs-excluded")
        .querySelector('[data-filmstrip-page="file-a.pdf#3"]')!;
      dragPage(excludedThumb, pagesOf(2));
      expect(callbacks.onRestorePage).not.toHaveBeenCalled();
      dragPage(excludedThumb, pagesOf(1));
      expect(callbacks.onRestorePage).toHaveBeenCalledWith(
        "file-a.pdf#3",
        "doc-1",
        0,
      );
    });
  });
});
