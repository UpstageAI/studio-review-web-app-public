// GitHub Pages 데모(정적 export + 서비스 워커 mock)의 공용 설정. README "GitHub Pages 데모" 참고.

/**
 * 데모 데이터셋 옵션(`mock/lib/dataset.mjs` 의 `generateDataset`). Job 3 개라 검수 큐·상태를 볼 수 있다.
 * Job 3(`job_mock_0003`)만 Classify 가 한 장을 두 문서에 함께 넣은 겹침 구조라 페이지 공유 표식·복사
 * 조작을 바로 볼 수 있다. 변경 이력이 있는 Job 1 은 겹침 없이 둔다.
 */
export const DEMO_DATASET_OPTIONS = Object.freeze({ jobs: 3, overlapJob: 3 });

/** 서비스 워커 파일 이름(`out/` 바로 아래, scope = 사이트 base path). */
export const SW_FILE = "mock-sw.js";

/** 서비스 워커 안 mock upstream 의 경로 조각. 주소는 `{scope}{UPSTREAM_SEGMENT}` 이고 네트워크로 나가지 않는다. */
export const UPSTREAM_SEGMENT = "__mock-upstream";
