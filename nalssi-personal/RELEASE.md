# nalssi HTTPS 프로토타입
운영 주소 https://nalssi-personal.vercel.app

Vercel Hobby는 이 폴더를 프로젝트 루트로 사용한다. Supabase Free의 public 테이블은 RLS와 역할 권한으로 보호하고 API에서는 서명된 HttpOnly 익명 쿠키에서만 사용자 ID를 가져온다. 기본 서비스는 쿠키가 유지되는 동일 브라우저에서 복원된다. 도메인·프로필·기기가 바뀌면 별도 사용자로 시작할 수 있다.

DB 설치 순서: sql/setup.sql → sql/anonymous.sql. 예약 실행은 Vault에 nalssi_base_url과 nalssi_schedule_key를 넣은 후 sql/schedule.sql을 적용한다. SCHEDULE_KEY는 Production과 일치해야 한다. 매일 UTC 20:07·17·27·37·47에 호출한다. 한국 시간대와 uid·날짜·기기별 키로 재실행을 제한한다. 서비스 키, 쿠키 서명 키, VAPID 개인키는 서버 환경변수에만 둔다. MET_CONTACT에는 실제 연락처를 설정하고 재배포한다.

운영 검증: HTTPS, Manifest, 서비스 워커, 로그인 없는 초기화, 390px Chrome, 재접속 설정 유지, 두 세션 간 설정과 최근 선택 3건 분리. 알림 권한 부여와 수신은 실기기에서 확인한다. 모의 예약 시험은 발송 실패·재시도·중복 억제 경로를 검증한다. 통신 장애 중 푸시 제공자가 접수했지만 DB 성공 기록이 실패하면 재발송될 수 있다.
