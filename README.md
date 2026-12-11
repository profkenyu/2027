# BEYOND THE KNOWN — 코드 안내

김건우 제20회 개인전 웹 작품의 파일 구성과 읽는 법을 정리한 문서입니다.
모든 페이지는 빌드 없이 그대로 열리는 정적 파일이며, 인터넷 주소(http)와 내려받은 폴더(file://) 양쪽에서 동작합니다.

## 1. 여정 (본편)

```
index ─ planet-01 ─ space-01 ─ planet-02 ─ space-02 ─ planet-03 ─ space-03
      ─ planet-04 ─ migration ─ arrival ─ terraform ─ end ─ (index)
```

| 파일 | 장면 | 코드가 있는 곳 |
| --- | --- | --- |
| `index.html` | 시작 화면. 오프닝(격납고 시점)과 START | 페이지 안 `<script type="module">` |
| `planet-01~03.html` | 행성 1~3 탐사 (로버, 관측 미션 4·6·5개) | 화면 틀만 페이지에, 장면은 `planet-engine.js` |
| `space-01~03.html` | 행성 간 항행. TR-T1 도킹, 순항, 감속 접근, 정지·분리 | 페이지 안 모듈 + `assets/transit-runtime/` |
| `planet-04.html` | 네 번째 행성. 분지 착륙, 탐사(미션 3개), 정착지 결정, 이륙 | 페이지 안 모듈 |
| `migration.html` | 이주 함대 TR-X01~X06의 출발과 편대 비행 (약 125초) | 페이지 안 모듈 |
| `arrival.html` | 도착 | `assets/runtime/settlement-*.js` |
| `terraform.html` | 정착지 건설 | `assets/runtime/settlement-*.js` (arrival 과 같은 파일) |
| `end.html` | 엔딩. 정착 이후의 전경 | 페이지 안 모듈 |

## 2. 보조 페이지와 독립 작품

| 파일 | 내용 |
| --- | --- |
| `field-archive.html` | 탐사 기록실. 관객이 남긴 관측 기록을 모아 봄 |
| `preview.html` | 탈것 도감. 그림은 `assets/preview/` |
| `guide.html` | 초보자를 위한 우주 탐사 가이드 (화면은 어둡게, 인쇄는 밝게) |
| `observe/` | 독립 작품 4점: `echo`, `fold`, `frame_drag`, `occlusion` (배경 #000000) |
| `voyage/` | 독립 작품 3점: `abyss`, `delay`, `transfer` (배경 #061029) |

## 3. 모든 페이지가 함께 쓰는 파일

| 파일 | 하는 일 |
| --- | --- |
| `venue.js` | 전시장 모드. `?venue=1` 로 켠다. index 에서 켜면 프로젝터(자동 시작, 엔딩 뒤 처음으로), 그 밖의 페이지에서 켜면 관람석(90초 무입력이면 UI가 물러나고 3분이면 처음 화면으로) |
| `site-ui.js` | 조용한 화면 UI(독립 작품에서 입력이 없으면 제목만 남김), 휴대폰 회전 안내, 다음 페이지 미리 받기(웹에서만) |
| `AGENTS.md` | 작업 규칙. 링크와 버튼에 장식용 화살표를 붙이지 않는다 |

## 4. 큰 스크립트 읽는 법

본편 페이지의 스크립트는 여러 소스 파일을 하나로 묶은 것이라 수만 줄입니다. 2026-12-11에 다음과 같이 정리했습니다.

- **머리말**: 각 페이지의 주 스크립트 맨 위에 이 장면이 무엇인지, 여정의 어디인지, 어떤 파일과 함께 쓰는지, 구역이 어떻게 나뉘는지를 적었습니다.
- **구역 표시**: 스크립트 안에는 두 종류의 구역이 번갈아 나옵니다. 구역마다 앞에 표시 줄이 있습니다.
  - `// ────── [외부 라이브러리] three.js r185 …` 원본 그대로 둔 구역입니다. 읽거나 고칠 필요가 없습니다.
  - `// ────── [전시 코드] …` 이 작품을 위해 쓴 코드입니다. 서식을 한 가지 규칙으로 정리했습니다.
- **원래 소스 파일**: 전시 코드 안의 `// works/candidate/rover-contact.js` 같은 줄은 원래 소스 파일이 시작하는 자리입니다. 에디터에서 `works/` 로 검색하면 모듈 목록이 됩니다.
- **서식 규칙**: Prettier 3 (한 줄 100자, 들여쓰기 2칸, 객체 속성 이름의 따옴표는 그대로). 정리 전후의 구문 트리가 같은지 파일마다 자동으로 확인했으므로 동작은 바뀌지 않았습니다.

쓰인 외부 라이브러리: three.js r185 (WebGL, 행성 1~3은 WebGPU 빌드), Tone.js 15.1 (소리), anime.js (오프닝·UI 움직임).

## 5. 파일 이름 규칙

- `assets/<장면>/<high|mid|low>-<해시>.js|.json` 은 화질 단계별 3D 모델입니다. 같은 내용이 `.json`(웹에서 읽음)과 `.js`(file:// 에서 읽음) 두 벌로 있습니다.
- `assets/runtime/settlement-<해시>.js`, `assets/transit-runtime/runtime-<해시>.js` 의 16자리는 내용의 SHA-256 앞부분입니다. 내용을 바꾸면 이름도 바꾸고, 그 이름을 부르는 페이지(arrival·terraform 또는 space-01~03)도 함께 고칩니다.
- `planet-engine.js?v=<해시>` 의 `v` 값도 같은 방식입니다 (planet-01~03 에서 부름).
- `assets/transit-runtime/` 은 three.js 와 Tone.js 만 묶은 라이브러리 파일이라 정리 대상에서 뺐습니다.

## 6. 화질 단계와 시험용 주소

- 화질은 기기에 따라 `high / mid / low` 로 정해집니다. 휴대폰은 low. 주소에 `?quality=low` 처럼 붙이면 강제로 바꿀 수 있습니다.
- WebGPU 가 없으면 행성 1~3은 WebGL2 저사양 경로로 돌아갑니다 (`?gpu=webgl` 로 강제).
- `?test` 를 붙이면 자동 시간 진행이 멈추고 시험용 손잡이가 열립니다: `CANDIDATE.advance(초)` (planet-04), `FIRST_DAWN.seek(초)` (arrival·terraform), `BTK_ENDING.seek(초)` (end), `BTK_SPACE.seek(초)` (space-01~03), `__ARTWORK__.advance(초)` (독립 작품).
