# 0004. 식자재·메뉴 사진 컬럼 추가

- 상태: 제안
- 정할 사람: 김지환, TH, 지현윤 · 보드: td4 (관련 j6)
- 관련: jihwan `ddc44b7` (`INGREDIENT.image_url`, `ai-service/migrations/010_ingredient_image.sql`), junho 메뉴 사진(`MENU.image_url`, dev 에 컬럼 없음)

## 맥락
- jihwan 의 재고 현황 화면은 식자재 사진 타일을 쓴다. 값: NULL(이름으로 고른 일러스트), `icon:<이름>`, `data:image/...`(올린 사진 원본)
- junho 의 메뉴 관리·POS 는 메뉴 사진을 보여 주는데 dev 백엔드 `MENU` 에 컬럼이 없어, 지금 배포본에서는 사진을 올려도 저장되지 않는다
- 둘 다 사진을 `LONGTEXT` 에 data URL 로 넣는 방식이다

## 선택지
1. 두 컬럼 모두 추가 (data URL 그대로) — 화면 그대로 동작 / 사진이 크면 행이 커지고, 목록 API 응답이 무거워짐
2. 컬럼 추가 + 업로드 크기 제한·축소(예: 가로 400px, 200KB) — 화면 동작, 부담 작음 / 프론트에서 줄이는 코드 필요
3. 추가하지 않음 — DB 변경 없음 / 사진 기능을 화면에서 빼야 함

## 결정
(팀이 정한다)

## 결과
- 1·2번이면: 공유 DB 에 `ALTER TABLE INGREDIENT ADD COLUMN image_url LONGTEXT NULL;` 와 `MENU` 같은 컬럼 (사람이 적용), 배포 전 운영 DB 에도 (`ddl-auto=none`)
