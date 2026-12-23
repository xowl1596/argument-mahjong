# 증강 마작

실제 탁자에서 치는 4인 리치마작에 능력을 더하는 웹 앱입니다. 능력 뽑기, 뽑기권, 사용 횟수, 점수를 관리합니다.

## 바로 쓰기

`docs/index.html`을 브라우저로 엽니다. 파일 하나에 모두 들어 있어 웹 서버가 필요 없습니다.

- **한 기기로 넷이 쓰기**: 인터넷 없이도 됩니다.
- **방 만들기**: 방장 기기가 게임을 관리하고, 나머지는 방 코드나 QR로 들어옵니다. 다른 폰에서도 이 앱을 열 수 있어야 하므로 GitHub Pages 같은 인터넷 주소로 접속합니다.

기기끼리는 WebRTC로 직접 연결합니다. 처음 서로를 찾을 때만 [PeerJS](https://peerjs.com)의 공개 중계를 씁니다. 방장이 앱을 닫으면 게임이 멈추고, 다시 열어 '하던 게임 이어서 하기'를 누르면 이어집니다.

## 고치기

```sh
npm install
npm run dev      # 고치면서 보기
npm test         # 규칙 테스트
npm run build    # docs/index.html 만들기
```

| 위치 | 내용 |
| --- | --- |
| `src/data/abilities.json` | 능력 목록. 이름, 효과, 횟수는 여기만 고치면 됩니다. |
| `src/data/abilities.ts` | 앱이 직접 처리하는 능력(은행 점수, 봉인 등)의 이름과 금액 |
| `src/data/rules.json` | '능력과 규칙'에 보이는 규칙 글 |
| `src/game/engine.ts` | 게임 진행과 기본 설정(뽑기권 가격 등) |
| `src/game/score.ts` | 점수 계산 |
| `src/net/` | 기기 사이 연결 |

## GitHub Pages

저장소 Settings → Pages에서 `main` 브랜치의 `/docs` 폴더를 고르면 `docs/index.html`이 공개됩니다. 앱을 고친 뒤에는 `npm run build`로 다시 만들어 함께 커밋해야 주소에 반영됩니다.
