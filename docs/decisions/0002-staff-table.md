# 0002. 직원 테이블: EMPLOYEE 와 STAFF 중 무엇을

- 상태: 제안
- 정할 사람: TH, 김지환, 지현윤 · 보드: td2 (관련 u10, h2)
- 관련: dev `backend/src/main/resources/db/2026-11-20_staff_pos.sql`, junho·jihwan `ai-service/migrations/009_staff.sql`, junho `8dae849`

## 맥락
직원 기능이 두 벌 있다.
- dev (hyeon, 운영 중): `EMPLOYEE`·`EMPLOYEE_SCHEDULE`·`ATTENDANCE` — 직원 명단, 요일별 근무 스케줄, PIN 출퇴근, 주휴수당 계산. 공유 TiDB 에 테이블이 있고 배포본 `/staff`·`/clock` 화면이 쓴다
- junho (TH, 11/27): `STAFF` 등 (`009_staff.sql`) — 직원 목록·근무 요일·출근 시간, 출퇴근 현황 화면. 12/4 jihwan 이 junho 를 합쳐 jihwan 에도 있음. 공유 DB 에는 아직 없음

## 선택지
1. EMPLOYEE 유지, junho 화면을 EMPLOYEE API 에 맞춤 — DB 변경 없음, 출퇴근·급여 유지 / junho 직원 화면 수정 필요
2. STAFF 로 바꿈 — junho·jihwan 코드 그대로 / 출퇴근·주휴수당을 다시 만들거나 옮겨야 함, 공유 DB 에 새 테이블, 기존 직원 데이터 이전
3. 둘 다 둠 — 당장 충돌 없음 / 같은 정보를 두 곳에 관리, 화면마다 다른 직원 목록

## 결정
(팀이 정한다)

## 결과
- 1번이면: junho `StaffList`·`StaffAttendance` 를 `employeeService` 로 바꾸는 카드, `009_staff.sql` 은 적용하지 않음
- 2번이면: 공유 DB 에 `009_staff.sql` 적용(사람이), EMPLOYEE 데이터 이전 스크립트, 출퇴근·주휴수당 이전 카드
