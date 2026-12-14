# 살구 이사 견적 신청 고도화

채용 과제용으로 만든 독립 데모입니다. 운영 서비스의 견적·예약·결제·인증 API에는 연결하지 않습니다.

**[모바일 HTTPS 데모](https://saalgu-moving-quote-demo.forwarm5891-98b.workers.dev)**

## 개선의 핵심

- 관찰한 기본 품목 22종, 유형 91개, 규격 181개를 데이터 기반으로 제공하며 유형·규격·수량을 한 편집 영역에서 입력합니다.
- 검색과 직접 입력을 처음부터 노출합니다. 로컬 사전으로 자연어 입력을 후보로 변환하고 사용자가 확인합니다. 목록 외 짐도 규격/운반 인원 또는 미확정 상태로 기록합니다.
- 동일한 물품의 여러 규격, 중복 확인, 일부 수량 폐기와 원복, 분해/설치, 박스 수, 이사 방식 호환성, 보관 날짜 역할을 보존합니다.
- 최종 견적에서는 단일 편집 레이어와 편집 사본을 사용합니다. 취소 시 원복하고 승인 시 적용합니다.
- 공개 서버는 Cloudflare Workers와 D1을 사용합니다. 접수 성공 후 DB의 접수번호를 반환하며 멱등 키로 중복을 방지합니다.
- 테스트 번호는 010-0000-XXXX 형식만 허용합니다. 실제 이름·주소 등 개인정보를 입력하지 마세요. 14일이 지난 접수 기록을 매일 정리합니다. 공개 조회 API는 없습니다.

## 실행

Node.js 22.13 이상을 사용합니다.

    npm ci
    npm start
    npm test

로컬: http://localhost:3000 (Node SQLite). Docker 실행은 docker compose up -d --build. data 디렉터리는 공개하지 않습니다.

## 배포

Cloudflare 계정이 있다면 별도 D1 DB를 생성하고 wrangler.example.jsonc를 wrangler.jsonc로 복사한 뒤 DB ID와 이름을 자신의 값으로 바꿉니다. 실제 계정 설정과 DB 식별자는 저장소에 포함하지 않습니다.

    npx wrangler login
    npx wrangler d1 create your-demo-db
    npx wrangler d1 migrations apply DB --remote
    npx wrangler deploy

## 검증과 제한

공개 HTTPS health 응답, 신규 저장 201, 같은 키 재전송 200, 다른 내용 충돌 409, 잘못된 수량과 실제 전화번호 거절, 공개 데이터 조회 차단을 검증했습니다. D1의 접수번호와 HTTP 응답이 일치했습니다.

예시 금액은 실제 살구 가격이 아니며 실제 예약 가능 여부·할인·VAT를 보장하지 않습니다. 주소는 직접 입력과 공공시설 예시입니다. 운영 가격 공식, 실제 인증/결제, 사진 AI 분석, 실시간 도로 거리 및 전체 운영 호환성 규칙은 제외했습니다. 기존 화면에서 관찰한 사례만 구현했습니다. 9종 예시의 확정 단계 수 26→12는 설계 비교이며 실측 전환율이 아닙니다.

## 구조

- public/: 반응형 UI, 도메인 로직, 품목 카탈로그
- worker.mjs: 공개 API, D1 저장, 멱등성, 보안 헤더, 정리 정책
- server.mjs: 로컬 SQLite 서버
- migrations/: D1 초기 스키마
- tests/: 도메인/API/브라우저 테스트

제출용 기획서와 AI 사용기록은 별도 제출 문서이며, 원본 운영 화면 캡처 및 개인정보는 공개 저장소에 포함하지 않았습니다.

## V2 검증

[검증 기록](docs/VALIDATION.md) — 자동 테스트 12/12, 공개 URL Chromium 6/6 및 WebKit 6/6.
