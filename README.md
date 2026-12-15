# 살구 이사 견적 신청 고도화

[모바일 데모](https://saalgu-moving-quote-demo.forwarm5891-98b.workers.dev) · [접수 보관함](https://saalgu-moving-quote-demo.forwarm5891-98b.workers.dev/archive) · [기능별 구현과 검증](docs/FEATURE_TRACEABILITY.md)

운영 살구와 분리한 과제용 데모입니다. 견적 신청은 임시 저장소에만 기록합니다. 실제 예약·결제·문자 인증은 진행하지 않습니다. 예시 주소와 가상 연락처를 사용해 주세요.

## 고객이 멈출 수 있는 지점

| 구간 | 직접 확인한 불편 | 데모의 선택 |
|---|---|---|
| 이사 정보 | 답변 뒤 화면이 움직여 다음 질문을 찾기 어려움 | 현재 질문을 위에 두고, 출발지와 도착지별 조건·경로 확인 |
| 짐 정보 | 품목을 고른 뒤 규격과 수량을 다시 입력 | 22개 기본 품목의 질문을 정리해 목록에서 수량 조절 또는 한 창에서 규격별 등록 |
| 이사 일정 | 보관 시작과 종료 날짜 혼동 | 출발·도착 일시와 보관 기간을 함께 검토 |
| 견적 신청 | 추가 작업 수정 중 여러 창이 겹쳐 입력 차단 | 요약에서 해당 항목만 열어 수정, 취소 시 원래 답 보존 |

신청자는 테스트 계정으로 고정했습니다. 이사 당일 연락할 사람이 다르면 별도 연락처를 입력할 수 있습니다. 카카오에서 조회한 차량 경로는 이동 거리와 예상 시간 확인에 사용합니다. 견적 금액은 예시입니다.

## 코드 구성

| 기능 | 구현 | 확인할 동작 |
|---|---|---|
| 질문 진행 | [app.mjs](public/app.mjs), [steps.mjs](public/quote/steps.mjs), [navigation.mjs](public/quote/navigation.mjs) | 이사 유형별 질문 분기와 이전 단계 복귀 |
| 입력과 편집 | [inputs.mjs](public/quote/inputs.mjs), [actions](public/quote/actions), [focus.mjs](public/quote/focus.mjs) | 선택 직후 포커스 이동, 수정 취소, 주소 검색 후 복귀 |
| 짐과 수량 | [inventory-editor.mjs](public/quote/inventory-editor.mjs), [inventory-state.mjs](public/inventory-state.mjs) | 수량 0, 미응답과 없음, 폐기 후 복원 |
| 일정과 금액 | [calendar.mjs](public/quote/calendar.mjs), [domain.mjs](public/domain.mjs) | 보관 기간과 출발일별 예시 견적 |
| 초안과 접수 | [draft.mjs](public/quote/draft.mjs), [application.mjs](public/application.mjs), [worker.mjs](worker.mjs) | 다른 탭의 초안 보호, 응답 지연 후 재시도, 중복 저장 방지 |
| 보관함과 사진 | [archive.mjs](archive.mjs), [photos.mjs](photos.mjs) | 조회 권한별 표시 범위, 첨부 파일 검증 |

[session.mjs](public/quote/session.mjs)는 현재 질문과 편집 상태를 관리합니다. 항목을 수정할 때는 사본에 입력하고 적용 시 원본을 갱신합니다. [flow.mjs](public/quote/flow.mjs)가 화면을 구성하고 [validation.mjs](public/quote/validation.mjs)가 각 단계에서 진행할 수 있는지 검사합니다. [스타일시트](public/styles)는 [index.html](public/index.html)에 선언된 순서대로 적용됩니다.

브라우저와 서버가 같은 검증 규칙을 사용합니다. 접수 시 서버에서 금액과 상담 확인 항목을 다시 계산합니다. 응답을 받지 못해 같은 내용을 재전송하면 신청 ID와 수정 횟수로 기존 접수 건을 찾습니다. 같은 키에 다른 내용이 들어오면 409를 반환합니다.

## 운영 시 이탈 확인 방법

실제 서비스에서는 PostHog로 신청 시작, 단계별 진입과 완료, 접수 성공을 기록합니다. 같은 신청을 여러 번 수정해도 한 건으로 세고, 개편 전후에 같은 기간을 두고 비교합니다.

- 전체 신청 완료율 = 접수 성공 건수 ÷ 신청 시작 건수
- 단계별 이탈률 = 해당 단계에 들어와 완료하지 않은 건수 ÷ 해당 단계 진입 건수

짐 입력과 최종 수정에서 이탈이 줄었는지 먼저 봅니다. 최종 수정은 수정을 시작한 신청만 집계합니다. 데모에는 분석 도구를 연결하지 않았습니다.

## 실행

Node.js 22.13 이상에서 실행합니다.

```sh
npm ci
npm start
```

[로컬 신청](http://127.0.0.1:3000) · [로컬 보관함](http://127.0.0.1:3000/archive)

- 작성 중인 초안은 브라우저에 유지합니다. 접수 완료 건은 로컬 SQLite 또는 배포 환경의 Cloudflare D1에 저장합니다.
- 보관함은 서버에 접수한 전체 내역을 조회합니다. 데모 보관함에서는 누구나 첨부 사진을 열고 확대할 수 있습니다. 사진에 개인정보가 포함되지 않도록 주의해 주세요. 전체 접수번호와 직접 입력한 품목명은 접수한 브라우저 또는 관리자에게만 표시합니다.
- ‘목록에 없는 짐’에서 카메라 촬영 또는 사진 선택으로 품목당 한 장, 신청당 최대 열 장을 첨부할 수 있습니다. 사진은 긴 변 최대 1280px의 JPEG로 변환해 저장합니다.
- 관리자 조회는 서버의 ARCHIVE_ADMIN_KEY 설정이 필요합니다. 32자 이상의 임의 키를 사용합니다. 관리자 키는 브라우저 저장소와 URL에 기록하지 않습니다.
- 신청자와 당일 연락처는 서버 저장 전에 이름을 역할로 바꾸고 전화번호는 끝 네 자리만 남깁니다. 보관함 응답에는 동·호수, 전화번호, 메모, 좌표를 포함하지 않습니다. 실제 개인 정보는 입력하지 마세요.
- 카카오 지도와 자동차 경로에는 별도의 사용 권한과 키가 필요합니다. KAKAO_MAP_JS_KEY는 허용 도메인을 설정하고 KAKAO_ROUTE_REST_KEY는 서버에만 둡니다.

## 검증

```sh
npm test
npx playwright install chromium webkit
npm run verify
npm run test:smoke
```

Chrome이 설치된 환경에서 실행합니다. verify는 구문 검사와 단위·API 검증 후, 임시 SQLite에서 Chrome과 WebKit으로 주소 입력, 자동 포커스, 층수 수정, 품목 목록 로딩 실패 후 재시도, 사진 첨부·복원·다른 브라우저에서 조회, 보관함, 분류 누락, 수량 삭제, 가구 선택, 보관 일정, 주소 수정 복귀를 확인합니다. 접수 테스트는 로컬에서만 진행합니다. 과거 버전별 탐색 스크립트는 기본 검사에서 제외합니다.

기본 환경에서 `npm run test:smoke`는 임시 서버를 시작해 일반·반포장·포장·단순운송·용달·보관이사를 두 브라우저에서 진행합니다. 각 신청의 접수 응답과 화면의 접수번호를 대조합니다. `DEMO_URL`을 지정한 경우 신청 요청을 차단하고 최종 견적 화면까지만 확인합니다. `npm run test:extras`는 폐기·복원과 별도 반입, 메모를 검사합니다.

실제 주소 검색과 지도는 공개 데모에서 별도로 확인합니다. 아래 검사는 공공시설 두 곳을 사용하며 접수 요청은 차단합니다.

```sh
DEMO_URL=https://saalgu-moving-quote-demo.forwarm5891-98b.workers.dev npm run test:location-live
```

## 별도 배포

wrangler.example.jsonc를 wrangler.jsonc로 복사하고 독립 Worker와 D1 식별자를 입력합니다. npm run db:migrate 후 npm run deploy를 실행합니다. 관리자 키는 Wrangler secret으로 등록합니다. 실제 설정 파일과 비밀값은 저장소에서 제외합니다.

[실사용 조사](docs/04_REA_실사용_조사기록.md) · [현재 상태](docs/memory/CONTEXT.md) · [결정 기록](docs/memory/DECISIONS.md)
