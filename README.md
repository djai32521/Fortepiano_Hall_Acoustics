# 🎹 포르테피아노 콘서트홀 음향 (Fortepiano Hall Acoustics)

> **Google AI Studio · Gemini API**와 Three.js·Web Audio로 만든 무료 좌석별 음향 시뮬레이터
> 가상의 3D 콘서트홀에서 좌석을 클릭하면 그 자리에서 들리는 포르테피아노 소리(직접음·초기 반사음·잔향)로 실시간으로 바뀌고, Gemini가 그 좌석의 소리를 해설하거나 취향에 맞는 좌석을 추천합니다.

**🔗 바로 사용하기:** https://djai32521.github.io/Fortepiano_Hall_Acoustics/
**🧪 API 키 없이 체험:** https://djai32521.github.io/Fortepiano_Hall_Acoustics/?demo

![포르테피아노 콘서트홀 음향 화면](docs/demo_ko.png)

## 주요 기능

| 기능 | 설명 |
|---|---|
| 🏛️ 3D 콘서트홀 | 가상의 슈박스형 실내악 홀 ‘클랑발트 홀’(24×17×42 m, 594석, 발코니 포함). 전체 보기 / 좌석 시점 / 무대 시점 |
| 🎹 소리 직접 합성 | 녹음 파일 0개. 비조화 배음·2현 디튠·가죽 해머 노이즈로 포르테피아노 음색을 수식으로 생성 |
| 🔊 좌석별 오렐리제이션 | 이미지 소스법 초기 반사음(최대 12탭, 지연·팬·필터) + 합성 임펄스 응답 컨볼루션 잔향 |
| 📐 음향 지표 | 거리, 직접음 도달, 음압 강도 G, 명료도 C80, 직접/잔향 비, ITDG, 측방 에너지 LEF, 방위, RT60 |
| 🌈 좌석 히트맵 | 좌석 점수·G·C80·ITDG·LEF로 594석을 색칠, 첫 반사음 경로를 3D 광선으로 표시 |
| 📈 에코그램 | 직접음 이후 200ms의 반사음(1~3차)과 잔향 곡선 |
| 🅰️🅱️ A/B 비교 | 연주 중에 두 좌석을 번갈아 들으며 비교 |
| 🤖 AI 음향 해설가 | Gemini가 좌석 지표를 읽고 한 줄 평·5개 항목 점수·감상 팁·어울리는 곡을 JSON으로 반환 |
| 🎟️ AI 좌석 추천 | “손이 보이고 선명한 자리, 9만 원 이하”처럼 말하면 후보 좌석 중에서 골라 줌 |
| 🏗️ 홀 설정 | 벽 마감(목재·석고·벨벳), 관객 점유율, 피아노 뚜껑 → Sabine 식으로 RT60 재계산 |
| 🌐 한국어 / English | 기본 한국어, 상단 버튼으로 전환 (`?lang=en`) |
| 🔒 개인정보 | 서버 없음. API 키는 브라우저 localStorage에만 저장 |

## 사용 방법

1. [Google AI Studio](https://aistudio.google.com/apikey)에서 **Get API key** → 무료 API 키를 발급합니다.
2. 앱 오른쪽 위 **API 키** 버튼을 눌러 키를 붙여넣고 저장합니다. (기본 모델: `gemini-2.5-flash`)
3. **▶ 연주 듣기**를 누르고(브라우저 정책상 첫 소리는 클릭으로 시작), 3D 홀에서 좌석을 클릭해 보세요.
4. **직접음만 / 홀 음향**을 번갈아 눌러 홀이 더해 주는 울림을 비교하고, A/B 슬롯에 좌석을 넣어 전환합니다.
5. **이 좌석 해설**, **AI 좌석 추천**으로 Gemini의 설명을 받습니다. (키가 없으면 `?demo`에서 내장 규칙 해설로 체험)

## 핵심 코드 1 — 좌석 지표를 Gemini 구조화 출력으로 해설

```js
const ANALYSIS_SCHEMA = {
  type: "OBJECT",
  properties: {
    verdict: { type: "STRING" },
    scores: { type: "OBJECT", properties: {
      clarity: { type: "INTEGER" }, warmth: { type: "INTEGER" }, intimacy: { type: "INTEGER" },
      envelopment: { type: "INTEGER" }, balance: { type: "INTEGER" } } },
    summary: { type: "STRING" },
    tips: { type: "ARRAY", items: { type: "STRING" } },
    repertoire: { type: "STRING" }
  },
  required: ["verdict", "scores", "summary", "tips", "repertoire"]
};
const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent`, {
  method: "POST",
  headers: { "Content-Type": "application/json", "x-goog-api-key": API_KEY },
  body: JSON.stringify({
    contents: [{ role: "user", parts: [{ text: `좌석 지표: ${JSON.stringify(seatMetrics)} ...` }] }],
    generationConfig: { responseMimeType: "application/json", responseSchema: ANALYSIS_SCHEMA }
  })
});
```

## 핵심 코드 2 — 좌석 하나의 소리 만들기 (Web Audio)

```js
// 직접음: 거리 감쇠 + 공기 흡수(로우패스) + 방위(팬)
dGain.gain.value = Math.sqrt(directEnergy) * scale;
dFilt.frequency.value = metrics.hfCut;
dPan.pan.value = Math.sin(metrics.az * Math.PI / 180) * 0.85;
// 초기 반사음: 이미지 소스마다 DelayNode → Gain → StereoPanner
taps[i].dl.delayTime.value = reflection.delay;      // (반사 경로 − 직접 경로) / 343 m/s
taps[i].g.gain.value = reflection.amp * omni;       // 벽 반사계수 × 거리비
// 잔향: Sabine RT60으로 만든 2대역 지수 감쇠 노이즈 IR을 ConvolverNode에
conv.buffer = makeIR(ctx, RT60, RT60low, RT60high);
```

음향 지표는 **이미지 소스법**(1~3차 반사), **Barron의 수정 이론**(G·C80), **Sabine 식**(RT60)을 쓴 교육용 간이 모델입니다. 실제 홀 설계나 좌석 판매 판단에는 쓰지 마세요.

## 로컬 실행

빌드 과정이 없는 순수 HTML/CSS/JS 앱입니다. ES 모듈을 쓰므로 `file://`이 아닌 로컬 서버로 여세요.

```bash
git clone https://github.com/djai32521/Fortepiano_Hall_Acoustics.git
cd Fortepiano_Hall_Acoustics
npx serve .        # 또는 python -m http.server 8080
```

## 파일 구조

```
index.html     화면 구조 + SEO 메타태그 + JSON-LD + three.js importmap(0.170.0 고정)
app.js         3D 홀(Three.js), 좌석 선택·히트맵·광선, 에코그램, Gemini 해설/추천, 데모 해설
acoustics.js   홀 치수, 좌석 배치, 이미지 소스 반사, Barron G·C80, Sabine RT60, 좌석 점수
piano.js       포르테피아노 음색 합성, 곡 데이터(퍼블릭 도메인 작품 직접 입력), 공간 음향 렌더링
i18n.js        한국어/영어 문구
styles.css     스타일 (반응형)
```

## 시리즈: Google AI Studio로 만드는 AI 앱 17선

12번째 앱입니다. 전체 목록은 [첫 번째 앱 README](https://github.com/djai32521/Expense_Receipts_Analytics)와 블로그에서 볼 수 있습니다.

## 라이선스

MIT · 홀 이름(클랑발트 홀)과 악기 모델은 가상이며, 곡은 바흐·모차르트·베토벤의 퍼블릭 도메인 작품을 직접 입력·편곡해 브라우저에서 합성합니다.

---

### English

**Fortepiano Hall Acoustics** — a serverless web app built with Google AI Studio (Gemini API), Three.js and the Web Audio API. Click any of the 594 seats in a fictional 3D shoebox hall and the synthesized fortepiano (no recordings) is re-rendered for that seat: direct sound, image-source early reflections and a synthetic convolution reverb. Metrics (G, C80, ITDG, LEF, RT60) are shown as a heatmap and echogram, and Gemini explains how a seat sounds or recommends one from a plain-language description of your taste. Korean by default, English via the top-right toggle; try `?demo` without an API key.
