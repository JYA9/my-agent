# 아침 6시 전에 날씨 확인하고 옷 고르기

> 지역과 그날 활동을 넣으면 예보 데이터로 후보 2~3벌을 보여 주고, 05시대에 같은 추천을 알림으로 보내요. — topic_final.html 한 줄 요약

## 과제 이름

아침 6시 전에 날씨 확인하고 옷 고르기

## 누가 쓰는지

안재연, 개발 담당 에이전트 (index.html > 과제 한 줄 > 담당자)

## 이 폴더가 하는 일

아침 6시 전에 날씨를 확인하고 입을 옷을 고르는 과제입니다. 지역, 활동, 꾸밈 정도, 선호하는 패션 스타일을 입력하면 노르웨이 기상청 API로 오늘 한국 날씨를 확인하고, 날씨와 활동에 맞는 옷차림 후보 2~3벌과 추천 이유를 보여 줍니다. 매일 05시 00~59분에 같은 추천을 알림으로 보냅니다. 사용자가 '이 옷차림으로 고르기'를 누른 기록은 최근 3건까지 남고, 새로 고르면 가장 오래된 기록이 밀려납니다.

개인 정보는 받지 않고 저장하지 않습니다. 예보는 9일, 변수는 없을 수 있습니다. 알림은 홈 화면 추가와 허용이 필요합니다(iOS 16.4 이상).

## 폴더 구성

```
.
├── agents/            # 에이전트 역할표 (개발·계획·리뷰·문서·평가 담당)
├── agents-memo.txt    # 사용자 메모 (재연 님의 이번 주 일상과 현재 소요 시간)
├── agents-plan.md     # 에이전트 역할표
├── app/               # 현황판 소스 (app/index.html)
├── chrome-debug.log   # 크롬 디버깅 로그
├── draft_final.md     # 최종 초안 (결정 사항과 남은 확인)
├── eval/              # 채점 관련 파일 (cases.csv, score.html, 여러 csv)
├── game/              # 게임 관련 (tasks.md)
├── index.html         # 현황판 — 과제와 성공 기준, 남은 확인과 결과물 링크를 한 화면에 모음
├── mail-eval/         # 메일 평가 관련 파일들
├── morning/           # morning/index.html
├── nalssi/            # 날씨별 복장 추천 스킬 (SKILL.md, references/ux-writing.md)
├── process_cases.py   # 케이스 처리 스크립트
├── public/            # public/index.html (현재 동작하는 화면)
├── sample/            # 샘플 입력 파일
├── server.js          # Node.js 서버
├── tab-check.html     # 탭 확인 HTML
├── test_*.js          # 테스트 자바스크립트 파일들
├── topic_final.html   # 과제 설명과 성공 기준 14개가 담긴 원문
├── work/              # 작업 폴더 (review.md, recommendations.json, tasks.md, normalize_weather.py, .cache/)
└── 제출물/            # 제출물 (안재연_Day02.zip, Day03.zip, Day04.zip)
```

github-publish/ 폴더는 .gitignore에 있어 올라가지 않습니다.

## 실행 방법

아직
