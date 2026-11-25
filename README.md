# MoeMoe

Windows 잠금 화면에서 영감을 받은 애니메이션 배경화면 시계입니다. 여러 이미지 공급자에서 화면 비율에 맞는 이미지를 불러오고, 시계·날씨·위치·명대사·사용자 문구 위젯을 원하는 위치에 배치할 수 있습니다.

![MoeMoe 4K demo](public/demo/demo.webp)

## 주요 기능

- 11개 온라인 이미지 공급자와 공급자별 장애 격리: Nekos.best, Waifu.pics, Nekosia, Waifu.im, Nekos.moe, Danbooru, Pic.re, NekosAPI, Wallhaven, Konachan, yande.re
- 앱에 함께 배포되는 MoeMoe 오리지널 배경화면(외부 서비스 없이 동작하며, 모든 공급자가 실패할 때의 대체 이미지로도 사용)
- 시간대별 오리지널 컬렉션: 저녁에는 노을, 밤에는 별밤 그림을 고르고, 시간대가 바뀌면 화면의 오리지널 배경도 맞는 그림으로 교체(설정 → 이미지에서 끌 수 있음)
- 다음 배경화면 미리 받아두기: 배경이 표시되고 4초 뒤 다음 이미지를 백그라운드에서 받아 디코딩하므로, 새로고침이 전환 애니메이션 시간만큼만 걸림
- 설정 화면의 공급자 상태 표시(정상·실패·프록시 필요)와, 연속으로 실패한 공급자를 잠시 건너뛰는 쿨다운
- JPEG·PNG·WebP·AVIF 사용자 이미지를 브라우저에 보관하고 온라인 소스와 함께 무작위 표시
- 화면·가로·세로·정사각형 비율 선호, cover/contain 맞춤, 블러·단색 레터박스
- Windows Spotlight 방식의 즐겨찾기 갤러리와 “이 이미지는 그만 보기” 피드백
- 즐겨찾기한 이미지는 원본 바이트를 IndexedDB에 보관하므로 공급자가 주소를 바꿔도 남아 있음
- 최근 본 배경화면 20장을 오가는 앞으로/뒤로 이동
- 12/24시간제, 초 표시, AM/PM 위치, 선택적 서버 시간 동기화
- 시계·날씨·위치·애니 명대사·사용자 문구 위젯, 드래그로 배치
- 섭씨/화씨 선택
- JPG, PNG, WebP, AVIF 다운로드와 원본 출처/작가 메타데이터
- 한국어, 영어, 일본어 UI 및 키보드·포커스 접근성
- 설정 내보내기/가져오기, 런타임 검증, 로컬 저장
- 설치 가능한 PWA와 오프라인 셸 (iOS 전체화면은 홈 화면 추가 필요)
- 새 빌드가 배포되면 알리고 10분 뒤 자동 새로고침
- 4K(3840×2160) 오리지널 데모 아트와 AVIF/WebP 최적화

## 시작하기

Node.js `22.22.2+`, `24.15+` 또는 `26+`가 필요합니다. npm은 각 Node에 기본 포함된 버전(`10.9+`)이면 충분합니다.

```bash
git clone https://github.com/gaon12/MoeMoe.git
cd MoeMoe
npm install
Copy-Item .env.sample .env   # PowerShell
npm run dev
```

macOS/Linux에서는 `cp .env.sample .env`를 사용하세요. `.env`와 `.env.*`는 Git에서 제외되며 `.env.sample`만 공개됩니다.

## 환경 변수

| 변수                                | 용도                           | 기본 권장값         |
| ----------------------------------- | ------------------------------ | ------------------- |
| `VITE_FIX_CORS_API_URL`             | 이미지 다운로드용 CORS 프록시  | 배포 설정 사용      |
| `VITE_SERVER_TIME_API_URL`          | 서버 시간 API URL              | 배포 설정 사용      |
| `VITE_GITHUB_REPO_URL`              | 오류 신고 링크                 | 이 저장소 URL       |
| `VITE_ANIME_QUOTE_API_URL`          | 명대사 위젯                    | `.env.sample` 참고  |
| `VITE_IP_REVERSE_GEOCODING_API_URL` | 위치 권한 거절 시 IP 위치 조회 | `https://ipinfo.io` |
| `VITE_APP_COMMIT`                   | 빌드 커밋 SHA 직접 지정        | 비워두면 git에서 읽음 |

`VITE_` 값은 빌드 결과에 공개됩니다. 비밀 키를 넣지 마세요. 외부 설정 URL은 HTTPS만 허용하며, CORS 프록시는 직접 관리하고 신뢰하는 서버만 사용해야 합니다. WeatherAPI 키는 설정 화면에 입력하며 브라우저 로컬 저장소에만 보관되지만, 클라이언트 앱 특성상 완전한 비밀로 취급할 수 없습니다. 설정 내보내기와 가져오기에서는 API 키를 제외합니다.

서버 시간 사용 시 외부 시간 API URL이 비어 있으면 현재 배포 서버에 `HEAD` 요청을 보내 HTTP `Date` 헤더로 동기화합니다. 외부 API를 사용하려면 URL에 `{timezone}` 자리표시자를 넣거나 `timeZone`·`timezone`·`tz` 쿼리 매개변수를 사용할 수 있습니다.

`npm run build`는 위 표에 있는 공개 변수만 모아 `dist/.env`도 생성합니다. 앱이 읽지 않는 `VITE_` 변수는 번들에도 들어가지 않으므로 이 파일에도 쓰지 않습니다(빌드 로그에 건너뛴 이름이 표시됩니다). 웹 루트에 놓이는 파일이라 실수로 넣은 값이 공개되는 일을 막기 위해서입니다. 빌드는 같은 위치에 배포된 커밋을 담은 `version.json`도 만듭니다. 따라서 서버에 `dist` 폴더를 그대로 업로드할 수 있습니다. 이 파일은 배포 설정을 함께 보관하기 위한 산출물이며, Vite 정적 앱은 런타임에 `.env`를 다시 읽지 않습니다. 값을 바꾼 뒤에는 반드시 다시 빌드하세요.

애니 명대사 위젯은 기본적으로 꺼져 있습니다. 활성화하면 설정된 HTTPS API를 먼저 사용하고, API가 없거나 응답하지 않으면 내장 문구로 자동 전환합니다.

## 배포

`main`에 push하면 `.github/workflows/deploy.yml`이 검사 → 빌드 → rsync 전송까지 자동으로 처리합니다. 빌드 시 `VITE_APP_COMMIT`에 배포 중인 커밋 SHA를 직접 넣으므로, 실행 중인 앱이 자기 자신을 정확한 커밋과 비교합니다.

필요한 저장소 시크릿(Settings → Secrets and variables → Actions):

| 시크릿               | 내용                                            |
| -------------------- | ----------------------------------------------- |
| `DEPLOY_HOST`        | 서버 호스트명 또는 IP                           |
| `DEPLOY_USER`        | SSH 사용자명                                    |
| `DEPLOY_PATH`        | 업로드할 서버 경로 (이 앱 전용 디렉터리)        |
| `DEPLOY_SSH_KEY`     | 배포용 SSH 개인키 전문                          |
| `DEPLOY_KNOWN_HOSTS` | 서버 호스트키 (`ssh-keyscan -p 22 호스트`)      |
| `DEPLOY_PORT`        | 선택. 비우면 22                                 |

값을 만드는 방법:

```bash
ssh-keygen -t ed25519 -C "moemoe-deploy" -f moemoe-deploy -N ""
ssh-copy-id -i moemoe-deploy.pub 사용자@호스트   # 공개키를 서버에 등록
ssh-keyscan -p 22 호스트                          # DEPLOY_KNOWN_HOSTS 값
```

`moemoe-deploy`(개인키) 내용을 `DEPLOY_SSH_KEY`에 넣고, 로컬 파일은 지우세요. 서버의 `authorized_keys`에서 해당 줄 앞에 `restrict,`를 붙이면 pty·포트포워딩·에이전트 포워딩이 막혀, 키가 유출돼도 일반 로그인용으로 쓸 수 없습니다. rsync에는 이 기능들이 필요 없으므로 배포는 그대로 동작합니다. 포트가 22가 아니면 `DEPLOY_KNOWN_HOSTS`는 `[호스트]:포트` 형식이어야 합니다.

> 관리자는 위 과정을 자동화한 `setup-deploy-secrets.py`를 로컬에서 따로 쓰고 있습니다. 출력에 개인키가 포함되는 도구라 **저장소에는 포함하지 않으며**(`.gitignore`에 등록), clone한 저장소에는 이 파일이 없습니다. 위 수동 절차만으로 충분합니다.

호스트키는 `StrictHostKeyChecking=no`로 넘기지 않고 시크릿에 고정합니다. 그렇지 않으면 그 주소에 응답하는 아무 서버에나 릴리스를 넘겨주게 됩니다.

전송은 `rsync --delay-updates --delete-after`입니다. 새 파일을 모두 올린 뒤 한 번에 교체하고, 빌드에 더 이상 없는 파일은 그 다음에 지웁니다. **`DEPLOY_PATH`는 이 앱만 들어 있는 디렉터리여야 합니다** — 그 경로에서 `dist`에 없는 파일은 삭제됩니다. 처음 설정할 때는 Actions 탭에서 Deploy 워크플로를 수동 실행하면 `dry_run`이 기본값 `true`라 서버를 건드리지 않고 전송될 목록만 확인할 수 있습니다.

## 자동 업데이트

빌드 시 `dist/version.json`에 그 빌드의 커밋을 기록합니다. 실행 중인 앱은 30분마다 **같은 서버의** `/version.json`을 확인하고, 번들에 박힌 커밋과 다르면 알림을 띄운 뒤 **10분 뒤 자동으로 새로고침**합니다. 알림의 `지금 새로고침`으로 바로 적용할 수도 있습니다. 설정 → 일반 → 자동 업데이트에서 끌 수 있습니다.

저장소가 아니라 실제 배포본과 비교하므로, push는 했지만 아직 배포되지 않았거나 배포에 실패한 커밋 때문에 새로고침이 일어나지 않습니다. 외부 API를 쓰지 않으니 GitHub 요청 제한과도 무관합니다. 서비스 워커는 `version.json`을 캐시하지 않습니다.

빌드 커밋은 `vite build` 시점에 `git rev-parse HEAD`로 읽습니다. git 정보가 없는 환경에서는 `VITE_APP_COMMIT`으로 직접 지정하세요. 둘 다 없으면 `version.json`을 만들지 않으며 확인 자체도 하지 않습니다. 개발 서버(`npm run dev`)에서는 확인하지 않습니다.

`index.html` 앞단의 CDN·HTTP 캐시가 새로고침 후에도 옛 번들을 내주는 경우에 대비해, 같은 커밋으로의 재시도는 6시간 동안 하지 않습니다. 이 장치가 없으면 10분마다 무한 새로고침이 됩니다. 더 새로운 빌드가 배포되면 대기 시간과 무관하게 다시 시도합니다. 탭이 백그라운드일 때는 확인하지 않습니다.

## 보안

- **CSP**: 프로덕션 빌드의 `index.html`에 Content Security Policy가 들어갑니다. 스크립트는 같은 출처에서만 실행되고, 이미지와 네트워크 요청은 HTTPS(및 `blob:`/`data:`)로 제한됩니다. 개발 서버는 HMR 인라인 스크립트 때문에 CSP를 넣지 않습니다.
- **서버 헤더 권장**: `frame-ancestors`처럼 meta 태그로는 설정할 수 없는 항목이 있으므로, 웹 서버에서 `Content-Security-Policy: frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`를 보내는 것을 권장합니다.
- **CORS 프록시(`public/api/fixcors.php`)**: 허용된 호스트·경로만 HTTPS로 중계하고, DNS를 미리 해석해 공인 IPv4(PHP 8.2+에서는 CGNAT 등 비전역 대역도 차단)에 고정합니다. 리다이렉트를 따라가지 않고, MIME과 파일 시그니처를 함께 검사합니다. `Origin` 없는 요청도 받기 때문에 클라이언트 IP(`REMOTE_ADDR`)마다 **분당 60회**로 제한하며, 넘으면 `429`와 `Retry-After`를 돌려줍니다. 카운터는 시스템 임시 디렉터리에 IP 해시로만 저장합니다. 리버스 프록시 뒤에 둔다면 `REMOTE_ADDR`가 실제 클라이언트 주소가 되도록 서버를 설정하세요.
- **NSFW 필터**: 기본값은 SFW입니다. Danbooru는 2022년 등급 개편 이후 `rating:s`가 "sensitive"(선정적)를 뜻하므로, SFW 모드는 `rating:g`(general)만 요청합니다. 반대로 Moebooru(Konachan·yande.re)의 `rating:s`는 safe이므로 그대로 씁니다. konachan.net은 SFW 미러라서 NSFW 허용 여부와 관계없이 safe만 요청합니다. "NSFW 허용"은 NSFW만 받는다는 뜻이 아니라 등급을 거르지 않는다는 뜻입니다. NSFW 전용 엔드포인트밖에 없는 Waifu.pics만 SFW와 NSFW를 반반으로 고릅니다.
- **위치 정보**: 날씨 요청에는 좌표를 소수점 둘째 자리(약 1km)까지만 반올림해서 보냅니다.
- **CSS 주입 방지**: 블러 레터박스의 `background-image`에 넣는 이미지 주소는 따옴표·역슬래시·개행을 CSS 이스케이프로 바꿔 `url("…")` 밖으로 빠져나갈 수 없게 합니다.
- **다운로드 파일명**: 공급자가 준 제목에서 경로 구분자, 예약 문자, 제어 문자, Windows 예약 장치 이름(`CON` 등)을 제거하고 80자로 자릅니다.
- **타입 안전성**: 저장소·JSON·DOM `<select>` 값처럼 타입이 없는 입력은 `src/utils/typeGuards.ts`의 가드(`isRecord`, `isOneOf`, `pickOption`, `toError`)로 검사한 뒤 사용합니다. `any`와 검사 없는 `as` 단언을 쓰지 않습니다(테스트용 가짜 이미지 요소 하나만 예외).
- **서비스 워커**: HTML 응답만 오프라인 셸로 저장합니다. `/api/`, `/version.json`, `/.env`는 항상 네트워크에서 가져옵니다.

## 이미지 공급자 메모

- **MoeMoe 오리지널**: `public/wallpapers/`의 WebP 파일을 같은 서버에서 제공합니다. CORS 프록시도 외부 서비스도 필요 없고, 서비스 워커가 캐시하므로 오프라인에서도 표시됩니다. 기본 소스(`MoeMoe 오리지널` + `Pic.re`)에 포함되어 있으며, 모든 공급자가 실패하면 이 이미지로 대체합니다. 이미지를 추가하려면 파일을 넣고 `src/services/builtinWallpapers.ts` 목록에 경로·제목·크기와 어울리는 시간대(`morning`·`day`·`evening`·`night`)를 등록하세요. 시간대는 현지 시각 기준 아침 5시, 낮 10시, 저녁 17시, 밤 20시에 시작합니다. 해당 시간대 그림이 없으면 전체에서 고르며, 현재 아침·낮 그림은 아직 없습니다.
- **공급자 상태와 쿨다운**: 모든 시도 결과를 세션 메모리에 기록합니다(저장하지 않음). 한 번 실패는 일시적일 수 있으므로 무시하고, 연속 두 번부터 실패 횟수 × 1분(최대 15분) 동안 건너뜁니다. 프록시가 없는 Konachan·yande.re는 시도 전부터 `프록시 필요`로 표시됩니다. 사용자가 차단한 이미지나 비율이 맞지 않는 이미지는 공급자 실패로 세지 않습니다. 건너뛸 수 없는 공급자만 남으면 쿨다운을 무시하고 시도합니다.
- **미리 받아두기**: 탭이 보일 때만 동작하고, 소스·NSFW·비율·시간대 설정이 바뀌면 버립니다. 그 사이 차단한 이미지나 시간대가 바뀐 결과도 쓰지 않습니다.
- **Konachan(konachan.net)·yande.re**: 두 사이트 모두 Moebooru 기반이며 API가 CORS 헤더를 보내지 않으므로 **`VITE_FIX_CORS_API_URL` 프록시가 있어야만** 동작합니다. 프록시가 없으면 다른 실패한 공급자처럼 건너뜁니다. 익명 사용자에게는 `ratio:` 검색이 동작하지 않아 무작위 후보 5장을 받은 뒤 화면 비율에 가장 가까운 것을 고릅니다. 프록시는 `post.json`에 대해 `limit` 1–5와 `order:random`·`rating:s` 태그만 허용합니다.

## 사용자 이미지

설정 → 이미지 → 사용자 이미지에서 여러 파일을 추가할 수 있습니다. 파일은 서버로 업로드하지 않고 현재 브라우저의 IndexedDB에 저장되며, 추가하면 `사용자 이미지` 소스가 자동으로 활성화됩니다.

- 허용 형식: JPEG, PNG, WebP, AVIF
- 파일당 25MB, 최대 50개, 전체 250MB
- 디코딩할 수 없는 파일과 1억 픽셀을 초과하는 이미지는 거부
- 동일한 이름·크기·수정 시각의 중복 파일은 건너뜀
- 사용자 이미지는 세션 전용 `blob:` 주소를 사용하므로 원격 즐겨찾기·차단 목록에는 저장하지 않음
- 온라인 이미지를 즐겨찾기하면 원본 바이트를 별도 IndexedDB(이미지당 20MB, 전체 150MB)에 보관하며, 실패해도 즐겨찾기 자체는 그대로 유지됨

브라우저 데이터 삭제나 시크릿 모드 종료 시 이미지가 사라질 수 있으므로 원본 파일은 별도로 보관하세요.

## 단축키

| 키            | 동작                        |
| ------------- | --------------------------- |
| `R` / `Space` | 새 배경화면                 |
| `F`           | 전체 화면                   |
| `P`           | 자동 새로고침 일시정지/재개 |
| `S`           | 설정 열기                   |
| `←` / `→`     | 이전/다음 배경화면          |

입력란에 포커스가 있거나 이미지를 불러오는 중에는 충돌하는 단축키가 동작하지 않습니다. 툴바 버튼처럼 클릭해서 포커스가 남은 컨트롤에서는 그 컨트롤이 직접 쓰는 키(`Space`·`Enter`, 탭·슬라이더에서는 화살표)만 양보하고, 나머지 단축키는 그대로 동작합니다.

한글·가나 입력기가 켜져 있으면 `KeyboardEvent.key`가 조합된 문자를 보고하므로, 그런 경우에는 물리 키 위치(`KeyboardEvent.code`)로 대체합니다. Dvorak 같은 비 QWERTY 배열에서는 키에 인쇄된 글자가 우선합니다.

## 품질 검사

```bash
npm run lint          # Biome 린터
npm run format:check  # Biome 포매터 검사
npm run check         # 린트와 포맷을 한 번에
npm run typecheck
npm test
npm run build
npm audit
```

린트와 포맷은 모두 [Biome](https://biomejs.dev)이 담당합니다. 전체 규칙 프리셋(`preset: all`)을 켜고 필요한 곳만 `biome.json`에서 조정했습니다. ESLint와 Prettier는 제거했습니다.

`npm run format`으로 포맷을 적용할 수 있습니다. GitHub Actions(`.github/workflows/quality.yml`)가 `engines`가 허용하는 Node 22·24·26 각 라인의 최저 버전에서, 각 Node에 기본 포함된 npm으로 위 검사를 모두 실행합니다.

네트워크 요청에는 취소와 타임아웃이 적용되며, 설정 파일을 가져올 때 타입·범위·중복 위젯 ID를 검증합니다.

## 설계와 향후 확장

MoeMoe는 Waifu Downloader, Catgirl Downloader와 같은 이미지 수집 도구의 편의성과 Windows Spotlight의 잠금 화면 경험을 웹에서 결합합니다. 이번 버전에는 고해상도·비율 필터가 강한 Wallhaven SFW 공급자, 이미지 선호/제외 피드백, 즐겨찾기 갤러리를 추가했습니다.

다음 단계로는 데스크톱 래퍼를 통한 실제 Windows 잠금 화면/바탕 화면 적용, 로컬 폴더 공급자(File System Access API), 날씨와 연동한 오리지널 컬렉션(비 오는 날 그림 등), 아침·낮 시간대 오리지널 그림 추가를 고려할 수 있습니다. 브라우저만으로는 운영체제 잠금 화면을 직접 변경할 수 없으므로 이 기능은 별도 데스크톱 권한 모델이 필요합니다.

## 기술 스택

- React 19, TypeScript 7, Vite 8
- i18next / react-i18next
- Biome 2 (린트 + 포맷), Vitest 4

## 후원

프로젝트가 마음에 들면 [GitHub Sponsors에서 gaon12 후원하기](https://github.com/sponsors/gaon12)를 이용해 주세요.

## 라이선스

MIT. 자세한 내용은 [LICENSE](LICENSE)를 참고하세요.
