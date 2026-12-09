import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import {
  addChange,
  createSession,
  documentsOf,
  readReviewDocument,
  type ChangeDraft,
  type ReviewSession,
} from "@/lib/review-model";
import { renderWithIntl } from "@/test/render";
import { FilmstripOpenContext } from "../filmstrip-open-context";
import {
  JobReviewContext,
  type JobReviewContextValue,
} from "../job-review-context";
import { jobOf } from "../job-review-state";
import { OrganizerContext } from "../organizer-context";
import { ReviewPolicyProvider } from "../review-policy";
import { StructurePanel } from "../structure-panel";
import { reviewContext } from "./review-context-fixture";

// jsdom 에서는 `import.meta.url` 이 파일 경로가 아니라서 모델 fixture 모듈 대신 같은 파일을 직접 읽는다.
// Classify 보기(`st_classify`)가 나눈 문서: doc_1 = a.pdf 1–2, doc_2 = a.pdf 3 + b.pdf 1.
const SINGLE_JOB = readFileSync(
  join(
    process.cwd(),
    "src/lib/review-model/__tests__/fixtures/single-job.json",
  ),
  "utf8",
);

const PREFIX = "job-review-structure-ranges";

/** 구조 패널을 실제 `useStructureActions` 로 그린다. `select(documentId)` 로 선택 문서를 바꾼다. */
function setup() {
  const drafts: ChangeDraft[] = [];
  const { value: base } = reviewContext({ state: {} });
  let selectDocument: (documentId: string) => void = () => {};

  function Harness() {
    const [session, setSession] = useState<ReviewSession>(() =>
      createSession(readReviewDocument(SINGLE_JOB)),
    );
    const [documentId, setDocumentId] = useState("doc_1");
    selectDocument = setDocumentId;
    const job = jobOf(session)!;
    const selected =
      documentsOf(job).find(
        entry => entry.document.document_id === documentId,
      ) ?? null;
    const value: JobReviewContextValue = {
      ...base,
      state: { ...base.state, session },
      job,
      selected,
      dispatch: action => {
        if (action.type !== "APPLY") return;
        drafts.push(action.draft);
        setSession(current => {
          const outcome = addChange(current, action.draft);
          if (!outcome.ok) throw new Error(outcome.reason);
          return outcome.session;
        });
      },
    };
    return (
      <ReviewPolicyProvider>
        <FilmstripOpenContext.Provider value={[true, () => {}]}>
          <OrganizerContext.Provider
            value={{
              open: false,
              size: "m",
              setOpen: () => {},
              setSize: () => {},
              panelId: "organizer-panel",
              toggleId: "organizer-toggle",
            }}
          >
            <JobReviewContext.Provider value={value}>
              <StructurePanel />
            </JobReviewContext.Provider>
          </OrganizerContext.Provider>
        </FilmstripOpenContext.Provider>
      </ReviewPolicyProvider>
    );
  }

  renderWithIntl(<Harness />);
  const select = (documentId: string) =>
    act(() => {
      selectDocument(documentId);
    });
  return { drafts, select };
}

const rangeInput = () =>
  screen.getByTestId(`${PREFIX}-input-range`) as HTMLInputElement;
const radio = (choice: "move" | "share") =>
  screen.getByTestId(`${PREFIX}-overlap-radio-${choice}`) as HTMLInputElement;

async function commitRange(text: string) {
  await userEvent.clear(rangeInput());
  await userEvent.type(rangeInput(), `${text}{Enter}`);
}

describe("StructurePanel 범위 입력의 옮기기 / 함께 두기", () => {
  it("다른 문서의 페이지를 가져오는 범위면 옮기기가 고른 상태로 묻고, 적용 전에는 보내지 않는다", async () => {
    const { drafts } = setup();
    await commitRange("1-3");
    expect(radio("move").checked).toBe(true);
    expect(radio("share").checked).toBe(false);
    expect(drafts).toEqual([]);
  });

  it("함께 두기를 고른 채 다른 문서로 옮겨 묻기가 버려지면, 다음 묻기는 다시 옮기기로 시작한다", async () => {
    const { drafts, select } = setup();
    await commitRange("1-3");
    await userEvent.click(radio("share"));
    expect(radio("share").checked).toBe(true);

    select("doc_2");
    expect(screen.queryByTestId(`${PREFIX}-overlap`)).toBeNull();
    select("doc_1");
    await commitRange("1-3");

    expect(radio("move").checked).toBe(true);
    expect(radio("share").checked).toBe(false);
    expect(drafts).toEqual([]);
  });
});
