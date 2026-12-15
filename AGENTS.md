# 살구 견적 신청 · 에이전트 작업 안내

## 목차

1. [목표와 경계](#목표와-경계)
2. [작업별 진입점](#작업별-진입점)
3. [디자인과 문구](#디자인과-문구)
4. [검증과 인수인계](#검증과-인수인계)

## 목표와 경계

손님이 신청을 끝낼 수 있는지, 상담 직원이 같은 질문을 반복하지 않아도 되는지 함께 본다.
작업 전 [현재 상태](docs/memory/CONTEXT.md)와 [결정 기록](docs/memory/DECISIONS.md)을 읽는다.
운영 살구에 신청·결제·자동화 요청 금지. 기본 검증은 로컬 임시 DB만 사용한다.
토큰, 실제 연락처, 주소, 신청 원문, 개인 대화 전문은 커밋하거나 작업 메모로 남기지 않는다.

## 작업별 진입점

| 변경 | 기준 파일 | 확인할 실패 |
|---|---|---|
| 질문 순서와 복귀 | public/quote/steps.mjs, public/quote/navigation.mjs, public/app.mjs | 이전 입력 손실, 수정 후 잘린 첫 질문 |
| 짐과 수량 | public/catalog.json, public/inventory-state.mjs, public/domain.mjs | 1→0, 미응답과 없음 혼동 |
| 접수·조회 | worker.mjs, archive.mjs, migrations/ | 중복 저장, 다른 브라우저에 노출 |
| 로컬 실행 | server.mjs | 배포판과 다른 검증·저장 규칙 |
| UI 검증 | scripts/verify.mjs, tests/ | 실제 접수 API 호출, 화면 너비 초과 |

## 디자인과 문구

- [모바일 입력](.agents/skills/mobile-forms/SKILL.md) — 한 손 조작, 키보드, 뒤로가기
- [정보 위계](.agents/skills/information-hierarchy/SKILL.md) — 제목, 행, 간격, 시트
- [불필요한 생성 문구와 코드 제거](.agents/skills/writing-review/SKILL.md) — 중복·추측·미사용 경로 점검

## 검증과 인수인계

1. 먼저 재현할 입력과 기대 결과를 적고 가장 좁은 테스트부터 추가한다.
2. npm ci 후 npm run verify와 npm run test:smoke로 구문, 도메인, 접수·보관함, 모바일 회귀를 확인한다. 환경은 [README](README.md) 참조.
3. git diff --check와 변경 목록을 확인한다. 실패한 검증과 미확인 환경을 구분한다.
4. 다음 작업에 필요한 결정만 메모에 남긴다. 화면 관찰, 설계 선택, 검증 결과, 운영 지표를 섞지 않는다.
