import { describe, expect, it } from "vitest";

import {
  addDocument,
  copyPages,
  excludeDocument,
  excludePages,
  mergeDocuments,
  movePages,
  previewPageTake,
  restoreDocument,
  restorePages,
  setLabel,
  setPageRanges,
  splitDocument,
  type EditResult,
} from "../edits";
import { findDocument, findLayout } from "../layout";
import { readReviewDocument } from "../normalize";
import { flattenPages, flattenSources, pageKey } from "../pages";
import type { PageRef, ReviewJob, SourceRange } from "../types";
import { validateStructure } from "../validate";
import { sharedPagesDoc, singleJob, twoGroupDoc } from "./fixtures/builders";
import { MULTI_LAYOUT, NO_LOOKUPS } from "./fixtures/fixtures";

const S = "st_classify";
const NEW_ID = "review-doc-new";
const p = (file: 0 | 1, page: number, job = "job_A"): PageRef => ({
  file_ref: `${job}#${file}`,
  page,
});
const src = (fileRef: string, ...ranges: [number, number][]): SourceRange => ({
  file_ref: fileRef,
  page_ranges: ranges,
});

function ok(result: EditResult): ReviewJob {
  if (!result.ok) throw new Error(`expected ok, got ${result.reason}`);
  return result.job;
}

function pagesOf(job: ReviewJob, documentId: string): string[] {
  const document = findDocument(job, S, documentId);
  return document ? flattenPages(document).map(pageKey) : [];
}

function documentIds(job: ReviewJob): string[] {
  return findLayout(job, S)!.content.documents.map(d => d.document_id);
}

/** 편집 연산을 거치지 않고 문서의 `source_files` 를 바꾼다(서버 결과부터 겹친 상태 등). */
function withSources(
  job: ReviewJob,
  documentId: string,
  sources: SourceRange[],
): ReviewJob {
  const layout = findLayout(job, S)!;
  const documents = layout.content.documents.map(document =>
    document.document_id === documentId
      ? { ...document, source_files: sources }
      : document,
  );
  return {
    ...job,
    output: job.output.map(item =>
      item === layout
        ? { ...layout, content: { ...layout.content, documents } }
        : item,
    ),
  };
}

const multiJob = () => readReviewDocument(MULTI_LAYOUT).jobs[0]!;

describe("setPageRanges (B5)", () => {
  const { job } = singleJob();

  it("source_files 를 입력 순서 그대로(압축·정렬 없이) 바꾼다", () => {
    const next = ok(
      setPageRanges(job, S, "doc_2", [
        src("job_A#1", [1, 1]),
        src("job_A#0", [3, 3], [2, 2]),
      ]),
    );
    expect(findDocument(next, S, "doc_2")!.source_files).toEqual([
      { file_ref: "job_A#1", page_ranges: [[1, 1]] },
      {
        file_ref: "job_A#0",
        page_ranges: [
          [3, 3],
          [2, 2],
        ],
      },
    ]);
    expect(pagesOf(next, "doc_2")).toEqual([
      "job_A#1:1",
      "job_A#0:3",
      "job_A#0:2",
    ]);
    // 새로 넣은 job_A#0:2 는 doc_1 에서 옮겨 온다
    expect(pagesOf(next, "doc_1")).toEqual(["job_A#0:1"]);
    // 입력은 불변, 걸리지 않은 문서는 공유
    expect(pagesOf(job, "doc_2")).toEqual(["job_A#0:3", "job_A#1:1"]);
    expect(findDocument(next, S, "doc_3")).toBe(findDocument(job, S, "doc_3"));
  });

  it("다른 문서의 페이지는 옮겨 오고, num_pages 초과는 validateStructure 가 보인다", () => {
    const next = ok(setPageRanges(job, S, "doc_3", [src("job_A#1", [1, 5])]));
    expect(pagesOf(next, "doc_2")).toEqual(["job_A#0:3"]);
    expect(validateStructure(next).map(issue => issue.code)).toEqual([
      "page_out_of_range",
    ]);
  });

  it("다른 문서 페이지를 넣으면 그 문서에서 빠지고 나머지 순서는 유지된다", () => {
    const next = ok(
      setPageRanges(job, S, "doc_3", [
        src("job_A#1", [2, 2]),
        src("job_A#0", [2, 2]),
      ]),
    );
    expect(pagesOf(next, "doc_3")).toEqual(["job_A#1:2", "job_A#0:2"]);
    expect(pagesOf(next, "doc_1")).toEqual(["job_A#0:1"]);
    expect(findDocument(next, S, "doc_2")).toBe(findDocument(job, S, "doc_2"));
    expect(next.file_groups).toBe(job.file_groups);
    expect(validateStructure(next)).toEqual([]);
  });

  it("원 문서가 비면 지우고 excluded_documents 에서도 뺀다", () => {
    const excluded = ok(excludeDocument(job, "doc_3"));
    const next = ok(
      setPageRanges(excluded, S, "doc_2", [
        src("job_A#0", [3, 3]),
        src("job_A#1", [1, 2]),
      ]),
    );
    expect(documentIds(next)).toEqual(["doc_1", "doc_2"]);
    expect(next.file_groups!.excluded_documents).toEqual([]);
    expect(validateStructure(next)).toEqual([]);
  });

  it("제외 페이지를 넣으면 excluded_pages 에서 빠진다", () => {
    const withExcluded = ok(excludePages(job, S, "doc_1", [p(0, 2)]));
    expect(withExcluded.file_groups!.excluded_pages).toEqual([
      src("job_A#0", [2, 2]),
    ]);
    const next = ok(
      setPageRanges(withExcluded, S, "doc_3", [
        src("job_A#1", [2, 2]),
        src("job_A#0", [2, 2]),
      ]),
    );
    expect(next.file_groups!.excluded_pages).toEqual([]);
    expect(pagesOf(next, "doc_1")).toEqual(["job_A#0:1"]);
    expect(validateStructure(next)).toEqual([]);
  });

  it("이 문서에 원래 있던 페이지의 겹침은 건드리지 않는다", () => {
    // doc_3 이 처음부터 doc_2 의 job_A#1:1 과 겹쳐 있는 상태
    const overlapping = withSources(job, "doc_3", [src("job_A#1", [1, 2])]);
    const next = ok(
      setPageRanges(overlapping, S, "doc_3", [
        src("job_A#1", [1, 2]),
        src("job_A#0", [1, 1]),
      ]),
    );
    expect(pagesOf(next, "doc_2")).toEqual(["job_A#0:3", "job_A#1:1"]);
    expect(pagesOf(next, "doc_1")).toEqual(["job_A#0:2"]);
    expect(validateStructure(next).map(issue => issue.code)).toEqual([
      "duplicate_review_page",
    ]);
  });

  it.each<[string, SourceRange[]]>([
    ["빈 목록", []],
    ["범위 없는 파일", [src("job_A#0")]],
    ["역순", [src("job_A#0", [3, 1])]],
    ["0 페이지", [src("job_A#0", [0, 1])]],
    ["정수 아님", [src("job_A#0", [1.5, 2])]],
    ["MAX_PAGE_NUMBER 초과", [src("job_A#0", [1, 10_001])]],
    ["다른 그룹·없는 파일", [src("job_Z#0", [1, 1])]],
  ])("%s → invalid_page_ranges", (_name, sources) => {
    expect(setPageRanges(job, S, "doc_1", sources)).toEqual({
      ok: false,
      reason: "invalid_page_ranges",
    });
  });

  it("문서 페이지 상한을 넘으면 invalid_page_ranges", () => {
    expect(
      setPageRanges(job, S, "doc_1", [
        src("job_A#0", [1, 6_000]),
        src("job_A#1", [1, 6_000]),
      ]),
    ).toEqual({ ok: false, reason: "invalid_page_ranges" });
  });

  it("자기 그룹이 아닌 파일은 invalid_page_ranges", () => {
    const job2 = twoGroupDoc().jobs[0]!;
    expect(setPageRanges(job2, S, "doc_a", [src("job_G#1", [1, 1])])).toEqual({
      ok: false,
      reason: "invalid_page_ranges",
    });
  });

  it("없는 문서·멀티 layout", () => {
    expect(setPageRanges(job, S, "nope", [src("job_A#0", [1, 1])])).toEqual({
      ok: false,
      reason: "document_missing",
    });
    expect(
      setPageRanges(multiJob(), S, "doc_1", [src("job_A#0", [1, 1])]),
    ).toEqual({ ok: false, reason: "multi_layout_unsupported" });
  });
});

describe("addDocument (B7)", () => {
  const { job } = singleJob();

  it("그룹·라벨·범위로 새 문서를 index 에 넣는다", () => {
    const next = ok(
      addDocument(job, S, NEW_ID, "grp_1", "memo", [src("job_A#1", [2, 2])], 1),
    );
    // job_A#1:2 를 doc_3 에서 옮겨 와 doc_3 은 비어 지워진다
    expect(documentIds(next)).toEqual(["doc_1", NEW_ID, "doc_2"]);
    expect(findDocument(next, S, NEW_ID)).toEqual({
      document_id: NEW_ID,
      group_id: "grp_1",
      label: "memo",
      source_files: [{ file_ref: "job_A#1", page_ranges: [[2, 2]] }],
    });
    const atEnd = ok(
      addDocument(job, S, NEW_ID, "grp_1", null, [src("job_A#1", [2, 2])], 99),
    );
    expect(documentIds(atEnd)).toEqual(["doc_1", "doc_2", NEW_ID]);
    expect(validateStructure(next)).toEqual([]);
  });

  it("다른 문서 페이지로 만들면 원 문서에서 빠지고 index 는 빼기 전 기준이다", () => {
    // doc_2 바로 뒤(index 2)에 넣는다. doc_1 은 비어 지워져도 새 문서는 doc_2 뒤에 남는다
    const next = ok(
      addDocument(job, S, NEW_ID, "grp_1", null, [src("job_A#0", [1, 2])], 2),
    );
    expect(documentIds(next)).toEqual(["doc_2", NEW_ID, "doc_3"]);
    expect(pagesOf(next, NEW_ID)).toEqual(["job_A#0:1", "job_A#0:2"]);
    expect(validateStructure(next)).toEqual([]);

    const partial = ok(
      addDocument(job, S, NEW_ID, "grp_1", null, [src("job_A#0", [3, 3])], 3),
    );
    expect(pagesOf(partial, "doc_2")).toEqual(["job_A#1:1"]);
    expect(findDocument(partial, S, "doc_1")).toBe(
      findDocument(job, S, "doc_1"),
    );
  });

  it("빠진 페이지로 새 문서를 만들면 page_missing 이 사라진다", () => {
    const shrunk = ok(setPageRanges(job, S, "doc_2", [src("job_A#0", [3, 3])]));
    expect(validateStructure(shrunk).map(issue => issue.code)).toEqual([
      "page_missing",
    ]);
    const added = ok(
      addDocument(
        shrunk,
        S,
        NEW_ID,
        "grp_1",
        null,
        [src("job_A#1", [1, 1])],
        2,
      ),
    );
    expect(validateStructure(added)).toEqual([]);
  });

  it("잘못된 id·중복 id·없는 그룹·잘못된 범위·음수 index", () => {
    const one = [src("job_A#1", [2, 2])];
    expect(addDocument(job, S, "bad id", "grp_1", null, one, 0)).toEqual({
      ok: false,
      reason: "invalid_document_id",
    });
    expect(addDocument(job, S, "doc_1", "grp_1", null, one, 0)).toEqual({
      ok: false,
      reason: "invalid_document_id",
    });
    expect(addDocument(job, S, NEW_ID, "grp_9", null, one, 0)).toEqual({
      ok: false,
      reason: "target_missing",
    });
    expect(addDocument(job, S, NEW_ID, "grp_1", null, [], 0)).toEqual({
      ok: false,
      reason: "invalid_page_ranges",
    });
    expect(addDocument(job, S, NEW_ID, "grp_1", null, one, -1)).toEqual({
      ok: false,
      reason: "index_out_of_range",
    });
  });
});

describe("excludeDocument·restoreDocument (B9)", () => {
  const { job } = singleJob();

  it("excluded_documents 에 넣고 documents[] 는 그대로 둔다", () => {
    const next = ok(excludeDocument(job, "doc_3"));
    expect(next.file_groups!.excluded_documents).toEqual(["doc_3"]);
    expect(documentIds(next)).toEqual(["doc_1", "doc_2", "doc_3"]);
    expect(next.output).toBe(job.output);
    expect(job.file_groups!.excluded_documents).toEqual([]);
  });

  it("제외 문서의 페이지는 빠짐이 아니고, 다른 문서와 겹쳐도 된다", () => {
    const excluded = ok(excludeDocument(job, "doc_3"));
    expect(validateStructure(excluded)).toEqual([]);
    const overlapping = withSources(excluded, "doc_3", [
      src("job_A#1", [1, 2]),
    ]);
    expect(validateStructure(overlapping)).toEqual([]);
    const restored = ok(restoreDocument(overlapping, "doc_3"));
    expect(validateStructure(restored).map(issue => issue.code)).toEqual([
      "duplicate_review_page",
    ]);
  });

  it("이미 제외·없는 문서·제외 안 된 문서 복귀", () => {
    const job2 = twoGroupDoc().jobs[0]!;
    expect(excludeDocument(job2, "doc_x")).toEqual({
      ok: false,
      reason: "already_excluded",
    });
    expect(excludeDocument(job, "nope")).toEqual({
      ok: false,
      reason: "document_missing",
    });
    expect(restoreDocument(job, "doc_1")).toEqual({
      ok: false,
      reason: "target_missing",
    });
    expect(
      ok(restoreDocument(job2, "doc_x")).file_groups!.excluded_documents,
    ).toEqual([]);
  });

  it("멀티 layout·file_groups 없는 Job 은 막는다", () => {
    expect(excludeDocument(multiJob(), "doc_1")).toEqual({
      ok: false,
      reason: "multi_layout_unsupported",
    });
    const noGroups = readReviewDocument(NO_LOOKUPS).jobs[1]!;
    expect(excludeDocument(noGroups, "doc_1")).toEqual({
      ok: false,
      reason: "target_missing",
    });
  });
});

describe("restorePages — 새 문서 대상", () => {
  it("제외 페이지로 afterDocumentId 뒤에 새 문서(페이지의 그룹, 라벨 없음)를 만든다", () => {
    const job2 = twoGroupDoc().jobs[0]!;
    const next = ok(
      restorePages(job2, S, [p(0, 2, "job_G")], {
        newDocumentId: NEW_ID,
        afterDocumentId: "doc_a",
      }),
    );
    expect(documentIds(next)).toEqual(["doc_a", NEW_ID, "doc_b", "doc_x"]);
    expect(findDocument(next, S, NEW_ID)).toEqual({
      document_id: NEW_ID,
      group_id: "grp_1",
      label: null,
      source_files: [{ file_ref: "job_G#0", page_ranges: [[2, 2]] }],
    });
    expect(next.file_groups!.excluded_pages).toEqual([]);
  });

  it("to.label 이 있으면 새 문서 라벨이 그 라벨", () => {
    const job2 = twoGroupDoc().jobs[0]!;
    const next = ok(
      restorePages(job2, S, [p(0, 2, "job_G")], {
        newDocumentId: NEW_ID,
        afterDocumentId: "doc_a",
        label: "B",
      }),
    );
    expect(findDocument(next, S, NEW_ID)!.label).toBe("B");
  });

  it("없는 기준 문서·중복 id·제외 안 된 페이지", () => {
    const job2 = twoGroupDoc().jobs[0]!;
    expect(
      restorePages(job2, S, [p(0, 2, "job_G")], {
        newDocumentId: NEW_ID,
        afterDocumentId: "nope",
      }),
    ).toEqual({ ok: false, reason: "target_missing" });
    expect(
      restorePages(job2, S, [p(0, 2, "job_G")], {
        newDocumentId: "doc_b",
        afterDocumentId: "doc_a",
      }),
    ).toEqual({ ok: false, reason: "invalid_document_id" });
    expect(
      restorePages(job2, S, [p(0, 1, "job_G")], {
        newDocumentId: NEW_ID,
        afterDocumentId: "doc_a",
      }),
    ).toEqual({ ok: false, reason: "page_not_in_document" });
  });

  it("두 그룹에 걸친 페이지는 group_mismatch", () => {
    const job2 = twoGroupDoc().jobs[0]!;
    // job_G#1:1 도 제외해 두 그룹의 페이지가 excluded_pages 에 있게 한다
    const both = ok(excludePages(job2, S, "doc_b", [p(1, 1, "job_G")]));
    expect(
      restorePages(both, S, [p(0, 2, "job_G"), p(1, 1, "job_G")], {
        newDocumentId: NEW_ID,
        afterDocumentId: "doc_a",
      }),
    ).toEqual({ ok: false, reason: "group_mismatch" });
  });
});

describe("splitDocument — 제외 문서", () => {
  const { job } = singleJob();

  it("제외 문서를 나누면 새 문서도 excluded_documents 에 들어간다", () => {
    const excluded = ok(excludeDocument(job, "doc_1"));
    const next = ok(splitDocument(excluded, S, "doc_1", p(0, 1), NEW_ID));
    expect(documentIds(next)).toEqual(["doc_1", NEW_ID, "doc_2", "doc_3"]);
    expect(next.file_groups!.excluded_documents).toEqual(["doc_1", NEW_ID]);
    expect(pagesOf(next, NEW_ID)).toEqual([pageKey(p(0, 2))]);
    expect(validateStructure(next)).toEqual([]);
    expect(excluded.file_groups!.excluded_documents).toEqual(["doc_1"]);
  });

  it("활성 문서를 나누면 excluded_documents 는 그대로(같은 객체)", () => {
    const next = ok(splitDocument(job, S, "doc_1", p(0, 1), NEW_ID));
    expect(next.file_groups).toBe(job.file_groups);
    expect(next.file_groups!.excluded_documents).toEqual([]);
  });

  it("제외 문서에서 페이지를 옮겨 만든 새 문서는 활성", () => {
    const excluded = ok(excludeDocument(job, "doc_1"));
    const next = ok(
      movePages(excluded, S, "doc_1", [p(0, 2)], {
        newDocumentId: NEW_ID,
        afterDocumentId: "doc_1",
      }),
    );
    expect(next.file_groups!.excluded_documents).toEqual(["doc_1"]);
  });
});

describe("setLabel — 빈 라벨", () => {
  const { job } = singleJob();

  it.each([[""], ["  "], ["\t\n"]])("%j 는 라벨 없음(null)", label => {
    const next = ok(setLabel(job, S, "doc_1", label));
    expect(findDocument(next, S, "doc_1")!.label).toBeNull();
  });

  it("앞뒤 공백이 있는 라벨은 그대로", () => {
    const next = ok(setLabel(job, S, "doc_1", " memo "));
    expect(findDocument(next, S, "doc_1")!.label).toBe(" memo ");
  });
});

// ---------------------------------------------------------------------------
// 페이지 공유 — 복사·함께 두기와 공유 페이지의 옮기기·제외·되돌리기·합치기
// ---------------------------------------------------------------------------

describe("페이지 공유 편집", () => {
  const sp = (page: number): PageRef => ({ file_ref: "job_S#0", page });
  const sSrc = (...ranges: [number, number][]): SourceRange[] => [
    { file_ref: "job_S#0", page_ranges: ranges },
  ];
  /** 겹침 없는 Classify Job: doc_1=[1], doc_2=[2], doc_3=[3]. */
  const plain = (classify = true) =>
    sharedPagesDoc({
      classify,
      ranges: [
        [1, 1],
        [2, 2],
        [3, 3],
      ],
    });
  /** 기계 결과부터 2 쪽을 doc_1·doc_2 가 함께 가진 Classify Job: doc_1=[1,2], doc_2=[2], doc_3=[3]. */
  const shared = () =>
    sharedPagesDoc({
      ranges: [
        [1, 2],
        [2, 2],
        [3, 3],
      ],
    });
  const docPages = (job: ReviewJob, documentId: string): number[] => {
    const document = findDocument(job, S, documentId);
    return document ? flattenPages(document).map(page => page.page) : [];
  };
  const excludedOf = (job: ReviewJob): number[] =>
    flattenSources(job.file_groups!.excluded_pages).map(page => page.page);
  const ids = (job: ReviewJob): string[] =>
    findLayout(job, S)!.content.documents.map(d => d.document_id);

  describe("copyPages", () => {
    it("원본에 두고 대상 문서의 index 에 넣는다 — 공유가 검증 오류가 아니다", () => {
      const doc = plain();
      const next = ok(
        copyPages(
          doc.jobs[0]!,
          S,
          "doc_1",
          [sp(1)],
          { documentId: "doc_3", index: 0 },
          true,
        ),
      );
      expect(docPages(next, "doc_1")).toEqual([1]);
      expect(docPages(next, "doc_3")).toEqual([1, 3]);
      expect(validateStructure(next, doc)).toEqual([]);
    });

    it("새 문서 대상: 원본 뒤에 원본 라벨(또는 to.label)로 만든다", () => {
      const job = plain().jobs[0]!;
      const next = ok(
        copyPages(
          job,
          S,
          "doc_2",
          [sp(2)],
          { newDocumentId: NEW_ID, afterDocumentId: "doc_2" },
          true,
        ),
      );
      expect(ids(next)).toEqual(["doc_1", "doc_2", NEW_ID, "doc_3"]);
      expect(docPages(next, "doc_2")).toEqual([2]);
      expect(docPages(next, NEW_ID)).toEqual([2]);
      expect(findDocument(next, S, NEW_ID)!.label).toBe("label_2");
      const labeled = ok(
        copyPages(
          job,
          S,
          "doc_2",
          [sp(2)],
          { newDocumentId: NEW_ID, afterDocumentId: "doc_3", label: null },
          true,
        ),
      );
      expect(ids(labeled)).toEqual(["doc_1", "doc_2", "doc_3", NEW_ID]);
      expect(findDocument(labeled, S, NEW_ID)!.label).toBeNull();
    });

    it("공유를 허용하지 않으면 shared_pages_not_allowed", () => {
      const job = plain(false).jobs[0]!;
      expect(
        copyPages(
          job,
          null,
          "doc_1",
          [sp(1)],
          { documentId: "doc_2", index: 0 },
          false,
        ),
      ).toEqual({ ok: false, reason: "shared_pages_not_allowed" });
    });

    it("같은 문서·대상이 이미 가진 페이지는 page_already_in_target", () => {
      const job = shared().jobs[0]!;
      expect(
        copyPages(
          job,
          S,
          "doc_1",
          [sp(1)],
          { documentId: "doc_1", index: 0 },
          true,
        ),
      ).toEqual({ ok: false, reason: "page_already_in_target" });
      expect(
        copyPages(
          job,
          S,
          "doc_1",
          [sp(1), sp(2)],
          { documentId: "doc_2", index: 0 },
          true,
        ),
      ).toEqual({ ok: false, reason: "page_already_in_target" });
    });

    it("다른 그룹으로는 group_mismatch, 원본에 없는 페이지는 page_not_in_document", () => {
      const job = twoGroupDoc().jobs[0]!;
      expect(
        copyPages(
          job,
          S,
          "doc_a",
          [p(0, 1, "job_G")],
          { documentId: "doc_b", index: 0 },
          true,
        ),
      ).toEqual({ ok: false, reason: "group_mismatch" });
      expect(
        copyPages(
          plain().jobs[0]!,
          S,
          "doc_1",
          [sp(2)],
          { documentId: "doc_3", index: 0 },
          true,
        ),
      ).toEqual({ ok: false, reason: "page_not_in_document" });
    });
  });

  it("movePages: 대상이 이미 가진 페이지면 page_already_in_target, 새 문서·안 가진 문서는 그대로 옮긴다", () => {
    const job = shared().jobs[0]!;
    expect(
      movePages(job, S, "doc_1", [sp(2)], { documentId: "doc_2", index: 0 }),
    ).toEqual({ ok: false, reason: "page_already_in_target" });
    const moved = ok(
      movePages(job, S, "doc_1", [sp(2)], { documentId: "doc_3", index: 0 }),
    );
    expect(docPages(moved, "doc_1")).toEqual([1]);
    expect(docPages(moved, "doc_2")).toEqual([2]);
    expect(docPages(moved, "doc_3")).toEqual([2, 3]);
    const created = ok(
      movePages(job, S, "doc_1", [sp(2)], {
        newDocumentId: NEW_ID,
        afterDocumentId: "doc_1",
      }),
    );
    expect(docPages(created, NEW_ID)).toEqual([2]);
    expect(docPages(created, "doc_2")).toEqual([2]);
  });

  it("excludePages: 다른 문서도 가진 페이지는 그 문서에서만 빼고, 마지막 문서에서 빼면 제외 목록으로 간다", () => {
    const doc = shared();
    const first = ok(excludePages(doc.jobs[0]!, S, "doc_2", [sp(2)]));
    expect(ids(first)).toEqual(["doc_1", "doc_3"]);
    expect(docPages(first, "doc_1")).toEqual([1, 2]);
    expect(excludedOf(first)).toEqual([]);
    const last = ok(excludePages(first, S, "doc_1", [sp(2)]));
    expect(docPages(last, "doc_1")).toEqual([1]);
    expect(excludedOf(last)).toEqual([2]);
    expect(validateStructure(last, doc)).toEqual([]);
  });

  it("excludePages: 함께 가진 문서가 제외 문서면 지금처럼 제외 목록으로 간다", () => {
    const doc = sharedPagesDoc({
      ranges: [
        [1, 2],
        [2, 2],
        [3, 3],
      ],
      excludedDocuments: ["doc_2"],
    });
    const next = ok(excludePages(doc.jobs[0]!, S, "doc_1", [sp(2)]));
    expect(docPages(next, "doc_1")).toEqual([1]);
    expect(excludedOf(next)).toEqual([2]);
  });

  it("restorePages: 대상 문서가 이미 가진 페이지면 page_already_in_target", () => {
    const base = ok(excludePages(plain().jobs[0]!, S, "doc_1", [sp(1)]));
    // 편집 연산을 거치지 않고 doc_2 가 제외한 1 쪽도 갖게 만든다(오류 상태).
    const overlapped = withSources(base, "doc_2", sSrc([1, 2]));
    expect(
      restorePages(overlapped, S, [sp(1)], { documentId: "doc_2", index: 0 }),
    ).toEqual({ ok: false, reason: "page_already_in_target" });
    const restored = ok(
      restorePages(overlapped, S, [sp(1)], { documentId: "doc_3", index: 0 }),
    );
    expect(docPages(restored, "doc_3")).toEqual([1, 3]);
  });

  it("mergeDocuments: 두 문서가 함께 가진 페이지는 한 번만 둔다(into 의 자리)", () => {
    const job = shared().jobs[0]!;
    const next = ok(mergeDocuments(job, S, "doc_2", "doc_1"));
    expect(ids(next)).toEqual(["doc_2", "doc_3"]);
    expect(docPages(next, "doc_2")).toEqual([2, 1]);
  });

  describe("overlap: share", () => {
    it("setPageRanges: 다른 문서에서 빼지 않고 제외 목록에서만 빼 온다", () => {
      const doc = plain();
      const withExcluded = ok(excludePages(doc.jobs[0]!, S, "doc_3", [sp(3)]));
      const next = ok(
        setPageRanges(withExcluded, S, "doc_1", sSrc([1, 3]), "share", true),
      );
      expect(docPages(next, "doc_1")).toEqual([1, 2, 3]);
      expect(docPages(next, "doc_2")).toEqual([2]);
      expect(excludedOf(next)).toEqual([]);
      expect(validateStructure(next, doc)).toEqual([]);
      // 기본(옮기기)은 지금처럼 다른 문서에서 빼 온다.
      const moved = ok(setPageRanges(withExcluded, S, "doc_1", sSrc([1, 3])));
      expect(ids(moved)).toEqual(["doc_1"]);
    });

    it("addDocument: 다른 문서에 그대로 두고 새 문서에도 넣는다", () => {
      const job = plain().jobs[0]!;
      const next = ok(
        addDocument(
          job,
          S,
          NEW_ID,
          "grp_1",
          null,
          sSrc([2, 3]),
          3,
          "share",
          true,
        ),
      );
      expect(ids(next)).toEqual(["doc_1", "doc_2", "doc_3", NEW_ID]);
      expect(docPages(next, NEW_ID)).toEqual([2, 3]);
      expect(docPages(next, "doc_2")).toEqual([2]);
      expect(docPages(next, "doc_3")).toEqual([3]);
    });

    it("공유를 허용하지 않으면 shared_pages_not_allowed, 옮기기는 지금과 같다", () => {
      const job = plain(false).jobs[0]!;
      expect(
        setPageRanges(job, null, "doc_1", sSrc([1, 2]), "share", false),
      ).toEqual({ ok: false, reason: "shared_pages_not_allowed" });
      expect(
        addDocument(job, null, NEW_ID, "grp_1", null, sSrc([2, 2]), 0, "share"),
      ).toEqual({ ok: false, reason: "shared_pages_not_allowed" });
      const moved = ok(setPageRanges(job, null, "doc_1", sSrc([1, 2])));
      const layout = findLayout(moved, null)!;
      expect(layout.content.documents.map(d => d.document_id)).toEqual([
        "doc_1",
        "doc_3",
      ]);
    });

    it("previewPageTake: share 면 다른 문서에서 가져오지 않고 제외 목록만 센다", () => {
      const withExcluded = ok(
        excludePages(plain().jobs[0]!, S, "doc_3", [sp(3)]),
      );
      expect(
        previewPageTake(withExcluded, S, "doc_1", sSrc([1, 3]), "share"),
      ).toEqual({ taken: [], removed: [], fromExcluded: 1 });
      expect(previewPageTake(withExcluded, S, "doc_1", sSrc([1, 3]))).toEqual({
        taken: [{ documentId: "doc_2", count: 1 }],
        removed: ["doc_2"],
        fromExcluded: 1,
      });
    });
  });
});
