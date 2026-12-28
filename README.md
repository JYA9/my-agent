# 아침 6시 전에 날씨 확인하고 옷 고르기

> 지역과 그날 활동을 넣으면 예보 데이터로 후보 2~3벌을 보여 주고, 05시대에 같은 추천을 알림으로 보내요. — topic.html 한 줄 요약

## 과제 이름

아침 6시 전에 날씨 확인하고 옷 고르기

- 주제 문서(`topic.html`) 제목: 오늘의 날씨로 입을 옷을 바로 고르기
- 현황판(`index.html`) 제목: 아침 6시 전에 날씨 확인하고 옷 고르기
- 현황판 kicker: 현황판 · 오전 6시 전(05:00~05:59 KST) 자동화

## 누가 쓰는지

안재연, 개발 담당 에이전트 (index.html > 과제 한 줄 > 담당자)

주제 문서(`topic.html`)의 사용자 카드에 따르면 이 서비스는 아침에 옷을 고르느라 10분 이상 쓰거나 비·눈이 오는 날 우산을 잊기 쉬운 분을 위한 서비스예요. 목표 사용 환경은 iOS 및 Android PWA예요.

## 이 폴더가 하는 일

아침 6시 전에 날씨를 확인하고 입을 옷을 고르는 과제입니다.

주제 문서(`topic.html`) 기준:
- 지역(국내 10개 도시 중 한 곳), 활동량 1~5점(정수), 꾸밈 정도, 패션 스타일을 고르면 서버가 네 값을 검사해요.
- 노르웨이 기상청(MET Norway) 예보를 바탕으로 현재·최고·최저 기온, 체감온도, 바람과 강수를 살펴 복장 후보 3벌과 이유, 준비물을 보여 줘요.
- 지금은 앱에서 직접 추천을 요청하면 복장 후보 3벌과 이유, 준비물을 볼 수 있어요.
- 앞으로는 앱을 열지 않아도 매일 오전 05:00~05:59 KST에 서버가 한 번 추천을 만들고 iOS 및 Android PWA로 푸시 알림을 보낼 예정이에요.
- 사용자가 '이 옷차림으로 고르기'를 누른 기록은 직접 고른 옷만 남아요. 네 번째로 고르면 가장 오래된 기록이 빠져요. 최근 3건을 보여 주며 같은 옷의 재추천을 차단하지 않아요.

겉옷 기준(주제 문서 기준): 최저 1·5·12℃, 기온 차이 10℃, 풍속 8.0m/s를 기준으로 보온과 방풍을 함께 판단해요. 비와 눈에는 우산이나 방수 겉옷을 챙겨요.

현황판(`index.html`)은 과제 이름, 성공 기준 14가지, 로드맵(Day 2~6), 막힌 것과 도움이 필요한 것, 결과물 링크를 한 화면에 모아요. 현재 값은 아직 확인되지 않아 '아직'으로 표시해요.

개인 정보는 받지 않고 저장하지 않습니다.

## 폴더 구성

```
.
├── agents/               # 에이전트 역할표 (개발·계획·리뷰·문서·평가 담당)
├── agents-memo.txt       # 사용자 메모 (재연 님의 이번 주 일상과 현재 소요 시간)
├── agents-plan.md        # 에이전트 역할표
├── app/                  # 현황판 소스 (app/index.html) — 참고용으로 존재함
├── chrome-debug.log      # 크롬 디버깅 로그
├── draft_final.md        # 최종 초안 (결정 사항과 남은 확인)
├── Dockerfile
├── .dockerignore
├── eval/                 # 채점 관련 파일 (score.html 등)
├── game/                 # 게임 관련 (tasks.md)
├── index.html            # 현황판 — 과제와 성공 기준, 남은 확인과 결과물 링크를 한 화면에 모음
├── mail-eval/            # 메일 평가 관련 파일들
├── morning/              # morning/index.html
├── nalssi/               # 날씨별 복장 추천 스킬 (SKILL.md, references/ux-writing.md)
├── PWA.md
├── process_cases.py      # 케이스 처리 스크립트
├── public/               # public/index.html (현재 동작하는 화면)
├── sample/               # 샘플 입력 파일
├── server.js             # Node.js 서버
├── tab-check.html        # 탭 확인 HTML
├── test_fetch_final.js
├── test_js_final2.js
├── topic.html            # 과제 설명과 성공 기준 14개가 담긴 원문 (topic_final.html에서 이름 변경)
├── work/                 # 작업 폴더 (review.md, recommendations.json, tasks.md, normalize_weather.py, qa/, T4-3/, T4-4-T8/)
└── 제출물/               # 제출물 (안재연_Day02.zip, Day03.zip, Day04.zip)
```

`github-publish/` 폴더는 `.gitignore`에 있어 올라가지 않습니다.

## 실행 방법

아직

 topic.html과 index.html에는 서버를 직접 실행하는 방법이 적혀 있지 않아요.
