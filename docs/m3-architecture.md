# M3: System Architecture (đề xuất, chờ duyệt)

Căn cứ: [game-rules-spec.md](file:///e:/GAME%20meono/docs/game-rules-spec.md) v1.0, đã xác nhận.

---

## 1. Chọn công nghệ

### 1.1 Đánh giá phương án server realtime

| Phương án | Realtime | Ổn định / reconnect | Mở rộng | Độ phức tạp | Chi phí | Bảo trì |
|---|---|---|---|---|---|---|
| **Node.js + Socket.IO** | Tốt | Có sẵn ack, tự kết nối lại, fallback sang long-polling | Một instance đủ cho hàng nghìn phòng. Khi cần thì chia phòng theo room code. | Thấp | Rẻ (1 container) | Hệ sinh thái lớn |
| Node.js + `ws` thuần | Tốt | Phải tự viết ack và reconnect | Như trên | Trung bình | Rẻ | Phải tự duy trì protocol |
| Colyseus | Tốt | Có sẵn room và reconnect | Tốt | Trung bình | Rẻ | Cơ chế đồng bộ schema phát chung state, nên che bài riêng (hidden info) phải dùng `@filter`, khá vướng |
| Cloudflare Durable Objects | Rất tốt (mỗi phòng một actor) | Tốt, có hibernation | Rất tốt | Trung bình–cao | Rất rẻ | Phụ thuộc nhà cung cấp, runtime bị giới hạn |
| Elixir / Phoenix Channels | Rất tốt | Rất tốt | Rất tốt | Cao (phải học thêm ngôn ngữ) | Rẻ | Engine không dùng chung được với client |

### 1.2 Stack đề xuất

| Lớp | Lựa chọn | Lý do |
|---|---|---|
| Ngôn ngữ | **TypeScript** (monorepo pnpm) | Client và server dùng chung engine, type và protocol. Client chỉ dùng engine để kiểm tra trước (preview), quyền quyết định kết quả vẫn thuộc server. |
| Engine | Package `@ek/engine`: TS thuần, không I/O | Kiểm thử thuần bằng Vitest, chạy được trong mọi runtime. Sau này có thể chuyển sang Durable Objects mà không phải viết lại. |
| Server | **Node.js 22 + Fastify (HTTP) + Socket.IO 4** | Mỗi phòng là một actor trong bộ nhớ, xử lý tuần tự. Socket.IO có sẵn ack (giúp chống gửi lặp), reconnect, và fallback cho mạng di động. |
| Validation | **Zod** cho mọi payload | Không tin bất kỳ dữ liệu nào từ client |
| Client | **React 19 + Vite + Zustand + Framer Motion**, CSS Modules | Giao diện game nhiều component và animation lá bài. Vite build ra SPA tĩnh, không cần SSR. |
| DB | **PostgreSQL + Drizzle ORM** | Lưu phòng, session, log sự kiện để khôi phục khi server khởi động lại. Có gói free tier (Neon/Supabase). |
| Cache | Không có trong MVP | Một instance là đủ. Khi chạy nhiều instance mới thêm Redis (adapter Socket.IO, định tuyến phòng). |
| Deploy | 1 Docker container (Fly.io / Railway / Render) phục vụ cả API, WS và file tĩnh; Postgres dịch vụ ngoài | Ít thành phần, rẻ, một domain duy nhất nên không vướng CORS |

---

## 2. Kiến trúc tổng thể

```mermaid
flowchart LR
    subgraph Client["Browser (React SPA)"]
        UI["UI components"] --> Store["Zustand store (PlayerView)"]
        Store --> Sock["Socket client"]
    end
    subgraph Server["Node.js process"]
        HTTP["Fastify REST: create/check room"]
        GW["Socket.IO gateway: auth, zod validation, rate limit"]
        RM["RoomManager"]
        RA["RoomActor (1 per room, serial queue)"]
        ENG["@ek/engine (pure)"]
        PROJ["Projector: state to PlayerView"]
        TMR["Timer service"]
        PERS["Persistence: event log + snapshot"]
    end
    DB[("PostgreSQL")]
    Sock <--> GW
    GW --> RM --> RA
    RA --> ENG
    RA --> PROJ --> GW
    RA --> TMR
    RA --> PERS --> DB
    HTTP --> RM
```

Các nguyên tắc chính:
1. **Server-authoritative:** client chỉ gửi *ý định*, ví dụ `PLAY_CARDS {cardIds}`. Server kiểm tra hợp lệ, xử lý, rồi phát ra các *event*.
2. **Che thông tin ẩn bằng projection:** state đầy đủ không bao giờ rời server. Mỗi người nhận một `PlayerView` riêng, tạo bởi `project(state, playerId)`.
3. **Xử lý tuần tự trong mỗi phòng:** mọi lệnh của một phòng vào chung một hàng đợi, nên không có race condition.
4. **RNG phía server:** dùng `crypto.randomInt`. Thứ tự chồng bài không bao giờ được gửi đi.

---

## 3. Game Engine (`@ek/engine`)

### 3.1 Module

| Module | Trách nhiệm |
|---|---|
| `CardRegistry` | Đăng ký `CardDefinition` (type, icon, count theo profile, `nopeable`, `playableAlone`) và `CardBehavior` |
| `RuleProfile` | Cấu hình bộ bài và tham số luật. Expansion sẽ thêm profile mới cùng card mới. |
| `DeckManager` | Dựng bộ bài theo profile, chia bài, chèn EK, các thao tác draw / peek / insertAt |
| `ShuffleEngine` | Fisher–Yates dùng RNG được inject vào (seed được trong test) |
| `PlayerManager` | Thứ tự chỗ ngồi, còn sống hay đã loại, tay bài, người kế tiếp |
| `TurnManager` | Người đang đi, `turnsRemaining`, chuyển lượt |
| `ActionValidator` | Kiểm tra quyền: đúng phase, đúng người, có lá đó, combo hợp lệ, mục tiêu hợp lệ |
| `EffectResolver` | **Effect stack** cùng `PendingAction` và ReactionWindow (Nope) |
| `GameStateManager` | Hàm reducer: `apply(state, command, ctx) → { state, events }` |
| `WinConditionHandler` | Xử lý loại người chơi, kiểm tra còn 1 người thì kết thúc |
| `EventDispatcher` | Phát `DomainEvent[]`, mỗi event gắn nhãn hiển thị (`public` / `private:playerId`) |

### 3.2 Hiệu ứng là plugin, không hardcode

```ts
interface CardBehavior {
  type: CardType;
  canPlay(ctx: PlayContext): ValidationResult;   // phase, target...
  needsTarget?: TargetSpec;
  nopeable: boolean;
  resolve(ctx: ResolveContext): EffectStep[];    // trả về các bước, không mutate trực tiếp
}
// Combo cũng là behavior: PairCombo, TripleCombo, FiveDifferentCombo
```

`EffectStep` là các bước nhỏ, có thể ghép lại với nhau: `ShuffleDeck`, `PeekTop(n)`, `EndTurns(n)`, `SetNextTurns(2)`, `RequestChoice(player, kind)`, `TransferCard`... Khi cần chờ người chơi phản hồi (Favor, đặt EK), engine lưu một `AwaitingInput` vào state và dừng lại cho đến khi lệnh phản hồi tới. Muốn thêm lá mới chỉ cần thêm một behavior, không phải sửa vòng lặp lượt.

### 3.3 Phase của state

`Lobby → Playing{ AwaitingAction | ReactionWindow | AwaitingInput(kind) | ResolvingDraw } → GameOver`

Mỗi lệnh chỉ hợp lệ ở một số phase nhất định. `ActionValidator` tra theo bảng `phase × commandType`.

---

## 4. Networking

### 4.1 Bao gói lệnh (envelope)

```ts
// client → server
{ commandId: uuid, roomCode, expectedVersion: number, type, payload }
// server → client
{ version: number, events: VisibleEvent[], view?: PlayerView }   // view gửi kèm khi resync
```

- **Chống gửi lặp:** server nhớ `commandId` của mỗi người (LRU 200 mục). Lệnh trùng thì trả lại kết quả ack cũ, không xử lý lại.
- **Thứ tự sự kiện:** mỗi phòng có `version` tăng đơn điệu. Client thấy `version` bị nhảy cóc thì gửi `REQUEST_SYNC` để lấy snapshot.
- **Đồng bộ lạc quan:** `expectedVersion` sai thì lệnh bị từ chối với mã `STALE`. Riêng `NOPE` được nới lỏng: chỉ cần cửa sổ phản hồi vẫn còn mở.
- **Rate limit:** tối đa 20 lệnh/giây mỗi socket.

### 4.2 Danh sách event chính

| Client → Server | Server → Client |
|---|---|
| `room:join`, `room:leave`, `lobby:ready`, `lobby:kick`, `lobby:start`, `lobby:setFirstPlayer` | `room:state`, `room:playerJoined/Left/Connection`, `room:hostChanged` |
| `game:playCards`, `game:nope`, `game:pass`, `game:draw` | `game:cardsPlayed`, `game:reactionWindow{endsAt}`, `game:noped`, `game:effectResolved` |
| `game:respondFavor`, `game:placeKitten{index}`, `game:chooseFromDiscard`, `game:nameCard` | `game:cardDrawn` (lá cụ thể chỉ gửi cho người bốc; người khác chỉ thấy "đã bốc 1 lá") |
| `sync:request` | `game:future` (riêng người xem), `game:kittenPlaced` (công khai, **không có vị trí**), `game:playerEliminated`, `game:over` |

### 4.3 Dữ liệu mỗi người được nhận (`PlayerView`)

| Dữ liệu | Bản thân | Người khác |
|---|---|---|
| Tay bài | Danh sách lá đầy đủ | **Chỉ số lượng** |
| Chồng bài bốc | Số lá | Số lá |
| Thứ tự chồng bài, vị trí EK | ❌ | ❌ |
| 3 lá See the Future | Chỉ người đánh, chỉ lúc đó | ❌ |
| Lá nhận được qua Favor / Đôi | Người cho và người nhận | Chỉ thấy "đã chuyển 1 lá" |
| Chồng bỏ | Đầy đủ (thông tin công khai) | Đầy đủ |
| Ai còn Nope | ❌ | ❌ |

Lá bài được gửi cho client dưới dạng `instanceId` ngẫu nhiên mỗi ván, kèm `type`. Không dùng ID tuần tự, vì ID tuần tự có thể làm lộ vị trí lá trong chồng bài.

### 4.4 Session và reconnect
- Khi join, server tạo `sessionToken` (32 byte ngẫu nhiên, base64url). DB chỉ lưu **SHA-256** của token.
- Client lưu token vào `localStorage` theo khóa `ek:session:<roomCode>`, và gửi trong phần `auth` lúc bắt tay Socket.IO.
- Reconnect: server nhận ra session, gắn lại vào chỗ ngồi cũ, rồi gửi `PlayerView` đầy đủ kèm thời điểm hết hạn của các timer.
- Một session chỉ có một socket hoạt động. Mở tab mới thì tab cũ bị ngắt với lý do `REPLACED`.

### 4.5 Phòng và lobby

| Tình huống | Xử lý |
|---|---|
| Room code | **6 ký tự**, bảng 31 ký tự không dễ nhầm (`ABCDEFGHJKMNPQRSTUVWXYZ23456789`), khoảng 887 triệu tổ hợp. **Không phân biệt hoa thường.** Kiểm tra trùng trước khi cấp. Join URL: `/{code}`. |
| Trùng nickname | Từ chối và gợi ý tên khác (`Nam (2)`). Không phân biệt hoa thường, có trim khoảng trắng, độ dài 1–20. |
| Phòng đầy / đã bắt đầu | Lỗi `ROOM_FULL` / `GAME_IN_PROGRESS`, trừ trường hợp có session hợp lệ (reconnect). |
| Host mất kết nối | Chờ 30 giây, sau đó chuyển quyền Host cho người đang kết nối và vào phòng sớm nhất. |
| Người chơi rời phòng | Ở lobby: xóa khỏi phòng. Đang chơi: xử như bị loại (bài vào chồng bỏ). EK lấy ra khỏi chồng bài để giữ số EK bằng số người − 1 (xem câu hỏi A3). |
| Phòng không còn ai | Xóa sau 10 phút (TTL). |
| Kết thúc ván | Màn kết quả, sau đó "Chơi lại" đưa mọi người về lobby và giữ nguyên phòng. |

---

## 5. Persistence và DB (PostgreSQL)

```mermaid
erDiagram
    rooms ||--o{ room_players : has
    room_players ||--o{ player_sessions : has
    rooms ||--o{ matches : hosts
    matches ||--o{ match_players : has
    matches ||--o{ game_events : logs
    card_definitions ||--o{ asset_metadata : illustrated_by
    rooms { uuid id PK; varchar code UK; varchar status; uuid host_player_id; int max_players; timestamptz created_at; timestamptz expires_at }
    room_players { uuid id PK; uuid room_id FK; varchar nickname; int seat; bool is_ready; bool is_connected; timestamptz joined_at; timestamptz left_at }
    player_sessions { uuid id PK; uuid room_player_id FK; bytea token_hash UK; timestamptz last_seen_at; timestamptz revoked_at }
    matches { uuid id PK; uuid room_id FK; varchar rule_profile; varchar status; uuid winner_player_id; jsonb snapshot; int version; timestamptz started_at; timestamptz ended_at }
    match_players { uuid match_id FK; uuid room_player_id FK; int seat; int eliminated_order; timestamptz eliminated_at }
    game_events { bigint id PK; uuid match_id FK; int version; varchar type; uuid actor_id; jsonb payload; timestamptz created_at }
    card_definitions { varchar card_type PK; varchar icon; bool nopeable; bool playable_alone; varchar expansion }
    asset_metadata { varchar asset_id PK; varchar card_type FK; varchar filename; int width; int height; varchar status }
```

- `game_events` lưu **đầy đủ** dữ liệu, kể cả phần ẩn. Bảng này chỉ server đọc, dùng để khôi phục ván và debug. Snapshot được ghi sau mỗi 20 event.
- `card_definitions` và `asset_metadata`: nguồn chính là code và `asset-manifest.json`, được seed vào DB khi deploy để phục vụ thống kê và admin. Client chỉ đọc file manifest tĩnh.

---

## 6. UI/UX

| Màn hình | Nội dung chính |
|---|---|
| Home | Ô nhập nickname, nút "Tạo phòng", ô nhập room code và nút "Vào phòng" |
| Create Room | Tạo xong chuyển thẳng vào lobby, kèm thông báo đã copy link |
| Join (`/{code}`) | Kiểm tra phòng, nhập nickname nếu chưa có, hiển thị lỗi thân thiện (phòng đầy / đã bắt đầu / không tồn tại) |
| Lobby | Room code, nút Copy code / Copy link / Share (Web Share API trên mobile), danh sách người chơi (Host 👑, chấm trạng thái kết nối, Ready), số người / tối đa, nhãn profile (luật nhà khi 10 người), nút Start chỉ hiện cho Host và chỉ bật khi ≥ 2 người và tất cả đã Ready |
| Game Board | Xem bên dưới |
| Result | Người thắng, thứ tự bị loại, nút Chơi lại / Rời phòng |

**Game Board**
- **Desktop:** đối thủ xếp quanh một bàn hình bầu dục (avatar, nickname, số lá, nhãn "×2 lượt", trạng thái kết nối hoặc đã loại). Chồng bài bốc (có số lá) và chồng bỏ ở giữa. Panel lịch sử hành động ở bên phải. Tay bài xếp hình quạt ở dưới.
- **Mobile (dọc):** dải đối thủ cuộn ngang ở trên, chồng bài ở giữa, tay bài dạng quạt cuộn ngang ở dưới, lịch sử hành động trong drawer.
- **Luồng đánh bài:** chạm lá để chọn (chọn được nhiều lá). Thanh hành động hiện các cách đánh hợp lệ cho lựa chọn hiện tại (Play / Play as Pair / Triple / Five). Nếu cần mục tiêu thì sáng các đối thủ hợp lệ. Bấm Xác nhận.
- **Cửa sổ Nope:** thanh đếm ngược toàn màn hình kèm nút NOPE lớn (sáng lên khi có lá Nope). Mỗi lần ai đó Nope sẽ có hiệu ứng "NOPE!/YUP!".
- **Defuse:** modal hiện lá EK cùng thanh trượt vị trí (Top … Bottom), có nút nhanh Top / Bottom / Random.
- Mặt lá in chữ Tây Ban Nha, nên mỗi lá có tooltip hoặc nhấn giữ để xem tên và hiệu ứng bằng tiếng Việt.

---

## 7. Cấu trúc repo

```
/apps/web        React client (public/assets, asset-manifest.json)
/apps/server     Fastify + Socket.IO, RoomActor, persistence
/packages/engine Pure rules engine + tests
/packages/protocol Zod schemas, event types (shared)
/tools/asset-extract  Python (PyMuPDF + Pillow) extraction scripts
/docs
```

---

## 8. Roadmap

| M | Mục tiêu | Công việc / Deliverables | Acceptance Criteria | Phụ thuộc | Rủi ro |
|---|---|---|---|---|---|
| M1 ✅ | Phân tích PDF và chốt luật | Báo cáo phase 1, `game-rules-spec.md` | Đã duyệt | – | – |
| M2 | Asset | Script trích xuất, 56 mặt trước, 1 mặt sau, manifest, contact sheet, báo cáo | 56/56 lá, đúng tỷ lệ, không mất viền, có kiểm tra hash, các lá nghi vấn được đánh dấu | M1, terminal hoạt động, đủ file PDF | PDF chỉ có ảnh độ phân giải thấp; bản quyền |
| M3 | Kiến trúc | Tài liệu này, khung monorepo, CI (lint, test) | Được duyệt, repo build được | M1 | Chọn sai stack (đã giảm rủi ro nhờ engine thuần) |
| M4 | Phòng và lobby | REST tạo/kiểm tra phòng, gateway WS, session, lobby realtime | Xử lý đủ các tình huống ở mục 4.5, có test tích hợp | M3 | Edge case khi reconnect |
| M5 | Engine lõi | Deck, Turn, Player, Validator, reducer, Draw, EK, Defuse, thắng/thua | Test chơi ngẫu nhiên 10 000 ván không lỗi, giữ đúng các bất biến (tổng 56 lá, số EK) | M3 | Thiết kế state sai |
| M6 | Hiệu ứng lá | Behavior của 8 lá, 3 combo, chuỗi Nope, Attack/Skip | Mỗi luật trong spec có ít nhất một test; coverage engine ≥ 90% | M5 | Timing của Nope |
| M7 | Đồng bộ | Projector, version, chống gửi lặp, timer, reconnect giữa ván, khôi phục từ DB | Test bảo mật: không payload nào làm lộ bài người khác hoặc thứ tự chồng bài; kill server rồi khôi phục được | M4–M6 | Rò rỉ thông tin ẩn |
| M8 | UI | 6 màn hình, animation, responsive | Chơi trọn ván trên Chrome/Safari/Firefox, cả desktop và mobile 360px | M2, M7 | Hiệu năng mobile |
| M9 | Kiểm thử | Playwright E2E nhiều người, load test 200 phòng, chaos test (ngắt mạng) | Không có bug P0/P1 | M8 | – |
| M10 | Deploy | Docker, Fly.io, Postgres, HTTPS/WSS, giám sát (Sentry), backup | Lên production, uptime check | M9 | Chi phí, tên miền |

---

## 9. Quyết định cần bạn duyệt

| # | Câu hỏi | Đề xuất |
|---|---|---|
| A1 | Stack: TS monorepo, React + Vite, Node + Fastify + Socket.IO, Postgres + Drizzle | Đồng ý? |
| A2 | Room code **không phân biệt hoa thường, kiểu `K7MPQ2`** thay vì kiểu `eZrwau` | Dễ đọc qua điện thoại hay lời nói, ít gõ nhầm |
| A3 | Người **rời ván giữa chừng**: lấy 1 EK ra khỏi chồng bài để giữ số EK bằng số người − 1? Luật gốc không đề cập. | Có. Nếu không lấy ra thì ván vẫn kết thúc, nhưng sẽ dư EK. |
| A4 | Hosting: Fly.io (khoảng 5 USD/tháng) + Neon Postgres free tier | Đồng ý? |
| A5 | Giao diện tiếng Việt, kiến trúc sẵn sàng i18n (thêm tiếng Anh sau) | Đồng ý? |
| A6 | Tham số timeout mặc định ở mục 9 của spec | Giữ nguyên? |
