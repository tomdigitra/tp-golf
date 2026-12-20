# TP 코스가이드 V2.1 정식판

Royal Melbourne West와 St Andrews Beach를 선택할 수 있습니다.
기존 오프라인 코스 자료와 스코어 입력을 유지하고, Supabase 인증/라운딩 저장/회원별 조회를 추가합니다.

## 설정
- GitHub Pages: `https://tomdigitra.github.io/tp-golf/`
- `tp-config.js`: Supabase 프로젝트 URL과 publishable key만 사용합니다. service_role, secret key, DB 비밀번호는 프런트엔드에 넣지 않습니다.
- `database/tp-schema.sql`: 새 DB용 초기 스키마입니다. 현재 TP-Data-Hub에는 이미 적용했으므로 다시 실행하지 않습니다. 관리자 초대는 DB 관리자가 별도로 등록합니다.
- Supabase Authentication → URL Configuration에서 공용 Supabase 프로젝트이므로 다른 앱의 Site URL은 유지하고, `https://tomdigitra.github.io/tp-golf/`를 Redirect URLs에 추가합니다. 필요 시 검토용 주소도 유지합니다.
- 외부 회원의 이메일 인증을 위해 Custom SMTP를 설정해야 합니다. 비밀번호 대신 이메일 로그인 링크를 사용합니다. 숫자 OTP 사용 시 Supabase 이메일 템플릿에도 토큰을 추가해야 합니다.
- 다른 프로젝트 데이터는 골프 전용 스키마와 별도로 관리합니다.

## 검증
- 온라인: 두 코스 전환/스코어카드 입력/각 사용자 이메일 로그인/관리자 초대/공동 스코어 저장 및 개인 기록 조회.
- 오프라인: 코스를 선택한 뒤 오프라인 저장을 눌러 완료를 확인합니다. 비행기 모드에서 다시 열고 다른 코스 접근 시 온라인 재저장 안내를 확인합니다.
- 인터넷 재연결/로그인 이후 저장 대기 기록을 동기화합니다.
- 브라우저 캐시는 기기 저장 공간 및 OS 정책에 따라 삭제될 수 있습니다.
- 정식판은 main에서 GitHub Pages로 배포합니다. 안드로이드 WebAPK 설치는 기기에서 확인해야 합니다. 개발판 브라우저의 미동기화 기록이나 설정은 정식 주소로 자동 이전되지 않습니다.

## V2.1: 1촌과 스코어 승인
- 현재 프로젝트에 `database/20261220_social.sql` 마이그레이션 적용. 기존 코스 및 회원 보존.
- `database/test_social.sql`은 가상 세 계정으로 테스트하고 rollback합니다. 실제 메일 호출 금지.
- 로그인한 회원은 2자 이상 이름·이메일로 검색하고 1촌 요청/승인/거절/취소/해제 가능.
- 내 계정이 선수 1이며, 동반자는 승인된 1촌 또는 게스트. 오프라인 목록은 마지막으로 확인한 1촌만 저장하며 서버가 관계를 재확인합니다.
- 다른 회원의 타수는 그 회원이 승인 후 자신의 기록으로 확정됩니다. 승인하기 전에는 본인 타수만 확인합니다. 기존 공동 기록은 관계 해제 후에도 조회 가능. 관리자도 다른 회원의 개인 스코어 조회 불가.
- `functions/tp-golf-mail/index.ts`는 사용자 JWT를 서버에서 확인하며 서버 큐의 해당 사용자 알림만 발송합니다. Supabase Edge Function의 Secrets에 **TP_GOLF_BREVO_API_KEY** (Brevo API key, SMTP key 아님), **TP_GOLF_MAIL_FROM** (Brevo 검증 발신 주소)를 등록해야 실제 전송됩니다. 기존 로그인 OTP SMTP와는 별개입니다. 발송 실패 시 1촌 메뉴에서 재시도 가능합니다. 발송 링크는 정식 GitHub Pages 주소를 사용합니다.
- 저장된 오프라인 코스는 온라인에서 한번 다시 저장해 최신 앱으로 갱신하세요.
