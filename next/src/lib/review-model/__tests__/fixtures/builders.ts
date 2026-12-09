import { readReviewDocument } from "../../normalize";
import type { ReviewDocument, ReviewJob } from "../../types";
import { SINGLE_JOB } from "./fixtures";

/** single-job fixture 의 문서와 `job_A`. */
export function singleJob(): { doc: ReviewDocument; job: ReviewJob } {
  const doc = readReviewDocument(SINGLE_JOB);
  return { doc, job: doc.jobs[0]! };
}

/**
 * 그룹 2 개(`grp_1`: `job_G#0` 2p · `grp_2`: `job_G#1` 1p), 보기 1 개의 작은 문서.
 * 테스트 리터럴만 담으므로 `JSON.stringify` 로 만들어도 정밀도 손실이 없다.
 */
export function twoGroupDoc(): ReviewDocument {
  return readReviewDocument(
    JSON.stringify({
      format: "collection-results/11",
      collection_id: "scol_test",
      configs: { cfg_1: { agent_id: null } },
      steps: {
        st_classify: {
          config_id: "cfg_1",
          name: "분류",
          type: "document-classify",
        },
      },
      jobs: [
        {
          id: "job_G",
          file_groups: {
            base_version: 1,
            groups: [
              {
                group_id: "grp_1",
                layout_step_id: "st_classify",
                files: [
                  {
                    file_ref: "job_G#0",
                    file_id: "f0",
                    name: "a.pdf",
                    num_pages: 2,
                  },
                ],
              },
              {
                group_id: "grp_2",
                layout_step_id: "st_classify",
                files: [
                  {
                    file_ref: "job_G#1",
                    file_id: "f1",
                    name: "b.pdf",
                    num_pages: 1,
                  },
                ],
              },
            ],
            excluded_pages: [{ file_ref: "job_G#0", page_ranges: [[2, 2]] }],
            excluded_documents: ["doc_x"],
          },
          output: [
            {
              step_id: "st_classify",
              base_version: 1,
              content: {
                documents: [
                  {
                    document_id: "doc_a",
                    group_id: "grp_1",
                    label: "a",
                    source_files: [
                      { file_ref: "job_G#0", page_ranges: [[1, 1]] },
                    ],
                  },
                  {
                    document_id: "doc_b",
                    group_id: "grp_2",
                    label: "b",
                    source_files: [
                      { file_ref: "job_G#1", page_ranges: [[1, 1]] },
                    ],
                  },
                  {
                    document_id: "doc_x",
                    group_id: "grp_1",
                    label: null,
                    source_files: [
                      { file_ref: "job_G#0", page_ranges: [[1, 1]] },
                    ],
                  },
                ],
              },
            },
          ],
        },
      ],
    }),
  );
}

/**
 * 파일 하나(`job_S#0`, `numPages` 쪽)·그룹 하나·보기 하나에 문서를 `ranges` 대로 둔 작은 문서. 기본은
 * [1,2]·[2,3] 처럼 2 쪽을 함께 가진 두 문서. `classify` 면 그룹의 `layout_step_id` 가 Classify Step
 * (`st_classify`, 페이지 공유 허용), 아니면 `null` 보기(Parse 만 있는 문서 묶음, 한 페이지 = 한 문서).
 * 문서 id 는 `doc_1`.. 이다.
 */
export function sharedPagesDoc(
  options: {
    classify?: boolean;
    numPages?: number;
    ranges?: readonly (readonly [number, number])[];
    excludedDocuments?: readonly string[];
  } = {},
): ReviewDocument {
  const {
    classify = true,
    numPages = 3,
    ranges = [
      [1, 2],
      [2, 3],
    ],
    excludedDocuments = [],
  } = options;
  const stepId = classify ? "st_classify" : null;
  return readReviewDocument(
    JSON.stringify({
      format: "collection-results/11",
      collection_id: "scol_test",
      configs: { cfg_1: { agent_id: null } },
      steps: {
        st_parse: { config_id: "cfg_1", name: "파싱", type: "document-parse" },
        ...(classify
          ? {
              st_classify: {
                config_id: "cfg_1",
                name: "분류",
                type: "document-classify",
              },
            }
          : {}),
      },
      jobs: [
        {
          id: "job_S",
          file_groups: {
            base_version: 1,
            groups: [
              {
                group_id: "grp_1",
                layout_step_id: stepId,
                files: [
                  {
                    file_ref: "job_S#0",
                    file_id: "f0",
                    name: "s.pdf",
                    num_pages: numPages,
                  },
                ],
              },
            ],
            excluded_pages: [],
            excluded_documents: [...excludedDocuments],
          },
          output: [
            {
              step_id: stepId,
              base_version: 1,
              content: {
                documents: ranges.map((range, index) => ({
                  document_id: `doc_${index + 1}`,
                  group_id: "grp_1",
                  label: classify ? `label_${index + 1}` : null,
                  source_files: [
                    { file_ref: "job_S#0", page_ranges: [[...range]] },
                  ],
                })),
              },
            },
          ],
        },
      ],
    }),
  );
}
