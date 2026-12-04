# FoodGuard 인계 문서 — 다른 PC·새 세션에서 이어서 하기

> 작성 2026-10-28 · 갱신 2026-12-04 · 기준 브랜치 `dev` (배포 브랜치, `jhy` 와 같은 커밋 `221825b`, origin: `Food-G/FoodGuard`).
> `jihwan`(dev 보다 72 앞·8 뒤)·`junho`(57 앞·118 뒤)는 따로 진행 중이다. 작업 현황 카드는 작업 보드(`CLAUDE.md` 의 "작업 보드")
> Claude Code 는 이전 대화·세션 기록·로컬 메모리를 보지 못한다. 이어서 할 때 필요한 맥락은 이 문서,
> `CLAUDE.md`(자동 로드), `ai-service/PROJECT_STATUS.md`(근거·수치 상세) 세 곳에 둔다.
> 새 세션 시작 프롬프트 예: **"CLAUDE.md 와 docs/HANDOFF.md 를 읽고 남은 작업 1번부터 진행해줘"**

## 1. 지금까지 한 것

작업 기준은 「FoodGuard 계획서 대비 진척 분석 및 논문 기반 고도화 방향」 문서(로컬 docx/pdf, 저장소에는 없음)의 로드맵이다.
로드맵 일정은 P0 10/19–11/1, P1 11/2–11/22, P2 11/23–12/19 이며 현재 P1 까지 끝났다.

| 커밋 | 내용 | 상세 |
|---|---|---|
| `56a6529` | P0: 백엔드 비밀값 `.env` 분리, 휴무·품절 기록(`SALES_DAY_FLAG`), 폐기 기록(`WASTE_RECORD`), 발주 추천 로그(`ORDER_REQUEST.recommended_qty·order_source`) | PROJECT_STATUS 10절 |
| `08479ab` | P0+P1 (AI): 판매 이력 영업일 달력 정렬, lag 달력 기준·`lag_1` 제거, 백테스트, 매장·메뉴 글로벌 모델 | 10절 P1 |
| `5148f74` | P1-2: 식자재 단위 conformal 안전재고 (`ml/calibration.py`) | 10절 P1-2 |
| `c8496e8` | P1-3: 보관기한·리드타임·발주 주기를 반영한 식자재별 발주 기간 | 10절 P1-3 |
| `865af64` | GitHub Actions CI (pytest · compileJava · tsc) | `.github/workflows/ci.yml` |
| (2026-10-29) | 모델 비교 실험(Prophet·LSTM, `backtest.py --compare`), 기부 수량 검사·폐기 예측 반영, 프로필 API 복구, 본사 발주 관리·가게 등록 메뉴 연결 | PROJECT_STATUS 12절 |
| (2026-10-29) | 부분 입력일 제외, 발주 시뮬레이션(`simulate_orders.py`), 본사 통계 실데이터(`/api/stats/hq`), 주간 매출 API 복구, CI 백엔드 단위 테스트 | PROJECT_STATUS 11절 |

**공유 TiDB 반영 상태** (백엔드 `ddl-auto=update` 가 엔티티대로 바꾼다)
- 반영됨: `SALES_DAY_FLAG`, `WASTE_RECORD`(예전 테이블이 남아 있어 수량 컬럼명이 `waste_qty`), `ORDER_REQUEST.recommended_qty·order_source`
- 반영됨 (2026-10-29 bootRun): `INGREDIENT.shelf_life_days·lead_time_days·order_cycle_days`. 값은 아직 비어 있다

## 2. 남은 작업 (권장 순서)

**2026-12-04 기준 우선순위** (아래 1~6번 P1 항목보다 먼저)

1. **팀 결정 3가지** — 다음 jihwan → dev 병합을 막고 있다 (보드 u10·j6)
   - 직원 테이블: dev 의 `EMPLOYEE`·`EMPLOYEE_SCHEDULE`·`ATTENDANCE`(hyeon) 와 junho 의 `STAFF`(`ai-service/migrations/009_staff.sql`) 중 하나
   - AI 에이전트 센터·승인함: junho 의 에이전트 런타임(`fgagent`)·`/api/agent/*`·`007_agent.sql` 을 dev 에 들일지. 지금 dev 프론트에는 화면 파일만 있고 라우트·메뉴에서 뺐다
   - 사진 컬럼: `INGREDIENT.image_url`(jihwan `ddc44b7`, jihwan 에서 `010_ingredient_image.sql`), `MENU.image_url`(junho 메뉴 사진. dev 백엔드에 없어 지금은 저장되지 않음)
   - jihwan 의 마이그레이션: 001·003·004·007·008·009_staff·010_ingredient_image (공유 DB 적용 여부는 사람이 확인)
2. **서버 디스크 늘리기**: EC2 루트 19GB 중 81% (여유 3.7GB). 세 이미지를 한 번에 빌드하면 공간이 모자라 실패한다 (11/27 실제로 실패). AWS 콘솔에서 볼륨을 30GB 로 늘린 뒤 서버에서 `growpart`·`resize2fs`
3. **jihwan 최신 작업을 dev 로**: 식자재 관리 개편, 재고 현황 통합(식자재 사진), 매출·나눔 개편, 12/4 junho 병합(`2b3fee3`). jihwan 에는 `frontend/Dockerfile`·`nginx.conf` 가 없으니 합칠 때 dev 쪽을 유지한다
4. **DB 변경 적용 → 배포**: 1번에서 정한 SQL 을 사람이 공유 TiDB 에 적용한 뒤 배포
5. **시연 흐름 확인** (보드 t5): 발주 → 발송 → 기사 수령 → 점주 검수, POS 결제, 폐기·기부. `qa_smoke.py run`/`cleanup` 도 같이. 12/4 에는 보기만 확인함
6. (작은 것) TiDB 유휴 연결 경고: 배포 백엔드 로그에 `Failed to validate connection` WARN 이 가끔 나온다 (자동 복구, ERROR 0). Hikari `max-lifetime` 을 TiDB 유휴 끊김보다 짧게 잡으면 줄어든다

**이전 P1 항목**

1. **P1-3 실제 확인**: 백엔드를 띄우면 `INGREDIENT`에 컬럼 3개가 추가된다(공유 DB라 팀에 알리고 실행). 식자재 관리 화면 수정 행에서 보관기한·입고·주기를 넣고 저장되는지, `GET /api/orders/recommend/{storeId}` 결과가 기간만큼 줄어드는지 확인한다. 테스트로 바꾼 값은 되돌린다
   - 같이 확인: 본사 통계 페이지(`/api/stats/hq`)와 대시보드 주간 매출이 뜨는지 (11절, 백엔드를 띄워야 확인 가능)
   - 같이 확인 (12절): 기부 등록 수량 제한·폐기 예측 반영, 프로필 이름·비밀번호 변경, 본사 "발주 관리" 메뉴, 점주 "가게 등록" 화면
   - 2026-10-29 bootRun 으로 확인함 (PROJECT_STATUS 12절). 기부 등록 한도는 유통기한 있는 재고가 없어 화면에서 못 봤고 단위 테스트로만 확인
   - 이 PC 의 `backend/.env` 는 2026-10-29 새로 만들었고 JWT 시크릿을 새로 생성했다. DB 비밀번호를 바꿨다면 다른 PC 의 `backend/.env`·`ai-service/.env` 도 갱신해야 한다
2. ~~발주 시뮬레이션~~ 완료 (11절). **결론을 바꿀 결정이 남아 있다**: 짧은 발주 주기에서는 여유를 둔 관행 규칙이 비용상 낫다. 목표 분위수 0.6(`COST_RATIO`)이 재고 이월을 고려하지 않기 때문. 팀에서 원가 가정을 정하면 `simulate_orders.py --db` 로 다시 비교
3. ~~데이터 품질(부분 입력일)~~ 완료 (11절)
4. **결과보고서 정합성** (분석 문서 체크리스트)
   - ~~본사 통계 페이지 하드코딩~~ 완료 (11절)
   - 폐기율 절감 문장: 11절 "해석"을 따를 것. 폐기량만 떼어 "52% 절감"이라 쓰면 품절 증가를 숨기는 것이다
   - 시스템 구성도: AWS EC2·MySQL·LSTM·Prophet → TiDB Cloud·FastAPI·XGBoost 글로벌 모델로, 바꾼 이유(데이터량 대비 모델 복잡도, M5·Montero-Manso & Hyndman) 한 문단
   - "요일별 더미 데이터 생성 엔진": 저장소에 스크립트가 없다. 커밋하거나, 성능 수치가 데모 데이터에서 나왔다고 명시
   - "GitHub Actions CI/CD 적용": 워크플로는 생겼다. GitHub 에서 실제로 초록불인지 확인 (배포 단계는 없음). 2026-10-29 에 공개 API 로 보려 했더니 Not Found — 저장소가 비공개로 바뀐 것으로 보인다. 로그인한 사람이 Actions 탭에서 확인
   - 보고서 수치는 PROJECT_STATUS 11절 표(최신 평가셋)를 쓰고 측정 조건(데이터·기간·베이스라인)을 함께 적는다
5. **추천 적용률·점주 수정 분석 (P2)**: 집계는 `/api/stats/hq` 와 본사 통계 화면에 넣었다 (11절). 남은 것은 실제 발주 기록이 쌓인 뒤 수정의 손익 분석 (Fildes et al. 2009, Kesavan & Kushwaha 2020)
6. ~~CI 백엔드 단위 테스트~~ 완료: `gradlew test --tests 'com.foodguard.service.*'` (contextLoads 제외)

**직접(사람이) 해야 할 일**: TiDB 비밀번호·JWT 시크릿 교체 (예전 값이 공개 저장소 git 히스토리에 있음), TiDB 접속 허용 IP 를 팀원 IP 로 제한

**보류 (이유가 있으므로 다시 논의할 때만)**
- 저판매 메뉴 Croston 분기: 현재 데이터에 판매 0 비율 20% 초과·하루 평균 3개 미만 메뉴가 없어 효과를 검증할 수 없음
- 메뉴별 원가 critical fractile: 원가 데이터가 없어 지금 만들면 공통값 `COST_RATIO=0.4` 와 결과가 같음
- LSTM·Prophet: 데이터 규모상 이득이 작다는 것이 M5·Montero-Manso & Hyndman 결론. 넣는다면 베이스라인으로만
- 상권 데이터: 행정동·분기 단위라 일 단위 메뉴 예측 기여가 작음

### junho 프론트 적용·배포 (2026-11-27 ~ 12-04)

- **프론트 기준을 junho(공공 포털형, 에메랄드·네이비)로 바꿨다** (`84327bc`, `8d74bdb`, 보드 t7). junho `frontend/src` 를 가져오고 dev 백엔드와 다른 곳만 고쳤다
  - 식자재는 매장별: 조회·등록에 `storeId`. 식자재 수정 때 화면에 없는 `category`·`shelfLifeDays`·`leadTimeDays`·`orderCycleDays` 를 기존 값으로 같이 보낸다 (빠지면 서버가 비운다)
  - POS 결제는 dev 결제 API(`POST /api/pos/{storeId}/checkout`, 할인가 기록 + 레시피대로 재고 차감). junho 의 메뉴별 `/sales` 기록·결제 후 자동 발주(`/orders/reorder-after-sale`)는 쓰지 않음
  - 폐기 기록 `/waste/{id}` → `/waste-records`, 레시피 오차% 입력 제거, 회원가입 유형 선택 제거 (백엔드가 점주만 받음)
  - dev 화면은 유지: 예약, AI 운영 비서, 가게 정보, 매출 통계, 직원(EMPLOYEE)·출퇴근, 배송 QR(묶음·기사·점주 스캔), 메인·상단바·`services/api.ts`(401 → 로그인)
  - 연결하지 않은 것 (dev 에 백엔드 없음): AI 에이전트 센터·승인함·에이전트 브리핑, junho 직원 화면(STAFF), 본사 알림, 메뉴 사진 저장
  - 서비스 파일은 junho 함수 + dev 화면이 쓰는 함수를 합쳤다 (`agentService.ts` 에 junho 에이전트 API 도 남아 있음, 부르면 404)
- **12/4 배포본 운영 확인** (보드 t5): 점주 화면 16개 API 실패 0, 본사 4개 확인. 본사 환경 통계가 junho 의 예시 데이터 화면이라 dev 실집계(`statsService.hq`) 화면으로 되돌리고, 발주 관리의 `/api/agent/proposals` 404 호출·AI 위험 점수 칸을 뺐다 (`221825b`)
- **배포**: 서버는 `dev`. 바뀐 서비스만 `docker compose --env-file .env.prod build <서비스>` → `up -d --no-deps <서비스>` → `docker builder prune -f` (디스크 때문에 한 번에 다 빌드하지 않는다). 배포 직후 PWA 서비스워커가 예전 화면을 보여 줄 수 있다 → 새로고침 한두 번
- **작업 보드 도구**: `/board-run` 스킬(`.claude/skills/board-run`), `agent/board_sync.py` 가 dev 에 들어감. 커밋 메시지 **첫 줄**에 `[카드번호]` 를 붙여야 동기화 때 카드에 붙는다

### dev 병합·의존성 보안 (2026-11-20 오후)

- **jhy PR #1 → dev 병합분을 hyeon 에 병합** (`6c3598f`, 충돌 없음): 전 화면 새 디자인(숲 초록 테마·Square 리포트 스타일), PWA(매장 태블릿·휴대폰 홈 화면 설치, `vite-plugin-pwa`), 레시피 AI 초안(`POST /api/menu-ingredients/menu/{menuId}/draft` → AI `/api/recipes/draft`, 저장은 점주 확인 후), 기상청 로그 API 키 가림, 윈도우 claude CLI 실행 수정. 새 SQL 없음
- **백엔드 의존성** (`31b462a`): Spring Boot 3.5.13 → 3.5.16, `ext['tomcat.version']=10.1.62`, `ext['jackson-bom.version']=2.21.8`. OSV 조회로 runtime 취약점 65건(critical 10) → 3건
  - 남은 3건: spring-webmvc 6.2.x 의 XsltView·SSE fragment(둘 다 미사용, 수정은 7.0.9 = Boot 4 필요), log4j-api 2.24.3(로깅은 logback). Boot 3.5.x 새 패치가 나오면 두 `ext` 줄은 Boot 관리 버전이 더 높아질 때 지운다
- **프론트** (`53e1f3f`): `workbox-build` 7.3.0 → 7.4.1 (serialize-javascript high 해결). `npm audit` moderate 3건 남음: workbox-build 7.4.1 의 glob 11·minimatch (빌드 시에만 사용, 최신 버전이라 더 올릴 수 없음). JHY 가 고정한 버전을 바꿨으니 알릴 것
- **GitHub Dependabot 102건**: 대부분 dev 에 남아 있던 `sample/`(10/30 삭제)과 예전 lock 파일 기준. 11/20 dev 반영 후 재검사로 줄어드는지 Security 탭에서 확인. Dependabot 은 Gradle 을 잡지 않으므로 백엔드는 위처럼 OSV 로 따로 본다
- dev·hyeon·jihwan 모두 `53e1f3f` 이후 같은 커밋. 위 점검(5절 수치)은 서버 3개 재시작 후 이 커밋 기준
- **배포 전**: EC2 에서 Docker 이미지를 다시 빌드해 Boot 3.5.16·PWA 빌드가 되는지 확인 (이 PC 에 Docker 없음, 11/13 이후 미확인). 운영 DB 의 11/20 SQL 2개 적용 여부도 그대로 확인 필요

### hyeon 병합·직원·예약 (2026-11-13 ~ 11-20)

- **hyeon → jihwan 병합** (`6e548ef`): 직원 관리·PIN 출퇴근·주휴수당(`/staff`, `/clock`), POS 좌석 수·배치 저장, 홈 화면, 예약·매출 통계, 대시보드 오늘 매출 요약(`/api/sales/{storeId}/today-summary`). 병합하면서 오늘 매출을 `COALESCE(unit_price, 메뉴 가격)` 으로 바꿔 할인 판매가 반영됨
- **예약** (`9a149f9`): `RESERVATION` 테이블, `GET /api/reservations/{storeId}`·`POST /api/reservations`·`PUT /api/reservations/{id}/status`. 예약 화면·대시보드의 예시 데이터 제거
- **대시보드 개선** (`8f62cfd`, `9788c9d`): 오늘 요약 KPI 실데이터, 빈 상태 문구, 어제 대비, 오른쪽 요약 카드(예약·내일 예측 TOP 3·폐기 임박 TOP 3), 반응형
- **배포**: AWS EC2(t3.small)에 docker compose 로 실제 배포했고 거기서 나온 문제 3건 수정 (`e42d4ac`: ai-service `.venv` 이미지 포함, claude 로그인 볼륨 권한, 프론트 헬스체크 IPv6)
- **프론트 의존성**: vite 6.4.6, `@typescript-eslint` 8.73 → `npm audit` 0건. ESLint 8.57 flat config 로 ts/tsx 도 검사
- **미사용 코드**: `pages/admin/AdminDashboard.tsx` 는 10/30 정리에서 지웠다가 11/06 프론트 복원으로 되살아나 11/20 다시 삭제 (`59ad3a0`). 백엔드 `GET /api/sales/all-stores/weekly-summary` 는 이제 프론트 호출처가 없다 (`qa_smoke.py` 만 점검, 지울지 결정 필요)
- **배포 전 필수**: 운영 DB(`ddl-auto=none`)에 `backend/src/main/resources/db/2026-11-20_staff_pos.sql`, `2026-11-20_reservation.sql` 실행 (`docs/DEPLOY.md` 스키마 절)
  - 공유 TiDB(`foodguard`): 2026-11-20 확인, 5개 테이블 모두 있음 (`EMPLOYEE`·`EMPLOYEE_SCHEDULE`·`ATTENDANCE`·`POS_TABLE` 은 11/13 개발 bootRun 으로 이미 생성, `RESERVATION` 은 11/20 SQL 로 생성). 컬럼은 SQL 과 일치
  - EC2 운영 서버가 다른 DB 를 쓰면 그쪽은 따로 확인할 것. 예약 API 실제 동작은 `qa_smoke.py` 로 확인함 (2026-11-20, 공유 DB)
- `qa_smoke.py` 에 직원·스케줄·출퇴근·주간 급여·좌석·예약·오늘 매출 항목 추가 (`ef4b8a6`, `9a149f9`). 2026-11-20 전체 실행 174개 통과 (`check()` 묶음 기대값 비교 오류 수정 `c401f82`)

### 배포 전 남은 것 (2026-10-30 점검, PROJECT_STATUS 13절)

- 완료: 권한 검사(본사 전용 경로, 매장 소유 검사, 회원가입 HQ 차단), 주간 ±10% 지표. 매출 계획 기능은 만들었다가 팀 판단으로 뺐다 (빈 `SALES_TARGET` 테이블만 공유 DB 에 남음)
- 2026-10-30 bootRun 으로 확인: 권한 점검 19/19 (점주→다른 매장 403, 본사 전용 403/200, HQ 회원가입 400). 본사·점주 화면 전체를 실제 계정으로 눌러 보는 확인은 아직
- AI 서비스(8000): 127.0.0.1 바인딩·CORS 제거·내부 키 완료 (2026-11-06, PROJECT_STATUS 17절). 운영에서는 양쪽 `.env` 에 같은 키(`INTERNAL_API_KEY`, `AI_INTERNAL_KEY`)를 넣는다
- 운영 설정: `SPRING_PROFILES_ACTIVE=prod` (`application-prod.properties`, `APP_CORS_ALLOWED_ORIGINS` 필요). `ddl-auto=none`. `validate` 는 공유 DB 의 대문자 `STORE`·`USER` 때문에 실패한다 (17절)
- 배포 구성: Docker compose + Caddy(HTTPS), 절차는 `docs/DEPLOY.md`. 2026-11-13 EC2 배포 확인. 계획서의 "CI/CD 자동 배포"는 CI 만 있음 (배포는 수동)
- 예측 요청 한 번에 약 25초(백엔드 동기 호출, 타임아웃 60초). 매장이 늘면 비동기·캐시 필요
- 공용 식자재(`store_id` 없음)는 아무 점주나 수정 가능 — 본사 전용으로 할지 결정

### 전 기능 점검·배포 준비 (2026-11-06, PROJECT_STATUS 20절)

- `python qa_smoke.py run` (ai-service): 176개 항목 전 기능 점검, 끝나면 `python qa_smoke.py cleanup`
- 배포 절차는 `docs/DEPLOY.md`. Docker 구성은 2026-11-13 EC2 에서 실행 확인 (`e42d4ac`)
- 다른 PC: `pip install -r requirements.txt`, `npm install --legacy-peer-deps` 다시 실행 (React Router 7, ECharts 6 등)

### 임박 식자재 할인 소진 (2026-11-06, PROJECT_STATUS 19절)

- 폐기 예측 화면에서 메뉴별 할인 입력 → POS 할인가 → 결제 시 판매 기록·재고 차감. 예측은 할인일을 평소 수요로 학습하지 않음
- 2026-11-06 공유 DB 에 `MENU_DISCOUNT`, `SALES_DATA.unit_price·discount_pct` 반영, 할인·결제 실제 확인 후 시험 데이터 삭제 (19절). DB 비밀번호가 바뀌었으니 다른 PC 의 두 `.env` 도 갱신할 것
- POS 결제가 이제 재고를 줄이므로 발주 추천이 늘어날 수 있다

### 운영 에이전트 6종 (2026-11-06, PROJECT_STATUS 18절)

- POS 파일·거래명세서 입력, 식자재 설정 제안, 발주 참모 화면, 재고·데이터 감시, 본사 주간 리포트, 점주 질문 답변
- 스키마 변경 없음. AI 서비스에 `openpyxl` 추가 (`pip install -r requirements.txt`)
- 저장 경로는 실제 실행으로 확인함 (19절). 발주 참모 화면의 항목 카드는 추천이 있는 상태에서 아직 못 봤다
- 이월 안전재고를 켜려면 식자재 관리의 AI 설정 제안에서 확인·저장한다

### 2026-11-06 고도화 (PROJECT_STATUS 17절)

- 이월 안전재고: 보관기한 > 발주 주기인 식자재만 필요량 ≥ 점추정 × 1.2. 시뮬레이션 5개 시나리오 중 4개에서 비용 최저 (2일 주기만 관행 ×1.2 가 낫다). **`INGREDIENT` 설정값이 비어 있어 지금은 발주량이 바뀌지 않는다. 팀이 식자재별 보관기한·주기를 넣어야 효과가 난다**
- 신뢰도: K-fold → 매장별 최근 28영업일 시간순 평가
- 날씨 기여도 측정: 상한으로도 0.01%p. 보고서에 날씨 튜닝을 성과로 쓰지 말 것
- 본사 통계에 운영 예측 정확도 추가: 현재 모델의 지난 날짜 예측이 아직 0건이라 값은 비어 있다
- 남은 결정: 공유 DB `STORE`·`USER` 소문자 변경(`validate` 사용), junho 의 PREDICTION_LOG(공유 DB 에 `prediction_log` 테이블은 이미 있음), 원가 가정

### 발주 근거 설명 (claude CLI, 2026-10-30, PROJECT_STATUS 14절)

- AI 서비스가 `claude -p` 를 부른다. 그 PC 에 Claude Code CLI 설치·로그인이 필요하고, Windows 는 `ai-service/.env` 에 `CLAUDE_CLI=...\claude.exe` 를 둔다
- 수요 예측(XGBoost)에는 에이전트를 붙이지 않기로 했다. LLM 은 설명만
- 남은 확인: 추천이 실제로 있는 매장 상태에서 화면 확인 (지금 데모 DB 는 추천 0건)

### 점주 특이사항 → XGBoost 피처 (2026-10-30, PROJECT_STATUS 15절)

- 합성 실험(`backtest.py --events`)으로만 검증됨: 특이사항 날 wMAPE 38.1% → 17.8%
- 남은 확인: 실제 특이사항이 매장당 10일 안팎 쌓이면 DB 백테스트에 events 를 넣어 실데이터 효과 측정

## 3. 이미 내린 결정 (바꾸려면 근거와 백테스트 필요)

- 모델: 메뉴별 로컬 모델이 아니라 전체 매장×메뉴 **글로벌 XGBoost 1개**, L1 손실, scale = 메뉴 규모 × 매장 요일 비율
- lag 는 달력 기준 같은 요일(`weekday_lag`), `lag_1` 은 쓰지 않음 (7일 앞을 한 모델로 예측)
- 판매 이력: 매장에 판매가 1건이라도 있는 날 = 영업일. 영업일에 메뉴 판매가 없으면 0, 매장 전체 판매가 없는 날은 행 제외. 매장 전체 판매가 직전 28영업일 중앙값의 40% 미만인 부분 입력일도 행 제외
- 책임 기간별(k일) conformal 보정은 실험했으나 효과가 없어 넣지 않음 (PROJECT_STATUS 11절)
- 안전재고: 메뉴·일자 분위수를 더하지 않고 **식자재 7일 사용량 기준으로 0.6 분위수를 한 번만** (`safety_factor`, 전 매장·식자재 공통, 최근 4주 재학습)
- 백테스트에는 날씨를 넣지 않음 (과거 실측 날씨를 예보 대신 쓰면 성능이 부풀려짐)
- 발주 기간: 식자재마다 `리드타임 − 1 + min(발주 주기, 보관기한)`일, 값이 비면 7일치 (기존과 같음)

## 4. 작업 규칙 (이 프로젝트에서 지켜 온 것)

- **공유 TiDB 주의**: 백엔드 bootRun 은 엔티티 변경을 공유 DB 스키마에 바로 반영한다. 엔티티를 바꾼 뒤 실행하기 전, 그리고 DB 에 직접 쓰기·삭제·DDL 을 하기 전에는 사람에게 확인받는다. API 점검으로 만든 테스트 행은 끝나면 지운다
- **모델·피처·안전재고를 바꾸면** `ai-service` 에서 `python backtest.py --db --step 7`(약 5분, 백그라운드 권장)로 전후를 비교하고, 베이스라인 대비 수치와 한계를 PROJECT_STATUS 10절에 적는다
- **버그는 재현 테스트부터**: ai-service 는 pytest(`tests/`), 백엔드는 DB 없는 Mockito 단위 테스트(`backend/src/test/.../OrderRequestServiceRecommendTest.java` 참고)
- 커밋·push 는 요청받았을 때만. `.env`, 분석 docx/pdf, `.idea/`·`.claude/settings.local.json` 은 커밋하지 않는다
- 문서는 코드 기준으로 맞춘다. 모델 설명이 바뀌면 `CLAUDE.md` 와 PROJECT_STATUS 를 같이 고친다

## 5. 기준 수치 — 새 환경이 같은 결과를 내는지 확인

시드가 고정돼 있어 같은 데이터·같은 패키지 버전이면 아래 숫자가 그대로 나와야 한다. 다르면 패키지 버전이나 공유 DB 데이터가 바뀐 것이다.

| 확인 | 명령 (위치) | 기대값 |
|---|---|---|
| AI 단위 테스트 | `python -m pytest tests` (ai-service) | 61 passed (2026-11-20) |
| 백엔드 단위 테스트 | `gradlew.bat test --tests "com.foodguard.service.*" --tests "com.foodguard.security.*"` (backend) | BUILD SUCCESSFUL (42개, 2026-11-20) |
| 전 기능 점검 | `python qa_smoke.py run` (ai-service, 서버 3개 필요, 약 2분) | 176개 통과 (2026-11-20) |
| 프론트 타입체크 | `npx tsc --noEmit` (frontend) | 오류 0 |
| 프론트 빌드·lint | `npm run build`, `npx eslint src` (frontend) | 빌드 통과, lint 오류 0·경고 12 (2026-11-20) |
| DB 백테스트 | `python backtest.py --db --step 7` (ai-service) | 1,765 평가일, 글로벌 모델 wMAPE **9.2%** / MASE **0.900**, 요일 평균(4주) 9.9% / 0.952, 식자재 7일 커버리지 **56.2%** (평균 잉여율 4.4%, 부족률 3.0%) |
| 합성 백테스트 | `python backtest.py --synthetic` (ai-service) | 글로벌 모델 14.8% / 0.817 |
| DB 모델 비교 | `python backtest.py --db --step 7 --compare` (ai-service, 약 15분, requirements-experiment.txt) | XGBoost 9.2% / 0.902, Prophet 9.7% / 0.965, LSTM 12.6% / 1.490 |
| DB 발주 시뮬레이션 | `python simulate_orders.py --db` (ai-service, 약 5분) | 주 1회 FoodGuard 폐기율 4.7% / 품절률 11.0% / 비용 21.2, 3일·보관 4일 비용 8.9 |
| 할인 처리 | `python backtest.py --discount` (ai-service) | 시드 11: 기준 12.9%, 그대로 13.8%, 운영 처리 12.8% |
| 날씨 기여도 | `python backtest.py --db --weather --step 7` (ai-service) | 날씨 없음 9.16%, 실측 날씨 9.15% |

출력에 한글이 깨지면 `PYTHONIOENCODING=utf-8` 을 설정한다.

백엔드 전체 `gradlew test` 는 `contextLoads` 가 실제 TiDB 에 접속하고 스키마를 바꿀 수 있으니 돌리지 않는다.

## 6. 새 PC 설정 (Windows 기준, Python 3.11 · JDK 17 · Node 20 이상)

Node 20 이 필요하다: `workbox-build` 7.4.1 이 Node 20 을 요구해 Node 18 에서는 `npm run build` 의 서비스워커 생성 단계만 실패한다 (타입 검사·앱 번들은 통과, CI·Docker 는 Node 20).

1. `git clone https://github.com/Food-G/FoodGuard.git` → `git checkout dev` (또는 자기 작업 브랜치)
2. 비밀값 파일 두 개는 git 에 없다. USB·비밀번호 관리자 등 안전한 경로로 옮기거나 새로 만든다 (메신저·채팅으로 보내지 않기). 형식은 각 `.env.example`
   - `backend/.env`: `DB_PASSWORD`, `JWT_SECRET`
   - `ai-service/.env`: `DB_URL`, `DB_SSL`, `KMA_API_KEY`
3. AI 서비스: `ai-service` 에서 `python -m venv venv` → `venv\Scripts\pip install -r requirements-dev.txt` (버전 고정. `start.bat` 은 venv 생성 + `requirements.txt` 설치 + 실행)
4. 백엔드: JDK 17, `backend\gradlew.bat bootRun` (작업 디렉터리가 `backend` 여야 `.env` 를 읽는다)
5. 프론트: `frontend` 에서 `npm ci --legacy-peer-deps` (그냥 `npm ci` 는 MUI 버전 peer 충돌로 실패) → `npm run dev`
6. 5절 기준 수치를 확인한 뒤 작업을 시작한다
