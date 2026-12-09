import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "@/test/render";
import {
  OrganizerSelectionBar,
  type OrganizerSelectionBarProps,
} from "../organizer-selection-bar";

function renderBar(overrides: Partial<OrganizerSelectionBarProps> = {}) {
  return renderWithIntl(
    <OrganizerSelectionBar
      count={2}
      disabled={false}
      mixedGroups={false}
      canSplit={false}
      error={null}
      onMove={vi.fn()}
      onExclude={vi.fn()}
      onNewDocument={vi.fn()}
      onSplit={vi.fn()}
      onClear={vi.fn()}
      {...overrides}
    />,
  );
}

const toolbar = () => screen.getByTestId("job-review-organizer-selection");
const buttonOf = (id: string) =>
  screen.getByTestId(`job-review-organizer-selection-button-${id}`);

describe("OrganizerSelectionBar", () => {
  it("넣기 버튼이 없으면 지금처럼 줄을 바꿀 수 있고 버튼 글자를 줄이지 않는다", () => {
    renderBar();
    expect(
      screen.queryByTestId("job-review-organizer-selection-button-copy"),
    ).toBeNull();
    expect(toolbar().className).toContain("flex-wrap");
    expect(buttonOf("move")).not.toHaveAttribute("title");
    expect(buttonOf("move").querySelector("span")).toBeNull();
  });

  it("넣기 버튼이 없으면 버튼 글자는 긴 문구 그대로다", () => {
    renderBar();
    expect(
      ["move", "exclude", "new-document", "split"].map(
        id => buttonOf(id).textContent,
      ),
    ).toEqual([
      "다른 문서로 옮기기…",
      "제외",
      "새 문서로 분리…",
      "여기서 나누기",
    ]);
    expect(buttonOf("move")).not.toHaveAttribute("aria-label");
  });

  it("넣기 버튼이 있으면 한 줄로 두고 짧은 글자를 보인다(긴 문구는 접근성 이름·title)", () => {
    renderBar({ onCopy: vi.fn(), mixedGroups: true });
    // 여러 그룹에 걸친 선택이면 옮기기처럼 막힌다.
    expect(buttonOf("copy")).toBeDisabled();
    expect(toolbar().className).toContain("flex-nowrap");
    expect(toolbar().className).not.toContain("flex-wrap");
    const cases = [
      ["move", "옮기기…", "다른 문서로 옮기기…"],
      ["copy", "넣기…", "다른 문서에도 넣기…"],
      ["exclude", "제외", "제외"],
      ["new-document", "분리…", "새 문서로 분리…"],
      ["split", "나누기", "여기서 나누기"],
    ] as const;
    for (const [id, short, full] of cases) {
      const button = buttonOf(id);
      expect(button).toHaveTextContent(short);
      expect(button).toHaveAttribute("title", full);
      expect(button).toHaveAccessibleName(full);
      expect(button.className).toContain("shrink");
    }
    // 선택 해제는 줄이지 않는다.
    expect(buttonOf("clear")).not.toHaveAttribute("title");
    expect(
      screen.getByTestId("job-review-organizer-selection-mixed"),
    ).toHaveAttribute("title");
  });

  it("en: 넣기 버튼이 있으면 장 수도 짧게(`2 selected`), 없으면 지금 문구 그대로", () => {
    const count = () =>
      screen.getByTestId("job-review-organizer-selection-count");
    const { unmount } = renderWithIntl(
      <OrganizerSelectionBar
        count={2}
        disabled={false}
        mixedGroups={false}
        canSplit={false}
        error={null}
        onMove={vi.fn()}
        onCopy={vi.fn()}
        onExclude={vi.fn()}
        onNewDocument={vi.fn()}
        onSplit={vi.fn()}
        onClear={vi.fn()}
      />,
      { locale: "en" },
    );
    expect(count()).toHaveTextContent(/^2 selected$/);
    unmount();
    renderWithIntl(
      <OrganizerSelectionBar
        count={2}
        disabled={false}
        mixedGroups={false}
        canSplit={false}
        error={null}
        onMove={vi.fn()}
        onExclude={vi.fn()}
        onNewDocument={vi.fn()}
        onSplit={vi.fn()}
        onClear={vi.fn()}
      />,
      { locale: "en" },
    );
    expect(count()).toHaveTextContent(/^2 pages selected$/);
  });
});
