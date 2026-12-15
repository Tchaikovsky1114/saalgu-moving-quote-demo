# V2.9.4 최종 사용성 개선 및 QA
2026-12-15 · 공개 HTTPS 독립 구현

## 요구사항과 수용 기준
| 식별자 | 요구사항 | 검증 |
|---|---|---|
| FR-ROUTE-03 | 출발지와 도착지 저장 후 도착지 → 단일 도로 경로 → 출발지 노출. 확인했어요 버튼으로만 짐 카드를 상단에 표시한다. | address-route-v292.test.mjs: Chromium/WebKit 20,348m 실제 자동차 경로, 양 끝 핀, 카드 순서, 확인 동작, 히스토리 뒤로/앞으로 통과. |
| FR-ROUTE-04 | 이미 확인한 주소 변경 시 경로 재확인, 이후 중단 지점 복귀. 지도 실패 시 무한 대기 방지. | 공개 15개 시나리오 및 주소 변경 흐름. |
| FR-INV-04 | 직접 글 입력/목록 외 추가는 품목 카드 마지막. 각 분류 마지막 행에 동일 크기로 없음 선택. 기존 선택의 삭제에는 확인 팝업. 입력하지 않음과 없음 구분. | modal-repeat-v294.test.mjs, 공개 흐름. |
| FR-INV-05 | 냉장고·김치냉장고·세탁기·건조기의 개별 아이콘. | 네 SVG 상이 검증. |
| FR-MOTION-03 | 빠른 모달 반복 시 히스토리 경합 차단. 모달과 backdrop 동일 시간축, transform/opacity만 사용; 열고 닫을 때 복귀 위치 유지. | 각 엔진 연속 개폐 18회씩 총 36회, 유령 레이어와 JS exception 없음. |
| FR-CTA-01 | 입력 검증이 동일하면 CTA disabled 상태도 동일. 필수 조건 충족 전엔 활성화 금지. | MutationObserver로 불필요한 disabled 변화 0회, 조건 충족 후 추가 성공. |
| FR-UI-01 | 운반 인원 확장 영역 44px 조작 크기 유지하며 세로 간격 축소. 짧은 화면에서 스크롤 안전 영역 노출. | 공개 320/390/1280px 흐름, 실제 저장. |
| FR-RESET-01 | 헤더 새 작성은 중앙 확인 팝업. 미완료 초안에만 삭제 경고. 완료 화면 하단 새 작성은 즉시 새 초안. | 공개 15건에서 저장 후 재작성 확인. |
| FR-CONTACT-01 | 신청자 테스터 / 010-1234-5678 고정. 다른 당일 연락자만 입력. | 고정 상수 및 공개 신청 흐름 검증. |

## 실행 증거
- npm test: 도메인·API·도로 경로 19/19 통과.
- 최신 공개 배포 V2.9.4: 실제 Chrome 5종 이사 × 3개 시나리오, 15/15 접수 저장, 실주소 검색과 route-review 확인, 합성 테스트 접수번호 발급.
- 320px, 390px 모바일과 1280px 데스크톱. 상세 집계는 [ux-audit-v294-summary.json](ux-audit-v294-summary.json). 조작 시간에는 Playwright의 자동 스크롤/대기, 외부 지도/API 응답도 포함된다. 사용자 실측이나 FPS 보장은 아니다.
- 실제 경로 검증은 Chromium/WebKit 양쪽에서 서울시청-올림픽로 326 (20.348km) 확인. 일반 자동차 추천 경로이며 차량별 도로 제한 및 보관 경유 비용과 무관하다.
- 동일 주소 검증: 상세 누락 및 동일 호수 차단, 별도 호수 인정.
- Chromium/WebKit 각 18회 연속 품목 모달 개폐. 없음 행 크기, 독립 아이콘 4종, CTA 불필요 전환 없음, 직접 입력 성공 확인.
- Native Safari WebDriver는 Mac에서 원격 자동화 설정 비활성화로 실행 불가. WebKit 엔진 테스트를 실기기 Safari 검증이라고 주장하지 않는다.
- 운영 서버 연결, 실제 예약/결제, 실서비스 완료율과 상담 재질문율은 테스트하지 않았다.

## 재현
    npm test
    node tests/address-route-v292.test.mjs
    node tests/modal-repeat-v294.test.mjs
    AUDIT_WRITE=15 AUDIT_DIR=artifacts/ux-audit-v294-release DEMO_URL=https://saalgu-moving-quote-demo.forwarm5891-98b.workers.dev node tests/ux-audit-15.mjs

공개 테스트는 독립 DB에 합성 데이터를 저장하며 실제 예약을 만들지 않는다.
