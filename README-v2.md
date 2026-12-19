# TP 코스가이드 V2 개발판

Royal Melbourne West와 St Andrews Beach를 선택할 수 있습니다.
기존 오프라인 코스 자료와 스코어 입력을 유지하고, Supabase 인증/라운딩 저장/회원별 조회를 추가합니다.

## 설정
- GitHub Pages: `https://tomdigitra.github.io/tp-golf/` (main 배포 이후)
- `tp-config.js`: Supabase 프로젝트 URL과 publishable key만 사용합니다. service_role, secret key, DB 비밀번호는 프런트엔드에 넣지 않습니다.
- `database/tp-schema.sql`: 새 DB용 초기 스키마입니다. 현재 TP-Data-Hub에는 이미 적용했으므로 다시 실행하지 않습니다. 관리자 초대는 DB 관리자가 별도로 등록합니다.
- Supabase Authentication → URL Configuration에서 배포 주소를 Site URL로 지정하고 해당 주소의 `index.html` 및 검토용 주소의 `index.html`을 Redirect URLs에 추가합니다.
- 외부 회원의 이메일 인증을 위해 Custom SMTP를 설정해야 합니다. 비밀번호 대신 이메일 로그인 링크를 사용합니다. 숫자 OTP 사용 시 Supabase 이메일 템플릿에도 토큰을 추가해야 합니다.
- 다른 프로젝트 데이터는 골프 전용 스키마와 별도로 관리합니다.

## 검증
- 온라인: 두 코스 전환/스코어카드 입력/각 사용자 이메일 로그인/관리자 초대/공동 스코어 저장 및 개인 기록 조회.
- 오프라인: 코스를 선택한 뒤 오프라인 저장을 눌러 완료를 확인합니다. 비행기 모드에서 다시 열고 다른 코스 접근 시 온라인 재저장 안내를 확인합니다.
- 인터넷 재연결/로그인 이후 저장 대기 기록을 동기화합니다.
- 브라우저 캐시는 기기 저장 공간 및 OS 정책에 따라 삭제될 수 있습니다.
- 개발판은 기존 main을 변경하지 않습니다. 실제 기기와 회원 인증 검증 후 배포합니다.

## 배포 작업 방법 (프로젝트 운영 기준)
GitHub 연결 도구의 쓰기 권한이 거부되는 경우, 기존 사용자 로그인 세션이 있는 GitHub 웹 UI에서 파일을 올리고 커밋합니다. 변경 사항은 먼저 개발 브랜치에서 검토하고, 확인 이후 main에 병합하여 GitHub Pages를 배포합니다. 기존 사용자 계정의 권한/보안 설정은 임의로 바꾸지 않습니다.
