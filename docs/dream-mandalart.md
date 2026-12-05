# 꿈 만다라트 — 기획

내가 되고 싶은 모습을 **만다라트**(가운데 꿈 → 카테고리 8칸 → 카테고리마다 실천 8칸)로 적고, 그걸 **얼마나 해 나가고 있는지** 주·월마다 보는 새 공간을 만든다.

**핵심**
- **64칸을 다 채우게 하지 않는다.** 칸마다 "어떻게 셀지"(종류)를 정하고, 셀 수 있는 칸만 센다.
- **반복하는 실천은 지속활동(habits) 그 자체로 만든다.** 체크는 지금처럼 쓰기 화면에서 하고, 꿈 탭은 그 체크를 읽는다. 체크하는 곳이 두 군데가 되지 않게 한다.
- **세기는 코드가 한다** (감정 타임라인과 같은 원칙). 숫자로 못 재는 영역(인간관계·마음)은 매달 내가 매기는 점수와 짧은 메모로 채운다.
- 가장 쓸모 있는 신호는 "몇 %"보다 **"어느 영역이 멈춰 있나"**다. 카테고리마다 마지막으로 움직인 날을 보여 준다.

**상태**: Phase 1~5 구현 (2026-12-05). 아래 구현 현황 참고.

## 구현 현황 (2026-12-05)

[확인할 것](#10-확인할-것)의 답: 1~4·6은 추천안, **5(기록에서 실천 찾기)는 하지 않음**, **7(이번 주 집중)은 꿈 탭에만**, **8은 Phase 1~5를 한 번에** 만들기 (실천 찾기 제외).

**만든 것**
- `0018_dream_mandalart.sql` (적용함): `dream_boards` · `dream_categories` · `dream_cells` · `dream_logs` · `dream_reviews` · `dream_cell_factors`, 자리 맞바꾸기 함수 `dream_move` (부분 유일 색인을 피해 100+자리로 한 번 옮겼다가 제자리로). `dream_cell_factors`는 Phase 5 몫이지만 같은 마이그레이션에 넣었다.
- API `/api/dream/*`: 판(처음 만들기 · 새 판 시작 = 지금 판과 카테고리·칸을 같은 시각에 보관하고 복사, 끝낸 한 번 칸은 빼고 숫자 칸은 지금 값에서 이어감) · 카테고리 · 칸(반복 칸은 지속활동을 새로 만들거나 이음, 칸 보관 때 지속활동도 지울지 고름) · 자리 · 값/메모 · 돌아보기 · 감정 요인 잇기 · 이달 이야기.
- 세기 `lib/dream-progress.ts` (화면과 이야기 API가 같이 씀). 지난 기간은 그때 살아 있던 카테고리·칸으로 센다 (`aliveIn`).
- 꿈 공간 (⌘4, 하단 탭 네 번째): 만다라트 `/dream` · 진척 `/dream/progress` · 돌아보기 `/dream/review` · 카테고리 상세 `/dream/c/[id]`.
  - 만다라트: 휴대폰은 3×3 한눈에 → 카테고리 확대(`?c=`, 옆으로 쓸기·← →), 넓은 화면은 9×9가 기본 (보기는 기기마다 기억). 3×3에서 길게 눌러 끌면 자리를 맞바꾼다. 칸 바탕은 진척만큼 카테고리 색이 짙어지고, 이번 주 집중 칸은 별과 테두리.
  - 칸 시트: 반복 = 오늘 체크·이번 주·4주, 한 번 = 끝냄, 숫자 = 값 적기, 메모, 값·메모를 한 목록으로. (감정 요인 잇기·"이 실천에서 느낀 감정"은 2026-12-06 시트에서 뺐다)
  - 진척: 달마다 KPI 넷 · 멈춤 안내 · 카테고리 줄(꾸준함·도달 막대, 지난달 대비 ↑↓, 내 점수, 12주 움직임).
  - 카테고리 상세: 고리 · 점수 흐름과 한 줄 · 칸마다 흐름(반복 = 12주 잔디, 숫자 = 선, 한 번 = 끝낸 날) · 보관한 칸 · 움직인 날의 기록.
  - 돌아보기: 주 = 요약 · 멈춤 · 카테고리별 7일 점 · 이번 주 집중 결과 · 다음(또는 이번) 주 집중 고르기 · 한 줄. 월 = 카테고리마다 1~10과 한 줄 · 이달 한마디 · 칸 정리(계속 / 고치기 / 쉬기 / 그만) · 이달 이야기.
  - 처음 열 때: 꿈 한 문장 → 카테고리 고르기(최대 8) → 이어 오던 지속활동 넣기.
- 이달 이야기 `lib/ai/dream-story.ts` + `/api/dream/story`: 센 숫자 · 점수와 한 줄 · 실천 칸과 이어진 감정 요인의 인용([Q번호])만 읽는다. 끝난 달은 자동으로, 진행 중인 달은 버튼으로. 이달 움직인 날이 5일보다 적으면 쓰지 않는다. 입력 지문이 바뀌면 "새로 반영".
- 지속활동과 잇기: 쓰기 화면 체크리스트와 설정의 지속활동 목록에 이어진 카테고리 표시(누르면 만다라트로). 지속활동을 지우면 칸은 남고 연결만 풀린다.
- 내보내기·계정 삭제에 꿈 테이블 포함.

**기획과 달라진 것**
- 진척 탭의 방사형 그림 대신 카테고리 줄 목록(이름 · 꾸준함 · 도달 · 점수 · 12주)으로 그렸다. 비율 여러 개를 줄마다 견주기엔 막대가 더 정확하게 읽힌다.
- 넓은 화면의 칸 편집은 오른쪽 패널 대신 가운데 창(휴대폰은 아래에서 올라오는 시트).
- 9×9에서는 자리를 바꾸지 않는다 (3×3 보기에서만).
- 이달 이야기는 `dream_reviews.story`에 둔다 (따로 테이블을 만들지 않음).

**보관함 · 옛 판 · 색 (2026-12-05 추가)**
- 만다라트 위 **보관함** 시트: 보관한 칸(살아 있는 카테고리별), 보관한 카테고리, 보관한 판을 모아 본다. 칸·카테고리는 **되살리기**: 원래 자리가 비어 있으면 그 자리, 아니면 첫 빈 자리. 자리가 없으면 되살리지 않는다. 카테고리를 되살리면 같이 보관한 칸도 돌아오고, 그사이 다른 칸에 이어진 지속활동은 연결을 푼다. 보관한 판의 카테고리는 되살리지 않는다 (`POST /api/dream/categories/[id]/restore`, `/api/dream/cells/[id]/restore`).
- **옛 판 보기**: `?board=<id>` 가 만다라트·진척·돌아보기·카테고리 상세 모두에 이어진다. 판을 닫은 날을 "오늘"로 보고 읽기만 한다 (점수·한 줄·집중 칸은 보기만, 이야기는 새로 쓰지 않음). 위의 띠에서 그 판의 탭을 오가거나 지금 판으로 돌아간다.
- 보관한 카테고리 상세: 보관하기 전날까지로 꾸준함·도달을 세고, 같이 보관한 칸을 그 카테고리의 칸으로 보여 준다.
- **카테고리 색**: 카테고리 칸에 고른 색의 띠와 더 짙은 바탕을 깔고, 3×3 확대 보기에 "이름·색 바꾸기" 버튼을 둔다. 처음 만들 때도 카테고리마다 색 점을 눌러 고를 수 있다.

**칸 옮기기 · 삭제 · 새 모양 (2026-12-05 추가)**
- 실천 칸을 끌어 **다른 카테고리로 옮긴다**. 9×9 보기에서는 다른 블록의 자리(칸이 있으면 맞바꿈)나 카테고리 칸(첫 빈 자리)에 놓고, 3×3 확대 보기에서는 끄는 동안 위에 뜨는 다른 카테고리 칩에 놓는다. 같은 판 안에서만 (`PUT /api/dream/order` 에 `categories`, DB 함수 `dream_move_cells`).
- **삭제**: 보관과 따로, 칸·카테고리를 아예 지운다 (값·메모·감정 연결까지, 되돌릴 수 없음). 칸 시트·카테고리 시트·보관함에서. 이어진 지속활동은 칸 삭제 때 함께 지울지 고르고, 카테고리 삭제 때는 남긴다 (`DELETE …?permanent=1`).
- **보관한 판 삭제** (2026-12-06 추가): 보관함의 판 줄 휴지통, 또는 보관한 판을 보는 중 위 띠의 "판 삭제". 그 판의 카테고리·칸·값·메모·감정 연결·돌아보기가 함께 지워지고 이어진 지속활동은 남는다. 지금 쓰는 판은 지우지 않는다 (`DELETE /api/dream/boards/[id]`, 보관한 판만). 확인 창은 그 판을 받아 함께 지워질 카테고리·칸·돌아보기 수를 보여 준다.
- 모양: 점선 빈 칸과 굵은 테두리를 걷어내고, 카테고리 색을 옅게 깐 블록 안에 둥근 칸을 둔다. 빈 자리의 + 는 마우스를 올리면 보인다.
- 쓰기 화면 지속활동 목록: 이어진 만다라트 카테고리 표시를 이름 아래 줄로 내려 이름이 줄어들지 않게 했다.

**칸 시트 단순하게 (2026-12-06)**
- "이 실천에서 느낀 감정"(감정 요인 잇기)을 시트에서 뺐다. 이미 이은 것은 DB에 남아 이달 이야기에 그대로 쓰인다.
- 오늘 체크·끝냄은 큰 버튼 대신 한 줄짜리 체크(하면 카테고리 색이 옅게 참), 기한은 그 줄 오른쪽에.
- 메모는 설명 문구 없이 입력창 하나(안에 보내기 버튼). 숫자 값 적기도 같은 모양(단위·날짜 칩). 값과 메모는 최근 것부터 한 목록, 4개 넘으면 "더 보기".
- 카테고리 이름이 곧 카테고리 상세 링크. 아래 줄은 마지막 움직임 · 삭제·보관(아이콘) · 고치기.

**주 집중 칸 · 이번 주 한 줄 뺌 (2026-12-06)**
- 돌아보기(주)에서 "이번 주 집중"·"다음 주 집중" 고르기와 "이번 주 한 줄"을 뺐다. 주 돌아보기는 요약 · 멈춘 곳 · 카테고리마다만 한 줄로 보인다.
- 고를 곳이 없어졌으니 집중 칸 표시도 함께 뺐다: 만다라트 위 "이번 주 집중" 줄, 칸의 별·테두리, 칸 시트·카테고리 상세의 "이번 주 집중" 표시. DB의 `focus_cell_ids`·주 `note` 는 그대로 둔다(쓰지 않음). 달 돌아보기의 "이달 한마디"는 그대로.

**자리 옮기기는 DB가 정한다 (2026-12-05 고침)**
- 증상: 어떤 카테고리의 한 자리로는 무엇을 옮겨도, 그 자리에 새 칸을 만들어도 계속 실패했다 (`dream_cells_slot` 중복).
- 원인: 맞바꿀 짝을 화면이 정해 보냈다. 화면이 DB와 어긋나면(다른 탭·기기에서 바꿈, 실패 뒤 옛 화면으로 되돌리기, 늦게 도착한 응답) 화면에는 빈 자리가 DB에서는 차 있어서, 짝 없이 찬 자리로 옮기려다 거절됐다. 실패해도 판을 다시 받지 않아 어긋난 화면이 그대로 남았고, 같은 자리에서 계속 실패했다.
- 고침: `PUT /api/dream/order` 는 무엇을 어디로(`{ kind, id, category_id?, position? }`)만 받는다. DB 함수 `dream_place_cell` / `dream_place_category` 가 판 행을 잠근 채 지금 그 자리의 주인을 직접 찾아 맞바꾸고 바뀐 행을 돌려준다 (`supabase/migrations/0020_dream_place.sql`). 같은 판의 옮기기는 한 줄로 서서 엇갈리지 않는다.
- 화면: 옮기기가 끝나면(성공·실패 모두) 판을 다시 받아 DB와 맞춘다. 칸·카테고리를 만들다 자리가 이미 찼다(409)는 답을 받아도 다시 받는다. 받고 있던 판이 늦게 도착해 방금 옮긴 화면을 덮지 않게 옮기기 전에 그 요청을 멈춘다.
- 예전 모양(`ids`·`positions`)으로 보내는 열어 둔 탭도 첫 줄(끌어 온 것)만 써서 새 함수로 처리한다. 옛 함수 `dream_move` / `dream_move_cells` 는 더 이상 부르지 않는다.

**아직 안 한 것**: 쓰기 화면 위 집중 칸 한 줄(질문 7에서 꿈 탭에만 두기로 함), 기록에서 실천 찾기(하지 않기로 함), Phase 6.

---

## 1. 지금 무엇이 있고 무엇이 부족한가

### 이미 있는 것
| 기능 | 하는 일 | 꿈 탭에서 쓰는 법 |
| --- | --- | --- |
| 지속활동 (`habits`, `habit_checks`, 설정 > 활동 관리) | 이름·이모지·요일·순서, 날짜별 체크. 쓰기 화면 '오늘 이어간 활동'에서 체크 | **반복 칸 = 지속활동 하나.** 체크와 달성률 계산(`habitDaysBetween`)을 그대로 쓴다 |
| 대시보드 30일 달성률 (`MeterList`) | 활동마다 "해야 하는 날 중 한 날" | 같은 계산을 4주 단위로 |
| 기록 (`entries` + 감정 태그) | 날짜별 글, 감정·강도 | 실천한 날과 안 한 날의 감정 비교, 기록에서 실천 찾기 (Phase 5) |
| 감정 요인 (`factor_entities`, `entry_factors`) | 기록마다 "무엇 때문에 그 감정을 느꼈나" (사람·활동·상황…) | 실천 칸과 같은 요인을 이어 "이 실천에서 느낀 것"을 인용으로 (Phase 5) |
| 기간 고르기 (`timeline/period-nav.tsx`, `lib/emotion-timeline.ts`의 `periodStartOf`·`shiftPeriod`) | 주/월 전환과 앞뒤 이동 | 돌아보기 화면에서 그대로 |
| 공간·탭 표 (`layout/spaces.ts`) | 사이드바·하단 탭·탭 막대·⌘숫자가 이 표 하나로 그려짐 | 공간 하나를 더하면 내비게이션이 따라온다 |
| 끌어서 순서 바꾸기 (`@dnd-kit`, 지속활동 목록) | 위아래 끌기, 터치는 길게 눌러 끌기 | 칸·카테고리 자리 바꾸기 |

### 부족한 것
1. 지속활동이 **왜 하는지**와 이어져 있지 않다. 활동 목록만 있고 "이건 건강을 위해서" 같은 묶음이 없다.
2. **한 번 끝내는 일**(자격증 따기)과 **숫자 목표**(저축·체중·읽은 책)를 적을 곳이 없다.
3. **영역 사이 균형이 안 보인다.** 어떤 영역은 잘 하고 어떤 영역은 몇 주째 손을 놓았는지 알 길이 없다.
4. 지속활동 체크는 클라이언트가 **최근 30일만** 받는다 (`checksWindow`). 몇 달에 걸친 흐름을 보려면 더 긴 범위가 필요하다.

---

## 2. 전체 그림

```
            ┌──────────── 만다라트 판 (dream_boards) ────────────┐
            │ 가운데: 꿈 · 되고 싶은 모습 한 문장                  │
            │ 카테고리 8칸 (dream_categories): 경제 · 건강 · 관계 … │
            │ 실천 칸 8×8 (dream_cells)                           │
            └────┬───────────┬────────────┬────────────┬─────────┘
                 │           │            │            │
              방향         반복          한 번         숫자
            (세지 않음)       │            │            │
                 │     habits·habit_checks  끝낸 날    dream_logs (값)
                 │     (쓰기 화면에서 체크)
                 └── 칸 메모 (dream_logs, 값 없이) ──┐
                             └──────┬─────┴──────┬──┘
                                    ▼            ▼
                         칸 진척 (코드로 셈)  마지막으로 움직인 날
                                    └──────┬─────┘
                                           ▼
                        카테고리: 꾸준함 · 도달 · 멈춤 표시
                                           ▼
                 돌아보기: 주(다음 주 집중 칸 3개) · 월(영역별 점수 1~10 + 한 줄)
                                           ▲
               기록·감정 (Phase 5): 실천한 날의 감정 · 기록에서 찾은 실천
```

---

## 3. 만다라트 구조

### 3-1. 세 층
| 층 | 개수 | 무엇을 적나 | 예 (일반적인 예시) |
| --- | --- | --- | --- |
| 가운데 | 1 | 꿈, 되고 싶은 모습 한 문장 | "몸과 마음이 단단하고, 하고 싶은 일을 고를 수 있는 사람" |
| 카테고리 | 최대 8 | 영역 이름 + 이 영역에서 되고 싶은 모습 한 줄 | 건강 — "계단을 뛰어 올라도 숨이 차지 않는 몸" |
| 실천 칸 | 카테고리마다 최대 8 | 그 모습에 가까워지려고 하는 일 | 주 3회 근력 운동 · 건강검진 받기 · 체지방률 20% |

- **빈 칸을 허락한다.** 64칸을 다 채우는 게 목표가 아니다. 카테고리 5개, 칸 2~3개씩으로 시작해도 된다. 빈 칸은 흐린 "+"로 보인다.
- 카테고리 이름·이모지·색·자리(8자리 중 어디)를 고칠 수 있다. 자리를 바꾸면 9×9에서 그 카테고리의 블록도 함께 옮겨진다.
- 처음 만들 때 고를 수 있는 카테고리 예시: 경제 · 건강 · 인간관계 · 일/커리어 · 배움 · 마음 · 가족 · 취미/즐거움 · 생활/집 · 나눔. 칩으로 고르고 이름을 바로 고칠 수 있다. 직접 써도 된다.

### 3-2. 실천 칸 종류: 어떻게 셀지
| 종류 | 언제 쓰나 | 적는 것 | 진척 (0~1) | 칸에 보이는 모습 |
| --- | --- | --- | --- | --- |
| `note` 방향 | 아직 셀 수 없는 다짐·태도 ("감사 표현하기", "남과 비교하지 않기") | 제목, 메모 | 세지 않는다 (메모를 남기면 "움직임"으로만 침) | 흐린 글자 |
| `habit` 반복 | 정해진 요일에 되풀이 | 지속활동 하나 (요일·이모지는 지속활동 설정 그대로) | 최근 4주 달성률 = 해야 하는 날 중 체크한 날 | 얇은 막대 + 이번 주 점 |
| `task` 한 번 | 끝나면 끝나는 일 ("여권 갱신", "자격증 따기") | 제목, 기한(선택) | 끝냈으면 1, 아니면 0 | 끝내면 체크와 색 채움, 기한이 지나면 테두리 |
| `number` 숫자 | 숫자로 잴 수 있는 목표 | 단위, 시작값, 목표값, 세는 법, 기한(선택) | 아래 식 | 막대 + "62%" |

**숫자 칸의 두 가지 세는 법**
- `sum` **누적**: 적은 값을 더한다. 읽은 책 24권, 저축 누적, 달리기 누적 300km. 진척 = 합 ÷ 목표.
- `latest` **현재값**: 마지막에 적은 값이 지금 상태다. 체중, 체지방률, 시험 점수. 진척 = (지금 − 시작) ÷ (목표 − 시작). 줄여야 하는 목표(80 → 72)도 같은 식으로 맞다.
- 0~1로 자르고, 넘으면 "달성". 기한이 있으면 한 줄로 앞섬·뒤처짐을 보인다 (선형 어림: 기간의 40%가 지났는데 진척 25% → "조금 뒤처짐").

**칸 메모 (모든 종류)**: 칸에 "오늘 오랜 친구에게 연락함" 같은 한 줄을 남길 수 있다. 진척 숫자는 안 바뀌지만 "마지막 움직임"은 갱신된다. 방향 칸처럼 셀 수 없는 실천도 손 놓지 않았는지는 보이게 하려는 장치다.

**반복 칸은 왜 지속활동인가**
- 체크하는 곳이 한 군데여야 한다. 쓰기 화면의 '오늘 이어간 활동'이 이미 매일 여는 곳이다.
- 반복 칸을 만들 때 지속활동을 새로 만들거나 이미 있는 지속활동을 고른다. 지속활동 쪽에는 카테고리 이모지·색 점이 붙는다.
- 칸을 지우면 "지속활동도 지울까요, 남겨 둘까요"를 묻는다. 지속활동을 지우면 칸은 남고 "이어진 활동 없음"으로 보인다 (다시 잇기 / 방향으로 바꾸기).
- 지속활동을 쉬게 하면(`active = false`) 칸은 "쉬는 중"이 되고 꾸준함 계산에서 빠진다.
- 지금 지속활동은 요일로만 정한다. "요일 상관없이 주 3회"는 Phase 6에서 지속활동에 더한다. 그 전엔 요일 3개를 고르면 된다.

한 칸이 너무 커서 쪼개고 싶으면 처음엔 칸 메모에 적는다. "이 칸을 새 만다라트로 펼치기"는 Phase 6 후보다.

### 3-3. 판과 기간
- 판(`dream_boards`) 하나가 만다라트 하나다. 보통은 **판 하나를 계속 고쳐 쓴다.**
- 칸·카테고리를 바꿀 때 예전 것을 지우지 않고 `archived_at`을 남긴다. 그래서 지난 주·달의 진척 숫자가 흔들리지 않고, "작년 이맘때 무엇을 하려 했나"도 남는다.
- 해가 바뀌거나 꿈이 바뀌면 "새 판 시작"으로 지금 판을 복사해 새로 만들고, 옛 판은 보관한다 (→ 질문 6).

---

## 4. 진행을 무엇으로 셀까

### 4-1. 칸 → 카테고리 → 꿈
종류가 다른 진척은 뜻이 달라서 **한 숫자로 섞지 않는다** (→ 질문 3).

| 숫자 | 뜻 | 무엇으로 |
| --- | --- | --- |
| **꾸준함** | 지금 이 영역에 힘을 쓰고 있나 | 그 카테고리 반복 칸들의 최근 4주 달성률 평균 |
| **도달** | 목표에 얼마나 가까워졌나 | 그 카테고리 한 번·숫자 칸 진척의 평균 |
| **마지막 움직임** | 이 영역을 손 놓고 있진 않나 | 그 카테고리의 체크 · 값 기록 · 끝냄 · 칸 메모 중 가장 최근 날짜 |

- 9×9에서 카테고리 칸(블록 가운데)에 **두 겹 고리**를 그린다. 바깥 = 꾸준함, 안 = 도달. 해당하는 칸이 없으면 그 고리는 그리지 않는다.
- **멈춤 표시**: 셀 수 있는 칸이 있는데 14일 동안 움직임이 없으면 "14일째 멈춤". 이 탭이 주는 가장 쓸모 있는 신호다. 빨간색 대신 흐리게 보여서 다그치지 않는다.
- 꿈(가운데)은 카테고리를 다시 평균 내지 않는다. 8개 카테고리를 한눈에 보는 **방사형 그림**(바퀴)으로 보인다: 이번 달 · 지난달 · 내가 매긴 점수.

### 4-2. 숫자로 못 재는 영역: 월 점수
인간관계·마음 같은 영역은 칸을 아무리 체크해도 "요즘 어떤지"가 숫자에 안 담긴다. 그래서 월 돌아보기 때 카테고리마다 **만족도 1~10점과 한 줄**을 적는다 (→ 질문 4).
- 방사형 그림에 "내가 매긴 점수"와 "꾸준함·도달"을 겹치면, 체크는 잘 하는데 만족이 낮은 영역(방법을 바꿀 때)과 그 반대가 보인다.
- 몇 달 쌓이면 카테고리마다 점수 흐름 선이 된다.

### 4-3. 주 돌아보기
- 코드가 센 것만 보여 준다: 이번 주 움직인 카테고리 수 · 반복 칸 달성 x/y · 끝낸 일 · 바뀐 숫자 · 멈춘 카테고리.
- **다음 주 집중 칸을 최대 3개** 고른다. 64칸을 매주 다 볼 수는 없다. 집중 칸은 9×9에서 테두리가 진하고, 쓰기 화면 위에 한 줄로 보인다 (→ 질문 7).
- 한 줄 메모 (선택).
- 주는 월요일 시작 (`weekStartKey`, 타임라인·대시보드와 같음).

### 4-4. 월 돌아보기
- 카테고리별 꾸준함·도달 (지난달 대비 ↑↓), 끝낸 일 목록, 숫자 칸 변화.
- 카테고리별 점수 1~10 + 한 줄 (4-2).
- **칸 정리**: 3주 넘게 0%인 반복 칸, 기한이 지난 한 번 칸을 모아 "계속 / 바꾸기 / 쉬기 / 그만"을 고른다. 만다라트는 살아 있는 표라서 칸을 바꾸는 건 실패가 아니라 고치는 일이다.
- AI 이야기는 Phase 5: 이달 숫자와 그 달 기록에서 찾은 인용으로 2~3문장. 감정 타임라인처럼 원문 검증을 통과한 인용만 쓴다.

### 4-5. 말을 아끼는 규칙
- 반복 칸 달성률은 해야 하는 날이 4일 이상일 때만 %로 보인다. 그보다 적으면 "2/3"처럼 횟수로.
- 만든 지 7일이 안 된 칸은 멈춤 표시를 하지 않는다.
- ↑↓는 지난 기간보다 15%p 이상 차이 날 때만.
- 지난 기간은 **그 기간에 살아 있던 칸**(만든 날 ≤ 기간 끝, 보관한 날 > 기간 시작)으로 센다.
- "실천한 날 vs 안 한 날 감정"(Phase 5)은 양쪽 모두 5일 이상일 때만, 그리고 "함께 나타났다"로만 말한다. 원인이라고 하지 않는다.

---

## 5. 이미 있는 데이터와 잇기

### 5-1. 지속활동 (Phase 2에 넣음)
- `dream_cells.habit_id` → `habits.id`. 지속활동 하나는 칸 하나에만 이어진다 (부분 유니크 인덱스).
- **쓰기 화면 체크리스트**: 이어진 활동 옆에 카테고리 이모지·색 점. 순서·요일·이모지 편집은 지금 그대로.
- **설정 > 활동 관리**: 이어진 활동에 "💪 건강" 표시. 누르면 그 칸으로.
- **체크 범위**: 꿈 탭은 판 시작일부터(최대 1년) 체크를 받는다. `qk.habitChecks(from, to)`가 이미 기간을 받으니 범위만 다르게 부른다. 크기: 활동 10개 × 365일 ≈ 3,650행, 0.4MB 안쪽.
- 아침 브리핑·리포트의 지속활동 부분은 바꾸지 않는다.

### 5-2. 기록과 감정 태그 (Phase 5, AI 없이)
- **실천한 날 vs 안 한 날**: 반복 칸 상세에서, 체크한 날과 해야 했는데 안 한 날의 감정 태그 비율을 나란히 보인다 ("한 날 평온 52% · 안 한 날 31%"). `entries`와 `habit_checks` 캐시로 클라이언트에서 센다.
- 카테고리 상세에 "이 영역에서 움직인 날의 기록" 목록 (날짜로 잇는다).

### 5-3. 감정 요인 (Phase 5)
- 칸과 요인 사전 항목을 잇는다 (`dream_cell_factors`). 이름이 비슷한 요인을 제안하고 사용자가 고른다. 예: 칸 "퇴근 후 자전거" ↔ 활동 요인 "퇴근 후 자전거".
- 이어지면 칸 상세에 "이 실천에서 느낀 감정"(요인 상세의 감정 분포를 다시 씀)과 인용 몇 개 → 기록으로.
- 사람 요인은 인간관계 칸과 이을 수 있다 ("부모님께 주 1회 전화" ↔ 사람 요인). 그 사람과 함께 느낀 감정이 칸에 보인다.

### 5-4. 기록에서 실천 찾기 (Phase 5, AI, → 질문 5)
- 기록을 저장한 뒤 감정 요인 뽑기와 같은 `after()` 흐름에서, 실천 칸 목록을 주고 "이 기록에 나온 실천"을 찾게 한다. 인용은 원문 검증.
- **자동으로 체크하지 않는다.** 쓰기 화면과 꿈 탭에 "기록에서 찾았어요: '근력 운동' 체크할까요?" 제안으로만 띄운다. 숫자 칸이면 값도 제안한다 ("5km 달렸다" → 달리기 누적 +5).
- 비용: 기록 하나에 약 0.001달러 더 (감정 요인 뽑기 실측과 같은 크기).
- 감정 요인 뽑기 프롬프트에 합칠지 따로 부를지는 그때 실험해 정한다. 요인 뽑기 품질을 흔들지 않는 게 먼저다.

---

## 6. 화면

### 6-1. 어디에 두나
새 공간 **꿈** (사이드바·하단 탭의 네 번째, ⌘4). 탭은 3개 (→ 질문 1).

| 탭 | 주소 | 하는 일 |
| --- | --- | --- |
| 만다라트 | `/dream` | 3×3 / 9×9 보기, 칸 만들기·고치기, 칸에서 바로 체크·값 적기·메모 |
| 진척 | `/dream/progress` | 방사형 그림, 카테고리 카드 (꾸준함·도달·멈춤), 카테고리 상세 `/dream/c/[id]` |
| 돌아보기 | `/dream/review` | 주/월 돌아보기 (기간 고르기는 타임라인 것을 다시 씀) |

기록 공간에 넣지 않는 이유: 기록 공간은 탭이 이미 5개라 휴대폰 탭 막대가 꽉 찬다. 그리고 "나를 연구하는 일기"와 "되고 싶은 나를 만드는 일"은 성격이 다르다 (공간을 나눈 원칙과 같다).

### 6-2. 만다라트 — 휴대폰 (375px)
9×9를 그대로 그리면 칸 하나가 38px 남짓이라 글이 안 읽힌다. 그래서 **두 단계로 확대**한다.

```
1단계: 꿈 + 카테고리 (3×3)              2단계: 카테고리 하나 (3×3)
┌─────────────────────────────┐        ┌─────────────────────────────┐
│ 꿈                 [9×9] [✎] │        │ ‹ 꿈    💪 건강          ✎   │
│ ┌───────┬───────┬───────┐   │        │ "계단을 뛰어도 숨차지 않는 몸" │
│ │💰 경제 │💪 건강 │🤝 관계 │   │        │ ┌───────┬───────┬───────┐   │
│ │  ◎    │  ◎    │  ◎    │   │        │ │근력 운동│건강검진 │체지방률 │   │
│ │       │       │14일 멈춤│   │        │ │월수금▇▇░│   ✓    │▇▇░ 45% │   │
│ ├───────┼───────┼───────┤   │  탭 →  │ ├───────┼───────┼───────┤   │
│ │📚 배움 │  꿈   │🧘 마음 │   │        │ │물 2L   │💪 건강 │수면 7h │   │
│ │  ◎    │ 한 문장│  ◎    │   │        │ │매일 ▇▇░│  ◎    │매일 ▇░░│   │
│ ├───────┼───────┼───────┤   │        │ ├───────┼───────┼───────┤   │
│ │💼 일   │   +   │🎨 취미 │   │        │ │스트레칭 │   +   │   +    │   │
│ │  ◎    │       │  ◎    │   │        │ │ (방향) │       │        │   │
│ └───────┴───────┴───────┘   │        │ └───────┴───────┴───────┘   │
│ 이번 주 집중  근력 운동 · …     │        │ 꾸준함 72% · 도달 45%          │
└─────────────────────────────┘        │ 마지막 움직임 오늘              │
                                       └─────────────────────────────┘
```

- 1단계에서 카테고리를 누르면 그 블록이 커지며 2단계로 간다 (짧은 확대 애니메이션). 좌우로 밀면 옆 카테고리.
- 칸을 누르면 아래에서 올라오는 시트: 오늘 체크(반복) · 값 적기(숫자) · 끝냄(한 번) · 메모 · 고치기 · 지난 흐름.
- 빈 칸 "+"를 누르면 바로 만들기 시트 (6-4).
- [9×9]는 전체 보기. 휴대폰에서는 글자 대신 칸 색(진척)만 보이는 지도이고, 두 손가락으로 키우면 글자가 나온다.

### 6-3. 만다라트 — 넓은 화면 (lg)
- 9×9를 바로 그린다. 칸 하나 90px 안팎, 제목 2줄. 블록 사이는 굵은 선.
- 바깥 블록의 가운데 칸(카테고리)은 가운데 블록의 같은 자리와 같은 이름·색이다 (만다라트 원래 규칙).
- 오른쪽 패널: 고른 칸·카테고리 상세 (휴대폰의 시트와 같은 내용).
- 카테고리 색 8개는 라이트·다크 모두에서 서로 구분되게 고른다 (기존 감정 색과 겹치지 않게).

### 6-4. 칸 만들기·고치기 시트
```
┌─────────────────────────────────────┐
│ 💪 건강 · 실천 칸                      │
│ 이름 [ 주 3회 근력 운동           ]     │
│ 어떻게 셀까                            │
│ [ 방향 | 반복 | 한 번 | 숫자 ]          │
│ ─ 반복 ─                              │
│  ● 새 지속활동으로   요일 [월 수 금]     │
│  ○ 이미 있는 지속활동 [ 운동 ▾ ]        │
│ ─ 숫자 ─                              │
│  단위 [kg]  시작 [80]  목표 [72]        │
│  세는 법 [ 현재값 | 누적 ]  기한 [6/30]  │
│ 왜 하는지 (선택) [              ]       │
│                    [취소]  [저장]       │
└─────────────────────────────────────┘
```
- 종류는 나중에 바꿀 수 있다. 바꾸면 예전 기록(체크·값)은 남되 진척 계산에서 빠진다.
- 끌어서 자리 바꾸기: 카테고리 안 8자리끼리, 카테고리는 1단계에서 8자리끼리.

### 6-5. 진척
```
┌─────────────────────────────────────┐
│ 진척                    ‹ 12월 ›      │
│          경제                         │
│    취미 ╱‾‾‾╲ 건강     ── 이번 달       │
│    일  ⟨  ✦  ⟩ 관계    ┄┄ 지난달        │
│    마음 ╲___╱ 배움     ·· 내 점수       │
│ ─────────────────────────────────── │
│ 🤝 관계   14일째 멈춤                   │ ← 멈춘 카테고리가 맨 위
│          꾸준함 ██░░░░░░ 20%  ↓        │
│ 💪 건강   꾸준함 ███████░ 72%  ↑        │
│          도달   ████░░░░ 45%          │
│          ▂▅▇▆▇▅ (주마다 움직인 날, 12주)│
│ …                                    │
└─────────────────────────────────────┘
```
- 카테고리 카드를 누르면 카테고리 상세 `/dream/c/[id]`: 되고 싶은 모습, 칸마다 진척과 흐름(반복: 달력 잔디, 숫자: 선 그래프, 한 번: 끝낸 날), 칸 메모, 주마다 움직임, (Phase 5) 실천한 날의 감정·이어진 요인.

### 6-6. 돌아보기
```
│ [ 주 | 월 ]           ‹ 12.1 – 12.7 › │
│ 이번 주                                │
│  움직인 영역 5/8 · 반복 18/24 · 끝낸 일 1 │
│  멈춤   관계 · 취미                      │
│  숫자   체지방률 24.1 → 23.6            │
│ 다음 주 집중 (최대 3)                    │
│  [근력 운동 ✕] [부모님께 전화 ✕] [+]      │
│ 한 줄  [                         ]     │
```
월은 위 내용 + 카테고리별 점수(1~10) + 한 줄 + 칸 정리 목록.

### 6-7. 처음 열 때
1. "가운데에 꿈을 한 문장으로" — 나중에 고칠 수 있다고 안내한다.
2. 카테고리 고르기 — 예시 칩 10개에서 고르고 이름을 고치거나 직접 쓴다. 8개를 다 안 채워도 된다.
3. 카테고리마다 "되고 싶은 모습" 한 줄 (건너뛰기 가능).
4. 카테고리마다 실천 1~3개만 먼저. "64칸을 다 채우지 않아도 돼요. 셀 수 있는 것부터."
5. 이미 있는 지속활동이 있으면 "이 활동들을 카테고리에 넣을까요?" — 칩으로 골라 넣는다.

### 6-8. 비어 있거나 적을 때
| 상황 | 보여 줄 것 |
| --- | --- |
| 판이 없음 | 6-7 |
| 카테고리에 방향 칸만 있음 | 고리 대신 "셀 수 있는 칸을 하나 만들어 보세요" |
| 반복 칸을 만든 지 며칠 안 됨 | % 대신 "2/3" |
| 이달 점수를 안 매김 | 방사형에서 점수 선을 빼고, 돌아보기에 "이달 점수 매기기" |
| 지난 기간 데이터 없음 | 비교 표시 없음 |
| 오프라인 | 캐시로 열림. 체크·값 적기는 지금 지속활동 체크처럼 낙관적으로 반영하고 실패하면 되돌림 |

---

## 7. 데이터 설계

### 7-1. 테이블 (마이그레이션 `0018_dream_mandalart.sql` 초안)

```sql
-- ───────── 꿈 만다라트 ─────────
-- 가운데 꿈 → 카테고리 8칸 → 카테고리마다 실천 칸 8개. 진척은 코드가 센다. (docs/dream-mandalart.md)
-- 바꾼 칸·카테고리는 지우지 않고 archived_at 을 남겨 지난 기간 진척이 흔들리지 않게 한다.

-- dream_boards: 만다라트 판. 쓰는 판은 하나, 새 판을 시작하면 옛 판은 보관.
create table if not exists public.dream_boards (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  dream        text not null default '' check (char_length(dream) <= 200),
  note         text,
  started_on   date not null default ((now() at time zone 'Asia/Seoul')::date),
  archived_at  timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create unique index if not exists dream_boards_one_active
  on public.dream_boards (user_id) where archived_at is null;
create trigger dream_boards_updated_at before update on public.dream_boards
  for each row execute function public.set_updated_at();
alter table public.dream_boards enable row level security;
create policy "dream_boards: own" on public.dream_boards
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- dream_categories: 가운데 블록의 8자리. position 0~7 은 왼쪽 위부터 시계 방향.
create table if not exists public.dream_categories (
  id           uuid primary key default gen_random_uuid(),
  board_id     uuid not null references public.dream_boards(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  position     smallint not null check (position between 0 and 7),
  name         text not null check (char_length(name) between 1 and 20),
  emoji        text check (emoji is null or char_length(emoji) <= 16),
  color        text,                -- 팔레트 키 (화면이 색으로 바꿈)
  vision       text check (vision is null or char_length(vision) <= 120),  -- 이 영역에서 되고 싶은 모습
  archived_at  timestamptz,
  created_at   timestamptz not null default now()
);
create unique index if not exists dream_categories_slot
  on public.dream_categories (board_id, position) where archived_at is null;
alter table public.dream_categories enable row level security;
create policy "dream_categories: own" on public.dream_categories
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- dream_cells: 실천 칸. 종류(kind)마다 쓰는 칼럼이 다르다.
--   habit  → habit_id (체크는 habit_checks 를 읽는다)
--   task   → due_on, done_on
--   number → unit, start_value, target_value, measure, due_on (값은 dream_logs)
-- 지속활동을 지우면 habit_id 만 비고 칸은 남는다. 그래서 "habit 이면 habit_id 필수" 제약은 두지 않는다
-- (두면 on delete set null 이 그 제약에 걸려 지속활동을 지울 수 없게 된다).
create table if not exists public.dream_cells (
  id            uuid primary key default gen_random_uuid(),
  category_id   uuid not null references public.dream_categories(id) on delete cascade,
  user_id       uuid not null references auth.users(id) on delete cascade,
  position      smallint not null check (position between 0 and 7),
  title         text not null check (char_length(title) between 1 and 40),
  kind          text not null default 'note' check (kind in ('note','habit','task','number')),
  note          text check (note is null or char_length(note) <= 500),   -- 왜 하는지
  habit_id      uuid references public.habits(id) on delete set null,
  due_on        date,
  done_on       date,
  unit          text check (unit is null or char_length(unit) <= 10),
  start_value   numeric,
  target_value  numeric,
  measure       text check (measure is null or measure in ('sum','latest')),
  archived_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint dream_cells_number_fields
    check (kind <> 'number' or (target_value is not null and measure is not null))
);
create unique index if not exists dream_cells_slot
  on public.dream_cells (category_id, position) where archived_at is null;
create unique index if not exists dream_cells_one_habit
  on public.dream_cells (habit_id) where habit_id is not null and archived_at is null;
create index if not exists dream_cells_user_idx on public.dream_cells (user_id);
create trigger dream_cells_updated_at before update on public.dream_cells
  for each row execute function public.set_updated_at();
alter table public.dream_cells enable row level security;
create policy "dream_cells: own" on public.dream_cells
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- dream_logs: 칸에 남긴 기록. 숫자 칸은 값, 모든 칸은 한 줄 메모.
-- 둘 중 하나는 있어야 한다. 값이 있으면 진척에, 메모만 있으면 "마지막 움직임"에만 들어간다.
create table if not exists public.dream_logs (
  id          uuid primary key default gen_random_uuid(),
  cell_id     uuid not null references public.dream_cells(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  log_date    date not null,
  value       numeric,
  note        text check (note is null or char_length(note) <= 200),
  created_at  timestamptz not null default now(),
  constraint dream_logs_something check (value is not null or note is not null)
);
create index if not exists dream_logs_user_date_idx on public.dream_logs (user_id, log_date desc);
create index if not exists dream_logs_cell_idx on public.dream_logs (cell_id);
alter table public.dream_logs enable row level security;
create policy "dream_logs: own" on public.dream_logs
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- dream_reviews: 주·월 돌아보기. 주는 월요일, 월은 1일.
-- 주 행: focus_cell_ids = 그 주에 집중할 칸 (지난주 돌아보기에서 고름), note = 그 주를 돌아본 한 줄.
-- 월 행: scores = { "<category_id>": 1~10 }, notes = { "<category_id>": "한 줄", "_": "전체 한 줄" }.
create table if not exists public.dream_reviews (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users(id) on delete cascade,
  board_id        uuid not null references public.dream_boards(id) on delete cascade,
  period          text not null check (period in ('week','month')),
  period_start    date not null,
  focus_cell_ids  uuid[] not null default '{}' check (cardinality(focus_cell_ids) <= 3),
  scores          jsonb not null default '{}',
  notes           jsonb not null default '{}',
  note            text check (note is null or char_length(note) <= 500),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (user_id, board_id, period, period_start)
);
create trigger dream_reviews_updated_at before update on public.dream_reviews
  for each row execute function public.set_updated_at();
alter table public.dream_reviews enable row level security;
create policy "dream_reviews: own" on public.dream_reviews
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
```

- 반복 칸의 체크 테이블은 따로 두지 않는다: `habit_checks`를 그대로 읽는다.
- 한 번 칸의 끝냄은 `done_on` 하나로 충분하다 (되돌리면 비운다).
- 점수를 jsonb로 둔 이유: 한 달에 8개 안팎이라 행으로 나눌 만큼 크지 않고, 보관한 카테고리 점수도 그대로 남는다.
- Phase 5에서 더할 것: `dream_cell_factors (cell_id, entity_id)` (칸 ↔ 요인 사전), 기록에서 찾은 실천 제안 테이블.

타입(`src/lib/types.ts`): `DreamBoardRow`, `DreamCategoryRow`, `DreamCellRow`, `DreamLogRow`, `DreamReviewRow`, `DreamResponse` (판 + 카테고리 + 칸 + 기록 한 번에).

### 7-2. 세기 (클라이언트)
이 앱은 "한 번 받아 모든 화면이 나눠 쓰는" 구조다 (`src/lib/query/keys.ts`). 꿈 탭도 같은 방식으로 한다.
- `qk.dream`: 쓰는 판 + 카테고리 + 칸(보관 포함) + 칸 기록 전부. 칸은 많아야 수백 개, 기록은 한 해 수백 행이라 작다.
- `qk.habits`, `qk.habitChecks(판 시작일, 오늘)` (최대 1년).
- 집계는 함수 하나에 모은다: `src/lib/dream-progress.ts`
  - `cellProgress(cell, ctx, today)` → `{ value: 0~1 | null, label: "72%" | "2/3" | "끝냄", lastMoved }`
  - `categoryStats(category, cells, ctx, period)` → 꾸준함 · 도달 · 마지막 움직임 · 멈춤 · 지난 기간 대비
  - `weekSummary(board, ctx, weekStart)` · `monthSummary(...)` → 돌아보기 화면
- 진척 화면과 돌아보기, 9×9의 고리가 모두 이 함수를 쓴다 → 같은 기간이면 어디서 봐도 숫자가 같다.

### 7-3. API와 캐시
| 경로 | 하는 일 |
| --- | --- |
| `GET /api/dream` | 쓰는 판 + 카테고리 + 칸 + 칸 기록 |
| `POST /api/dream/boards` | 첫 판 만들기 / 새 판 시작 (지금 판을 복사하고 보관) |
| `PATCH /api/dream/boards/[id]` | 꿈 문장·메모 |
| `POST · PATCH · DELETE /api/dream/categories[/id]` | 카테고리 만들기·고치기·보관. `POST /api/dream/categories/order`로 자리 바꾸기 |
| `POST · PATCH · DELETE /api/dream/cells[/id]` | 칸 만들기(반복이면 지속활동도 만들거나 잇기)·고치기·보관·끝냄. 자리 바꾸기는 `order` |
| `POST · DELETE /api/dream/logs[/id]` | 값·메모 적기 / 지우기 |
| `GET · PUT /api/dream/reviews?period=week&start=yyyy-MM-dd` | 돌아보기 조회 / 저장 |

- 체크는 지금의 `PUT /api/habit-checks`와 `useToggleHabitCheck`를 그대로 쓴다. 꿈 탭의 체크 범위 키도 함께 고친다 (낙관적 업데이트를 두 키에).
- 지속활동을 만들거나 고치면 `qk.habits`와 `qk.dream`을 함께 무효화한다.
- `prefetchRoute`에 `/dream` → `qk.dream`, `qk.habits`, 체크(판 시작일부터).
- 공간 추가: `spaces.ts`의 `SPACES`에 `dream` 하나. 사이드바·하단 탭·⌘4는 표를 따라 그려진다.

**함께 고칠 곳**: 계정 지우기(`/api/account`)에 `dream_boards`를 넣는다 (카테고리·칸·기록·돌아보기는 cascade로 함께 지워짐). 내보내기(`/api/export`)에 새 테이블 5개.

**새로 생길 파일 (예상)**
- `supabase/migrations/0018_dream_mandalart.sql`
- `src/lib/dream-progress.ts` (집계·규칙), `src/lib/dream-colors.ts` (카테고리 팔레트)
- `src/app/api/dream/…`
- `src/app/(app)/dream/page.tsx`, `progress/page.tsx`, `review/page.tsx`, `c/[id]/page.tsx`
- `src/components/dream/` (만다라트 격자, 칸 시트, 카테고리 고리, 방사형 그림, 돌아보기 카드, 처음 만들기)

---

## 8. 개발 순서

### Phase 1 — 판 만들기
- 마이그레이션 0018, `GET /api/dream`과 판·카테고리·칸 API, 새 공간 '꿈'과 탭 3개(진척·돌아보기는 자리만), 처음 만들기 흐름, 휴대폰 3×3 두 단계와 넓은 화면 9×9, 칸 시트(종류 고르기·종류별 칸 저장), 끌어서 자리 바꾸기, 계정 지우기·내보내기.
- **완료 기준**
  - 꿈 → 카테고리 → 칸을 만들고 고치고 자리를 바꿀 수 있고, 새로고침해도 그대로
  - 375px에서 가로로 넘치는 곳 없음, 1단계 ↔ 2단계 이동이 자연스러움
  - 비행기 모드에서 캐시로 열림
  - `pnpm build` 통과

### Phase 2 — 실천 추적
- 반복 칸 ↔ 지속활동 (새로 만들기 / 고르기 / 지울 때 묻기), 쓰기 화면·활동 관리의 카테고리 표시, 숫자 칸 값 적기, 한 번 칸 끝냄, 칸 메모, 칸에 진척 표시, `dream-progress.ts`의 칸 단위 계산, 체크 범위를 판 시작일부터.
- **완료 기준**
  - 쓰기 화면에서 체크하면 꿈 탭 칸이 바로 바뀜 (반대도)
  - 칸 진척이 SQL로 직접 센 값과 같음 (반복·누적·현재값·줄이는 목표 각각)
  - 지속활동을 지워도 칸과 화면이 깨지지 않음

### Phase 3 — 진척 화면
- 카테고리 고리(꾸준함·도달), 멈춤 표시, 진척 탭(방사형 그림·카테고리 카드·12주 움직임), 카테고리 상세(칸마다 흐름: 잔디·선 그래프·끝낸 날).
- **완료 기준**: 9×9의 고리, 진척 탭, 카테고리 상세의 같은 기간 숫자가 모두 같음. 4-5의 규칙대로만 표시가 붙음.

### Phase 4 — 돌아보기
- 주/월 돌아보기, 다음 주 집중 칸(9×9 테두리 + 쓰기 화면 한 줄), 월 점수·한 줄, 방사형에 점수 선, 칸 정리(계속·바꾸기·쉬기·그만), 새 판 시작.
- **완료 기준**: 지난 주·달을 열면 그때 살아 있던 칸으로 셈. 칸을 보관해도 지난 돌아보기 숫자가 그대로.

### Phase 5 — 기록·감정과 잇기
- 실천한 날 vs 안 한 날 감정 (코드로 셈), 칸 ↔ 감정 요인 잇기와 "이 실천에서 느낀 감정", 기록에서 실천 찾기(AI 제안, 자동 체크 없음), 월 AI 이야기.
- **완료 기준**: 제안·이야기의 인용이 모두 원문에 있음. 같은 달을 다시 열면 AI를 부르지 않음. 기록 저장 응답 시간이 지금과 같음.

### Phase 6 — 확장 후보
- 지속활동에 "요일 상관없이 주 N회"
- 칸을 새 만다라트로 펼치기 (한 칸 → 3×3)
- 만다라트를 이미지로 저장 (배경화면·인쇄용)
- 대시보드에 '꿈' 카드 (멈춘 영역 · 이번 주 집중), 아침 브리핑에 집중 칸 한 줄
- 리포트에 "꿈과 기록" 부분 (이 기간 어떤 영역에서 무엇을 했고 어떤 감정이었나)
- 분기·한 해 돌아보기, 옛 판과 나란히 보기

---

## 9. 위험

| 위험 | 대응 |
| --- | --- |
| 64칸이 부담돼 채우다 그만둠 | 빈 칸 허락, 처음엔 카테고리마다 1~3칸, 예시 칩, "셀 수 있는 것부터" |
| 체크할 곳이 두 군데가 됨 | 반복 칸 = 지속활동. 꿈 탭과 쓰기 화면이 같은 체크를 씀 |
| 숫자가 실제 나를 못 담음 (관계·마음) | 방향 칸, 칸 메모, 월 점수 1~10 |
| 진척 %가 압박이 됨 | 멈춤은 사실만 흐리게, 칸 정리를 "고치는 일"로, 지난 기간 대비는 15%p 넘을 때만 |
| 휴대폰에서 9×9가 안 읽힘 | 두 단계 확대, 휴대폰 9×9는 색 지도 |
| 칸을 바꾸면 지난 진척이 흔들림 | 지우지 않고 `archived_at`, 지난 기간은 그때 살아 있던 칸으로 셈 |
| 지속활동을 지우면 칸이 깨짐 | `on delete set null`, 화면에서 "이어진 활동 없음 — 다시 잇기" |
| 실천한 날의 감정 비교를 원인으로 오해 | "함께 나타났다"로만, 양쪽 5일 이상일 때만 |
| AI가 기록에서 실천을 잘못 찾음 | 자동 체크 안 함, 제안만, 인용 원문 검증 |
| 공개 저장소 | 문서·커밋·시드에 실제 꿈·칸·기록 내용을 넣지 않음 (문서의 예는 일반 예시) |

---

## 10. 확인할 것

1. **위치와 이름**: 새 공간 **'꿈'**으로 두고(사이드바·하단 탭 네 번째, ⌘4) 탭을 만다라트 · 진척 · 돌아보기로 나눌까요? (권함) 아니면 기록 공간의 여섯 번째 탭으로 둘까요? 이름은 '꿈' 말고 '성장', '만다라트'도 됩니다.
2. **반복 칸과 지속활동**: 반복 칸을 지속활동과 하나로 만들어, 체크는 지금처럼 쓰기 화면에서 하고 꿈 탭에서도 같은 체크를 보이게 할까요? (권함) 아니면 꿈 탭에서 따로 체크할까요?
3. **진척 숫자**: 카테고리마다 **꾸준함(반복 칸 최근 4주)과 도달(한 번·숫자 칸)을 두 고리로 따로** 보이고 "14일째 멈춤"을 붙일까요? (권함) 아니면 모든 칸의 진척을 평균 낸 숫자 하나로 볼까요?
4. **월 점수**: 월 돌아보기 때 카테고리마다 만족도 1~10점과 한 줄을 매길까요? 숫자로 못 재는 관계·마음 같은 영역을 채우는 장치예요. (권함)
5. **기록에서 실천 찾기** (Phase 5): 일기를 저장하면 AI가 "이 기록에 이 실천이 보여요, 체크할까요?"를 제안하게 할까요? 자동으로 체크하지는 않고, 기록 하나에 약 0.001달러 더 들어요. (권함)
6. **판 기간**: 판 하나를 계속 고쳐 쓰고, 원할 때(예: 새해) "새 판 시작"으로 옛 판을 보관할까요? (권함) 아니면 해마다 새 판을 만들게 할까요?
7. **이번 주 집중 칸**: 주 돌아보기에서 다음 주 집중 칸을 최대 3개 골라 쓰기 화면 위에 한 줄로 보일까요? (권함) 꿈 탭에만 보여도 됩니다.
8. **시작 방식**: Phase 1~4(판 · 추적 · 진척 · 돌아보기)를 이어서 만들고, Phase 5(기록·감정·AI)는 판을 2주쯤 써서 체크와 값이 쌓인 뒤에 만들까요? (권함)
