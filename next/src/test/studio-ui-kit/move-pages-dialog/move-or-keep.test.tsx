import { fireEvent, render, screen } from "@testing-library/react";
import {
  MovePagesDialog,
  type MovePagesDialogLabels,
  type MovePagesDialogProps,
  type MovePagesTarget,
} from "@/components/studio-ui-kit/move-pages-dialog";

const labels: MovePagesDialogLabels = {
  title: "Move pages",
  description: "Choose pages and where to move them.",
  selectionDescription: "Move the selected pages.",
  from: "From",
  to: "To",
  target: "Target",
  documentOption: (index, label) =>
    `Document ${index}${label ? ` · ${label}` : ""}`,
  newDocument: "New document",
  onlyNewDocument: "No other document. Pages go to a new document.",
  newDocumentLabel: "New document label",
  noLabel: "(no label)",
  position: "Position",
  positions: { end: "At end", start: "At start", before: "Before page" },
  beforePage: max => `Page (1-${max})`,
  invalidRange: total => `Enter a range within 1-${total}.`,
  invalidBefore: total => `Enter a page within 1-${total}.`,
  targetMissing: "The target document is gone.",
  cancel: "Cancel",
  move: "Move",
};

const targets: MovePagesTarget[] = [
  { documentId: "doc-b", index: 1, label: "Invoice", pageCount: 4 },
  { documentId: "doc-c", index: 2, label: null, pageCount: 2 },
];

function renderDialog(overrides: Partial<MovePagesDialogProps> = {}) {
  const onOpenChange = vi.fn();
  const onMove = vi.fn<MovePagesDialogProps["onMove"]>(() => ({ ok: true }));
  const props: MovePagesDialogProps = {
    open: true,
    onOpenChange,
    targets,
    labelChoices: null,
    defaultLabel: null,
    source: { kind: "range", pageCount: 5, currentIndex: 2 },
    onMove,
    labels,
    testId: "move",
    ...overrides,
  };
  const result = render(<MovePagesDialog {...props} />);
  return { onOpenChange, onMove, props, ...result };
}

describe("MovePagesDialog", () => {
  describe("move or keep in both", () => {
    const modeLabels: MovePagesDialogLabels = {
      ...labels,
      mode: {
        legend: "How",
        move: "Move",
        copy: "Keep in both",
        submitCopy: "Add",
      },
    };

    it("draws no mode choice and sends no mode without allowCopy", () => {
      const { onMove } = renderDialog({ labels: modeLabels });
      expect(screen.queryByText("How")).toBeNull();
      expect(screen.queryByTestId("move-radio-mode-copy")).toBeNull();
      fireEvent.click(screen.getByTestId("move-button-move"));
      expect(onMove.mock.calls[0]![0]).not.toHaveProperty("mode");
    });

    it("starts at move, sends the chosen mode and renames the submit button", () => {
      const { onMove } = renderDialog({
        labels: modeLabels,
        allowCopy: true,
      });
      expect(screen.getByText("How").tagName).toBe("LEGEND");
      const move = screen.getByTestId("move-radio-mode-move");
      const copy = screen.getByTestId("move-radio-mode-copy");
      expect(move).toBeChecked();
      expect(move).toHaveAttribute("name", copy.getAttribute("name"));
      expect(move).not.toHaveAttribute(
        "name",
        screen.getByTestId("move-radio-end").getAttribute("name"),
      );

      fireEvent.click(copy);
      expect(screen.getByTestId("move-button-move")).toHaveTextContent("Add");
      fireEvent.click(screen.getByTestId("move-button-move"));
      expect(onMove.mock.calls[0]![0]).toEqual({
        kind: "range",
        range: { from: 3, to: 3 },
        destination: { kind: "document", documentId: "doc-b", position: "end" },
        mode: "copy",
      });
    });

    it("opens at defaultMode and sends move for a selection when switched back", () => {
      const { onMove } = renderDialog({
        labels: modeLabels,
        allowCopy: true,
        defaultMode: "copy",
        source: { kind: "selection", count: 2, summary: "2 pages selected" },
        initialTarget: "new-document",
      });
      expect(screen.getByTestId("move-radio-mode-copy")).toBeChecked();
      fireEvent.click(screen.getByTestId("move-radio-mode-move"));
      expect(screen.getByTestId("move-button-move")).toHaveTextContent("Move");
      fireEvent.click(screen.getByTestId("move-button-move"));
      expect(onMove.mock.calls[0]![0]).toEqual({
        kind: "selection",
        destination: { kind: "new-document", label: null },
        mode: "move",
      });
    });

    it("sends defaultMode without drawing the choice when labels.mode is missing", () => {
      const { onMove } = renderDialog({ allowCopy: true, defaultMode: "copy" });
      expect(screen.queryByTestId("move-radio-mode-copy")).toBeNull();
      expect(screen.getByTestId("move-button-move")).toHaveTextContent("Move");
      fireEvent.click(screen.getByTestId("move-button-move"));
      expect(onMove.mock.calls[0]![0]).toHaveProperty("mode", "copy");
    });
  });
});
