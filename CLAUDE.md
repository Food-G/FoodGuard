# CLAUDE.md — FoodGuard 프로젝트

Behavioral guidelines to reduce common LLM coding mistakes.

**Tradeoff:** These guidelines bias toward caution over speed. For trivial tasks, use judgment.

---
## 1. Think Before Coding

**Don't assume. Don't hide confusion. Surface tradeoffs.**

Before implementing:
- State your assumptions explicitly. If uncertain, ask.
- If multiple interpretations exist, present them - don't pick silently.
- If a simpler approach exists, say so. Push back when warranted.
- If something is unclear, stop. Name what's confusing. Ask.

## 2. Simplicity First

**Minimum code that solves the problem. Nothing speculative.**

- No features beyond what was asked.
- No abstractions for single-use code.
- No "flexibility" or "configurability" that wasn't requested.
- No error handling for impossible scenarios.
- If you write 200 lines and it could be 50, rewrite it.

Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes, simplify.

## 3. Surgical Changes

**Touch only what you must. Clean up only your own mess.**

When editing existing code:
- Don't "improve" adjacent code, comments, or formatting.
- Don't refactor things that aren't broken.
- Match existing style, even if you'd do it differently.
- If you notice unrelated dead code, mention it - don't delete it.

When your changes create orphans:
- Remove imports/variables/functions that YOUR changes made unused.
- Don't remove pre-existing dead code unless asked.

The test: Every changed line should trace directly to the user's request.

## 4. Goal-Driven Execution

**Define success criteria. Loop until verified.**

Transform tasks into verifiable goals:
- "Add validation" → "Write tests for invalid inputs, then make them pass"
- "Fix the bug" → "Write a test that reproduces it, then make it pass"
- "Refactor X" → "Ensure tests pass before and after"

For multi-step tasks, state a brief plan:
```
1. [Step] → verify: [check]
2. [Step] → verify: [check]
3. [Step] → verify: [check]
```

Strong success criteria let you loop independently. Weak criteria ("make it work") require constant clarification.

---

## FoodGuard 프로젝트 컨텍스트

> 진행 현황·남은 작업·작업 규칙·기준 수치는 `docs/HANDOFF.md`. 새 세션은 그 문서부터 읽는다.

### 서비스 구조
- **Frontend**: React + TypeScript + Vite (포트 5173)
- **Backend**: Spring Boot 3.x + Java 17 + JPA (포트 8080), DB: TiDB Cloud (MySQL 호환)
- **AI Service**: FastAPI + Python 3.11 (포트 8000)

### 권한 (백엔드)
점주는 자기 매장만, 본사(HQ_ADMIN)는 전체. 본사 전용 경로는 `SecurityConfig`, 매장 소유 검사는 `security/StoreAccess*`(경로·본문의 storeId·userId·menuId·엔티티 id). 엔티티 `{id}` 경로를 새로 만들면 `StoreAccessInterceptor.ID_ENTITY`에 추가한다. 회원가입은 점주만.

### 운영 에이전트 (ai-service/PROJECT_STATUS.md 18절)
숫자는 코드가 정하고 Claude 는 판단·문장만 쓴다. 쓰기는 점주 확인 후. 응답은 코드로 다시 검사한다 (`routers/agents.py`). 재고·데이터 감시(`WatchdogService`)는 규칙만 쓴다.

### 임박 식자재 할인 (PROJECT_STATUS 19절)
할인율은 점주가 메뉴별로 입력한다 (`MENU_DISCOUNT`). POS 결제(`DiscountService.checkout`)가 서버 계산 가격으로 판매를 기록하고(`SALES_DATA.unit_price·discount_pct`) 레시피대로 재고를 줄인다. 매출은 `COALESCE(unit_price, 메뉴 가격)`.

### 배포·점검
절차는 `docs/DEPLOY.md`. 전 기능 점검은 `ai-service` 에서 `python qa_smoke.py run` 후 `cleanup` (시험 계정·매장을 실제 DB 에 만들고 지운다). API 를 바꾸면 항목을 추가한다.

### 작업 보드
https://claude.ai/artifact/RNRMZgYC3tG78Lc5HJWw81 — 팀 작업 카드 (레인 = git 브랜치). 세션 첫 응답 때 `board-run` 스킬의 "요청 확인"으로 현재 브랜치 레인에 온 실행·재작업 요청을 한두 줄로 먼저 알린다 (작업은 사용자가 원할 때). 커밋 메시지 끝에 `[카드번호]`. 다른 레인에 일을 넘길 때는 "u3 카드에 실행 요청 보내줘"처럼 요청을 보낸다. 대화 기록: `python agent/board_log.py on` 을 한 PC 는 프롬프트·답변이 훅으로 로컬에 쌓이고, `/board-log`(보드 최신화 때 함께)로 요약해 보드에 올린다.

### 회고·팀 규칙집
"작업보드 최신화"는 보드만 갱신한다 (카드·대화·상태 막대·커밋 단계, 저장소 파일은 건드리지 않음). 회고는 "오늘 마무리" 때 하루 한 번 `/retro` 로 `docs/worklog/<날짜>-<레인>.md` 에 쓰고 커밋도 한 번 (한 일·막힌 점과 실수·보완할 것·배운 것). dev 병합은 코드·기능 변경이 있을 때만 하고, 문서 커밋은 다음 병합에 같이 넣는다. "보완할 것"은 보드 `actions`(담당·기한·카드)로 올리고, 큰 결정은 `docs/decisions/` 결정 기록과 보드 결정 카드로 남긴다. 반복된 "배운 것"은 사용자가 고른 것만 팀 규칙집에 올린다. 작업 전에 아래 규칙을 지킨다.

@docs/LESSONS.md

### 실행 순서
1. AI Service (`ai-service/start.bat`)
2. Backend (`backend/gradlew.bat bootRun`)
3. Frontend (`frontend/npm run dev`)

### AI Service 핵심 구조
```
ai-service/
├── main.py                      # FastAPI 진입점
├── config.py                    # 환경설정 (.env: DB_URL, KMA_API_KEY)
├── backtest.py                  # rolling-origin 백테스트 (모델 vs 베이스라인 3종, wMAPE·MASE)
├── simulate_orders.py           # 발주 시뮬레이션 (관행 규칙 vs FoodGuard 발주의 폐기·품절 비교)
├── compare_models.py            # 모델 비교 실험용 Prophet·LSTM (backtest.py --compare, requirements-experiment.txt, 운영 미사용)
├── tests/                       # pytest (requirements-dev.txt)
├── ml/
│   ├── demand_predictor.py      # 전체 매장·메뉴 글로벌 XGBoost (점 추정, 추천량 = 점추정 × safety_factor)
│   ├── calibration.py           # 식자재 단위 conformal 안전재고 보정 비율 (safety_factor)
│   └── feature_engineering.py  # 피처 생성 (날짜 + 날씨 + lag/rolling)
├── services/
│   ├── claude_cli.py           # claude -p 헤드리스 호출 (발주 근거 설명, 도구 없음·짧은 시스템 프롬프트·JSON 출력)
│   ├── prediction_service.py   # 예측 비즈니스 로직
│   ├── data_service.py         # DB 읽기/쓰기 (순수 SQL)
│   └── weather_service.py      # 기상청 API + Open-Meteo
└── routers/
    ├── prediction.py            # /api/predict/*
    ├── training.py              # /api/train/*
    ├── explain.py               # /api/explain/order — 발주 추천 근거 설명 (숫자는 바꾸지 않음)
    ├── events.py                # /api/events/parse — 점주 특이사항 메모 → 유형·증감 배율 (claude)
    ├── ingest.py                # /api/ingest/* — POS 파일·거래명세서 사진 → 미리보기 (저장은 백엔드, 점주 확인 후)
    ├── agents.py                # /api/agents/* — 식자재 설정 제안, 발주 참모, 본사 주간 리포트, 점주 질문 답변
    └── recipes.py               # /api/recipes/draft — 메뉴명 → 매장 식자재 1개당 사용량 초안 (claude, 저장은 점주 확인 후)
```

### AI 예측 흐름
```
POST /api/predict/store/{id}
  → 기상청 단기예보(1~3일) + 중기예보(4~7일) 조회
  → SALES_DATA에서 전체 매장×메뉴 판매 이력 조회 → 매장 영업일 달력으로 정렬 (판매 없는 영업일 0, 휴무·미입력일·부분 입력일 제외, 품절일 표시)
  → Open-Meteo로 매장별 과거 날씨 조회 (학습용)
  → 글로벌 XGBoost 점 추정 모델 1회 학습 + 최근 4주 재학습으로 식자재 단위 안전재고 비율 보정 → 이 매장 메뉴별 7일 예측
  → PREDICTION_RESULT 테이블 저장 (predicted_qty + recommended_order_qty)
```

### DB 테이블 (AI 서비스 접근)
- `MENU` — 읽기 (활성 메뉴 목록)
- `SALES_DATA` — 읽기 (판매 이력, 학습 데이터)
- `STORE` — 읽기 (region 컬럼으로 날씨 좌표 조회)
- `SALES_DAY_FLAG` — 읽기 (휴무·품절 기록: 휴무일은 학습 제외·예측 0, 품절일은 학습 정답에서 제외)
- `STORE_EVENT_NOTE` — 읽기 (점주 특이사항을 claude 가 바꾼 증감 배율 → `event_lift` 피처. 학습 이력에 특이사항 날이 있을 때만 사용, 예측에 직접 곱하지 않음)
- `SALES_DATA.discount_pct` — 읽기 (할인 판매일은 학습 정답에서 빼고 lag 는 평소값으로. PROJECT_STATUS 19절)
- `PREDICTION_RESULT` — 쓰기 (예측 결과 저장)

### 모델 전략 (글로벌 모델, `ml/demand_predictor.py`)
메뉴마다 따로 학습하지 않고 **전체 매장×메뉴 이력을 하나의 XGBoost로 학습**한다 (Montero-Manso & Hyndman 2021).
- 정답은 `판매량 / scale`, `scale = 메뉴 규모(최근 28영업일, 요일 효과 제거) × 매장 요일 비율`. 모델은 이 기준값에 대한 보정 비율을 학습한다
- 매장 요일 비율은 같은 매장 전체 메뉴 판매량으로 추정 (`feature_engineering.store_weekday_ratio`)
- 피처: `GLOBAL_FEATURE_COLS` + 매장·메뉴 ID(범주형) + 날씨 6종(조회된 매장만). 손실은 L1
- 이력 1~6일 신메뉴도 같은 모델로 예측, 이력 0이면 0 반환. 전체 학습 행이 `MIN_DATA_POINTS` 미만이면 요일 평균

lag 피처(`lag_7`, `lag_14`)는 행 위치가 아니라 **달력 기준 같은 요일** 값이며(`feature_engineering.weekday_lag`), 7일 앞을 한 모델로 예측하므로 `lag_1`은 쓰지 않는다. 자세한 근거와 백테스트 결과는 `ai-service/PROJECT_STATUS.md` 10절.

### 성능 검증 (백테스트)
`ai-service`에서 `python backtest.py --synthetic` 또는 `python backtest.py --db --step 7`. 모델 변경 시 계절 나이브·요일 평균(4주)·이동평균(7일) 대비 wMAPE·MASE와 추천 발주량 커버리지(목표 60%)를 함께 확인한다.
발주 방법을 바꾸면 `python simulate_orders.py --db`(약 5분)로 폐기율·품절률·비용 지수를 관행 규칙과 비교한다 (PROJECT_STATUS 11절).

부분 입력일: 매장 전체 판매량이 직전 28영업일 중앙값의 40% 미만인 날은 수요가 아니라 입력 누락으로 보고 휴무처럼 뺀다 (`data_service.partial_entry_dates`).

신뢰도(confidence)는 R² 대신 **wMAPE** 기반 (매장별 최근 28영업일 시간순 평가): `clip(100 - wMAPE, 15, 95)`. 예측일이 멀수록 하루당 1.5% 감소 (최소 15%).

### 안전재고 (recommended_order_qty)
품절비용 vs 폐기비용의 뉴스벤더 모델(critical fractile)로 목표 분위수를 정한다. 원가 데이터가 DB에 없어 `COST_RATIO=0.4`(판매가의 40%)로 근사, critical fractile = `1 - COST_RATIO = 0.6`.
분위수는 메뉴·일자가 아니라 **식자재 7일 사용량 기준으로 한 번만** 적용한다 (`ml/calibration.py`, split conformal): 최근 4주 시점을 재학습해 식자재 `실제/예측` 사용량 비율의 0.6 분위수(`safety_factor`)를 구하고 `recommended_order_qty = 점추정 × safety_factor`. 백엔드 `recommend()`가 레시피로 합산하면 식자재 단위 분위수가 된다. 자세한 배경은 `ai-service/PROJECT_STATUS.md` 5절·10절 P1-2.
백엔드는 식자재마다 `리드타임 − 1 + min(발주 주기, 보관기한)`일 안의 추천량만 발주한다 (`INGREDIENT.shelf_life_days·lead_time_days·order_cycle_days`, 비면 7일치. 10절 P1-3). 보관기한 > 발주 주기면 남은 재고가 이월되므로 필요량 ≥ 점추정 × 1.2 (17절).

### 날씨 피처 (6개)
`temp_max`, `temp_min`, `precipitation`, `is_rainy`, `is_hot`, `is_cold`

### 환경변수 (.env)
```
# ai-service/.env
DB_URL=mysql+pymysql://...
KMA_API_KEY=기상청_공공데이터_API_키
INTERNAL_API_KEY=...   # 운영 필수, 백엔드 AI_INTERNAL_KEY 와 같은 값. 비우면 검사 안 함

# backend/.env (application.properties 가 spring.config.import 로 읽음, 커밋 금지)
DB_PASSWORD=...
JWT_SECRET=...
AI_INTERNAL_KEY=...    # 운영 필수
```

---
**These guidelines are working if:** fewer unnecessary changes in diffs, fewer rewrites due to overcomplication, and clarifying questions come before implementation rather than after mistakes.
