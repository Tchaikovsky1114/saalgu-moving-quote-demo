# 기능 추적 명세 — 관찰 → 요구사항 → 구현 → 검증

이 파일을 공개 데모 요구사항의 인덱스로 사용한다. 기존 관찰 원문은 개인정보·운영 화면 기록을 포함할 수 있어 비공개로 유지하며, 공개 문서에는 관찰의 요지만 기록한다. 새로운 요구사항은 해당 행과 상세 명세·테스트를 함께 수정한 뒤 배포한다.

| ID | 관찰/문제 | 공개 데모 요구사항 | 구현 위치 | 검증 |
|---|---|---|---|---|
| FR-01 | 집 크기 및 포장 방식 질문 분리 | 크기 5종, 이사 유형·보관 포장·전담 인력 조건 유지 | domain.mjs, app.mjs | domain, progressive, public-e2e |
| FR-02 | 진행 중 스크롤 흔들림, 과도한 단계 | 4구간, 활성 질문 상단, 완료 카드 하단, 일반 다음 버튼 제거 | quote/flow.mjs, flow-motion.mjs | progressive |
| FR-03 | 출발·도착 주소 및 수정 | 독립 카드, 실제 주소 검색·실제 지도 좌표, 상세 주소·층 구분·층수 자동 추론·반층·운반·도움 인원, 인포 툴팁 | domain.mjs, app.mjs, location-sdk.mjs | address-motion, domain, location-live |
| FR-04 | 지나간 답변 수정이 어려움 | 모든 요약 수정, 편집 사본, 취소 원복, 소스에서 펼쳐져 소스로 복귀 | app.mjs | address-motion, inventory-dock, public-e2e |
| FR-05 | 품목 예시·종류·규격 다수 | 관찰 22개 기본·91유형·181규격 → 중복 분기 통합 88유형·173규격, 편집 안에서 수량/복수 규격 | catalog.json, app.mjs | domain, inventory-dock |
| FR-06 | 목록에 없는 짐·수량 입력 어려움 | 검색, 직접 입력·규격 미정, 크기와 운반 인원 및 수량 | domain.mjs, app.mjs | domain, public-e2e |
| FR-07 | 선택 짐 정리·중복 | 5종 이상 하단 요약 패널, 상세 정보 유지, 수량 수정/중복 확인 | app.mjs | inventory-dock |
| FR-08 | 카테고리 미응답·누락 물품 | 없음과 미응답 분리, 세탁기·침대 확인, 가격 제외 사유 | domain.mjs, app.mjs | domain, public-e2e |
| FR-09 | 추가 작업·이사 유형 충돌 | 분리·설치·분해·조립, 관찰한 일반이사 냉장고 충돌, 전담 인력 | domain.mjs, app.mjs | domain, public-e2e |
| FR-10 | 폐기·추가 반입 편집 및 원복 어려움 | 부분 수량 이동, 원복, 출발지/도착지 처리 구분, 닫기 가능 | domain.mjs, app.mjs | domain, public-e2e |
| FR-11 | 박스 수·포장 담당 혼동 | 박스 수 직접 입력, 담당 이사 방식 연결 | domain.mjs, app.mjs | domain, public-e2e |
| FR-12 | 보관 시작/반입 달력 역할 혼동 | 이사일·반입일 분리 및 역전 금지, 10분 단위 시간, 동승·비고 | domain.mjs, app.mjs | domain, public-e2e |
| FR-13 | 연락처 구분 | 고정 테스트 신청자와 당일 연락처 분리, 저장 전 이름과 전화번호 마스킹 | domain.mjs, worker.mjs | domain, api |
| FR-14 | 접수 결과 불확실 | 초안 복원, 30초 응답 제한, 동일 요청 재시도 시 기존 접수 반환 | application.mjs, worker.mjs | application, api |
| FR-15 | 앞뒤 브라우저 이동·모션 | fragment 히스토리, 노드 유지, 활성→요약·편집→원본·인포 전환, 모션 감소 | flow-motion.mjs, quote/motion.mjs, styles/ | progressive, address-motion |
| FR-16 | 접수 확인 | 공개 요약과 사진 조회, 본인·관리자만 전체 접수번호와 직접 입력 품목 확인 | archive.mjs, photos.mjs | archive, archive-browser, photo-browser |

## 구현하지 않았거나 부분 구현한 관찰 사항

| 항목 | 범위/사유 |
|---|---|
| 운행 경로 및 도로 거리 기반 견적 | 실제 차량 경로·거리·예상 시간 표시. 거리 기반 운송비는 제외 |
| 원본 가격, 운반 장비별 가산, 인력 요금·할인, 상담 시스템 | 가격은 독립적인 예시 계산. 실제 공식 또는 상담·예약 연동 불가 |
| 카카오/전화번호 본인인증 및 실제 연락처 | 휴대전화 형식 확인 후 마스킹. 실명·번호 인증 제외 |
| 사진 분석·업로드 | 직접 입력 품목의 사진 저장과 공개 조회 지원. 자동 분석 제외 |
| 모든 운영 예외·견적 유형별 세부 가격 | 관찰된 조건만 구현. 확인하지 않은 조건을 동일하다고 주장하지 않음 |
| 서비스 실측 지표 | 전환율·상담 재질문 감소는 가설. 공개된 계측 데이터 없음 |

주소·운반 상세 근거/모션 수용 조건: [REA_ADDRESS_AND_MOTION.md](REA_ADDRESS_AND_MOTION.md).

품목 전체 정보는 [catalog.json](../public/catalog.json), 실행 및 공개 배포 검증은 [VALIDATION.md](VALIDATION.md). 향후 관찰 항목 추가 시 출처, 입력 조건, 실제 결과, 수용 조건, 테스트를 모두 기록한 뒤 구현한다.

V2.6: [입력 준비 상태 및 렌더링 성능 명세](PERFORMANCE_AND_READINESS.md) READY-01~07/PERF-01~07. 각 카드/편집/신청의 CTA 활성 조건이 실행 조건과 일치하고, 전체 렌더 대신 현재 필드/카드만 갱신하도록 개선. tests/readiness.test.mjs, tests/performance.test.mjs.

- V2.9.2 요구사항: [주소 검증·경로 및 카탈로그 정합성](ADDRESS_ROUTE_CATALOG_V292.md)
