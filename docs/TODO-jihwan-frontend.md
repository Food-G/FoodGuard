# 할 일: jihwan 의 프론트를 jhy(→ dev)에 넣기

> 2026-12-04 지현윤 메모 (다른 PC 에서 이어서 하기). 보드 카드 j6 · 커밋 메시지 첫 줄에 `[j6]`
> 새 세션 시작 프롬프트 예: **"docs/TODO-jihwan-frontend.md 읽고 1번부터 진행해줘"**

## 목표
김지환 님이 jihwan 브랜치에서 개편한 화면을 dev(배포)에 넣는다. **화면만 가져오고 동작은 dev 백엔드에 맞춘다** (11/27 junho 프론트를 넣을 때와 같은 방식, `docs/decisions/0001-frontend-base.md`).

## 지금 상태 (12/4 기준)
- dev = jhy (`1b2ed5b` 이후), 서버 배포는 `221825b`
- jihwan (`db6d499`) 은 dev 보다 72 앞 · 15 뒤. 갈라진 곳 `53e1f3f` (11/20)
- jihwan 에만 있는 프론트 커밋:
  - `db6d499` 본사 화면 개편 (지역별 가맹점·배송 현황·일괄 발송) — 12/4
  - `585563a` 재고 현황 통합 (식자재 사진 타일·종류별 진열·입고 묶음 유통기한 고리)
  - `724381d` 식자재 관리 개편 (발주 타일·5단계 고리, 목록·재고 묶음 목록)
  - `a318ae5` 매출·나눔 개편 + 판매 내역 탭 분리 (`SalesHistory.tsx` 새로)
  - `49e326d` 로그인 만료 시 로그인 화면으로
  - `88aa83e`·`8dae849` (TH, junho 병합으로 들어옴) 메인 정리·직원 관리 화면·알림·AI 승인함
- 백엔드: `ddc44b7` 식자재 사진 저장 (`INGREDIENT.image_url`, `ai-service/migrations/010_ingredient_image.sql`) + junho 병합으로 STAFF·에이전트 백엔드 (백엔드 116개 파일 변경)

## 주의 (꼭 지킬 것)
1. **dev 에만 있는 화면 8개를 지우지 않는다.** jihwan 에서는 지워져 있음:
   `Assistant`(AI 운영 비서), `Clock`(출퇴근), `Staff`(직원·EMPLOYEE), `Reservations`(예약), `ScanComplete`·`OwnerScanComplete`(배송 QR), `Inventory`(재고), `admin/Stats`(본사 실집계 통계)
   — jihwan 의 재고 통합 화면이 `Inventory` 를 대신하는지는 화면을 보고 판단
2. **배포 파일 유지**: jihwan 에 `frontend/Dockerfile`·`frontend/nginx.conf` 가 없다. dev 것을 그대로 둔다
3. **백엔드는 dev 기준**: jihwan 백엔드(STAFF·에이전트)는 결정 0002·0003 전에는 들이지 않는다. 식자재 사진은 결정 0004 + 공유 DB `ALTER TABLE` (사람이 적용) 전에는 사진 저장이 안 된다
4. **11/27 에 맞춘 dev 호환 수정을 다시 넣는다** (jihwan 화면이 덮어쓰면 다시 깨짐, 커밋 `8d74bdb`·`221825b`):
   - 식자재 조회·등록에 `storeId` (dev 는 식자재가 매장별), 식자재 수정 때 분류·보관기한·리드타임·발주주기 기존 값 같이 보내기
   - POS 결제는 `POST /api/pos/{storeId}/checkout` (할인가 기록 + 재고 차감), 결제 후 자동 발주 호출 없음
   - 폐기 기록 `/waste-records`, 회원가입은 점주만(유형 선택 없음), 레시피 오차% 없음
   - 본사 통계는 실집계 화면, 발주 관리는 `/api/agent/proposals` 안 부름
   - `services/api.ts` 의 401 → 로그인 화면, 상단바 본사 알림 없음
5. 규칙집(`docs/LESSONS.md`): 가져온 화면에 "예시 데이터"·하드코딩 값이 남았는지 화면 글자로 확인

## 할 일 (순서)
1. 백엔드에 없는 API 확인 (12/4 에 돌렸을 때 23개):
   ```
   git fetch origin
   git archive origin/jihwan frontend/src | tar -x -C <임시폴더>
   python agent/frontend_api_check.py <임시폴더>/frontend/src backend/src/main/java
   ```
   대부분 junho 에이전트(`/agent/*`), STAFF(`/staff/*`), 재고 로트(`/inventory/{id}/lots`), 기부처(`/donation-orgs`), 주문 수령(`owner-receive`·`driver-receive`), `reorder-after-sale` 등
2. 바뀐 화면만 가져오기 (통째로 덮지 말고 파일 단위): 위 커밋들이 바꾼 `frontend/src` 파일 목록을 보고(`git diff --name-status 53e1f3f origin/jihwan -- frontend/src`) 화면 파일을 하나씩 가져와 dev 서비스·API 에 맞춘다. 서비스 파일은 jhy 쪽에 jihwan 함수만 더한다
3. `npx tsc --noEmit` (frontend) → 오류 0
4. 로컬 서버 3개 띄워 점주·본사 화면을 열고 실패한 API 가 없는지 (`.claude/launch.json` 의 ai-service·backend·frontend)
5. `python qa_smoke.py run` → `cleanup` (ai-service, 공유 DB 에 시험 계정을 만들었다 지움 — 사람 확인 후)
6. 커밋 `feat(frontend): jihwan 화면 적용 … [j6]` → 사용자 확인 후 dev 병합 → 서버는 프론트만 다시 빌드 (`docs/DEPLOY.md`, 디스크 여유 확인)

## 다른 PC 준비
- `git fetch origin` → `git checkout jhy` → `git pull`
- `backend/.env`, `ai-service/.env` (git 에 없음, 안전한 경로로 옮김), Node 20 이상, `npm install --legacy-peer-deps`
- 대화 기록: `python agent/board_log.py on 지현윤`, 이 작업 카드: `python agent/board_log.py card j6`
- 서버 접속 키(`foodguard-key.pem`)는 그 PC 에 따로 두고 권한을 본인만으로 (`icacls`)
