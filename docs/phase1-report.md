# Exploding Kittens Online: Báo cáo Giai đoạn 1

Phạm vi: đọc 3 file PDF, phân tích luật, phân tích asset, đánh giá chế độ 2–10 người, liệt kê điểm cần xác nhận.
**Chưa** thiết kế kiến trúc, **chưa** trích xuất asset.

Nguồn đã dùng:
- **[R1]** Ảnh luật "The Rules – Original Edition" (bản Việt, Boardgame.vn 2016)
- **[R2]** Ảnh "Field Guide" (bản Việt)
- **[P1] [P2]** 2 file PDF gửi kèm trong chat (mỗi file 4 trang)
- **[P3]** [9_PDFsam_exploding-kittens-v1.2-es-ktv.pdf](file:///e:/code%20meo%20no/9_PDFsam_exploding-kittens-v1.2-es-ktv.pdf) (6 trang)

> [!NOTE]
> 3 file PDF chỉ chứa **ảnh lá bài** (bản print-and-play tiếng Tây Ban Nha của @juanktv, phiên bản v1.2, ghi "Edición Original"). Không file nào có **văn bản luật**. Vì vậy nguồn luật duy nhất là 2 ảnh R1 và R2. Chữ ghi trên mặt lá bài chỉ dùng để đối chiếu.

---

## 1. Phân tích PDF

### 1.1 Bố cục chung (giống nhau ở cả 3 file)
- Khổ giấy A4 dọc. Mỗi trang là một lưới **3×3 = 9 lá**, có dấu cắt màu tím ở các góc ô và dấu căn lề màu xanh/đen ở mép trang.
- Trang lẻ là **mặt trước**, trang chẵn là **mặt sau**. File được dàn để in 2 mặt, lật theo cạnh dài.
- Mặt trước: mỗi lá có viền bo góc, nền trắng bên ngoài viền, giữa các lá có khe trắng.
- Mặt sau: nền đỏ **tràn liền** giữa các ô (full bleed, không có khe). Muốn tách từng lá thì phải cắt theo dấu cắt.
- Hướng: mọi lá đều **đứng thẳng**. Dòng chữ lật ngược ở cuối lá là thiết kế đối xứng xoay 180° của bài thật, **không phải** lá bị xoay sai. Vì vậy không cần chỉnh hướng.
- Ngoài lá bài, trang còn có các phần thừa: watermark "@juanktv", avatar nhỏ, logo "Exploding Kittens" ở đầu trang 1 của P1, và các dấu cắt. Những phần này **không phải lá bài**.

### 1.2 Bản đồ trang
Thứ tự ô đánh số theo hàng: r1c1 … r3c3.

| File | Trang | Loại | Nội dung (tên Tây Ban Nha → chuẩn hóa) |
|---|---|---|---|
| P1 | 1 | Front | 4 × Gatito Explosivo (Exploding Kitten, 4 tranh khác nhau) · 5 × Desactiva (Defuse: puntero láser, caricias de vientre, terapia gatuna, flatulencia 3:00 AM, yoga gatuno) |
| P1 | 2 | Back | 9 mặt sau |
| P1 | 3 | Front | 1 × Desactiva (sándwich de menta gatuna) · 5 × Nop (Nope) · 3 × Ver el Futuro (See the Future) |
| P1 | 4 | Back | 9 mặt sau |
| P2 | 1 | Front | 2 × Ver el Futuro · 4 × Salta (Skip) · 3 × Ataca (Attack) |
| P2 | 2 | Back | 9 mặt sau |
| P2 | 3 | Front | 1 × Ataca · 4 × Baraja (Shuffle) · 4 × Favor |
| P2 | 4 | Back | 9 mặt sau |
| P3 | 1 | Front | 4 × Gato Patata Peludo (Hairy Potato Cat) · 4 × Vómito Arco Iris (Rainbow-Ralphing Cat) · 1 × Tacocat |
| P3 | 2 | Back | 9 mặt sau |
| P3 | 3 | Front | 3 × Tacocat · 4 × Gatomelón (Cattermelon) · 2 × Gato Barba (Beard Cat) |
| P3 | 4 | Back | 9 mặt sau |
| P3 | 5 | Front | 2 × Gato Barba (chỉ dùng hàng 1, cột 1–2; phần còn lại của trang để trống) |
| P3 | 6 | Back | 2 mặt sau, nằm ở **cột 2–3** (đảo vị trí để khớp khi in 2 mặt) |

### 1.3 Đối chiếu với bộ Original (56 lá)

| Loại | Original [R2] | Đếm trong PDF | Số tranh khác nhau | Kết quả |
|---|---|---|---|---|
| Exploding Kitten | 4 | 4 | 4 | ✅ |
| Defuse | 6 | 6 | 6 | ✅ |
| Nope | 5 | 5 | 5 | ✅ |
| See the Future | 5 | 5 | 5 | ✅ |
| Skip | 4 | 4 | 4 | ✅ |
| Attack | 4 | 4 | 4 | ✅ |
| Shuffle | 4 | 4 | 4 | ✅ |
| Favor | 4 | 4 | 4 | ✅ |
| Cat (5 loại × 4) | 20 | 20 | 5 (mỗi loại 4 bản giống hệt nhau) | ✅ |
| **Tổng mặt trước** | **56** | **56** | **41 tranh duy nhất** | ✅ Đủ, không thiếu |
| Mặt sau | – | 56 | 1 (giống hệt nhau) | – |

> [!IMPORTANT]
> Số lượng trong PDF **khớp hoàn toàn** với Original Edition 56 lá [R1]. Không có lá thiếu, không có lá thừa.

### 1.4 Kích thước (ước lượng từ ảnh render, sẽ đo chính xác bằng tọa độ PDF ở M2)
- Bước lưới theo dấu cắt tím: khoảng 58 × 87.5 mm mỗi ô.
- Viền bo góc của mặt trước: khoảng 53 × 82 mm (tỷ lệ khoảng 0.65). Thông số này sẽ xác minh lại.
- Mỗi lá trong file có thể là ảnh raster nhúng riêng, hoặc cả trang là một ảnh lớn. Mình **chưa kiểm tra được** điểm này vì môi trường dòng lệnh đang lỗi (xem mục 6).

### 1.5 Tên chuẩn hóa đề xuất cho lá mèo
Dùng tên tiếng Anh chính thức:

| Tây Ban Nha | Tên chính thức | File |
|---|---|---|
| Tacocat | Tacocat | `cat-card-tacocat-01..04.png` |
| Gatomelón | Cattermelon | `cat-card-cattermelon-01..04.png` |
| Gato Patata Peludo | Hairy Potato Cat | `cat-card-hairy-potato-cat-01..04.png` |
| Vómito Arco Iris | Rainbow-Ralphing Cat | `cat-card-rainbow-ralphing-cat-01..04.png` |
| Gato Barba | Beard Cat | `cat-card-beard-cat-01..04.png` |

---

## 2. Game Rules Specification (bản nháp, chờ xác nhận)

Ký hiệu nguồn: **[R1]**, **[R2]** là luật có trong tài liệu. **[ĐX]** là đề xuất của mình cho chỗ luật không nói rõ, cần bạn duyệt.

### 2.1 Chuẩn bị ván (Original, 2–5 người) [R1]
1. Rút riêng 4 Exploding Kitten và 6 Defuse ra khỏi bộ bài.
2. Xào phần còn lại (46 lá), chia **4 lá** cho mỗi người.
3. Mỗi người nhận thêm 1 Defuse, tức có **5 lá** trên tay.
4. Cho lại vào chồng bài số Exploding Kitten bằng **số người chơi − 1**. Các lá EK thừa bị loại khỏi ván.
5. Cho các Defuse còn lại vào chồng bài. **Riêng ván 2 người:** chỉ cho lại 2 Defuse, 2 lá còn lại bị loại.
6. Xào chồng bài và úp xuống, đây là chồng bài bốc (Draw Pile).
7. Chọn người đi đầu. Lượt đi theo chiều kim đồng hồ.

### 2.2 Cấu trúc lượt [R1]
1. Đánh **0 hoặc nhiều** lá bài hay combo. Không giới hạn số lần đánh.
2. Kết thúc lượt bằng cách **bốc 1 lá** từ trên cùng chồng bài, trừ khi lượt đã bị kết thúc bằng Skip hoặc Attack.
- Không giới hạn số lá trên tay. Được đếm số lá còn trong chồng bài. Không bao giờ bốc hết bài.

### 2.3 Hiệu ứng từng lá

| Lá | SL | Hiệu ứng | Có bị Nope không | Nguồn |
|---|---|---|---|---|
| **Exploding Kitten** | 4 | Phải lật ra ngay khi bốc phải. Nếu không có Defuse thì bị loại và bỏ hết bài trên tay, kể cả lá EK. | Không | R2 |
| **Defuse** | 6 | Chỉ đánh được khi vừa bốc phải EK. Sau đó bí mật đặt lá EK vào **bất kỳ vị trí nào** trong chồng bài, không được xem hay xếp lại thứ tự. Lá Defuse vào chồng bài bỏ. | Không | R1, R2 |
| **Attack** | 4 | Kết thúc **tất cả** lượt của bạn mà không bốc bài. Người kế tiếp phải đi 2 lượt liên tiếp. Nếu nạn nhân cũng đánh Attack thì mọi lượt của họ kết thúc, và người kế tiếp **đi 2 lượt** (theo câu chữ: không cộng dồn). | Có | R2 |
| **Skip** | 4 | Kết thúc **1 lượt** mà không bốc bài. Nếu đang phải đi 2 lượt do bị Attack, 1 Skip chỉ kết thúc 1 lượt, còn 2 Skip thì kết thúc cả 2. | Có | R2 |
| **Favor** | 4 | Chọn 1 người chơi khác. Người đó **tự chọn** 1 lá để đưa cho bạn. | Có | R2 |
| **Shuffle** | 4 | Xào ngẫu nhiên chồng bài. | Có | R2 |
| **See the Future** | 5 | Bí mật xem 3 lá trên cùng của chồng bài, không đổi thứ tự, không cho người khác xem. | Có | R2 |
| **Nope** | 5 | Chặn bất kỳ hành động nào, trừ EK và Defuse. Đánh được bất kỳ lúc nào trước khi hành động xảy ra, kể cả khi không phải lượt mình. Có thể Nope một lá Nope khác ("Yup"), không giới hạn chuỗi. Chặn được cả Đôi và Bộ đặc biệt. | Có (bởi Nope khác) | R2 |
| **Cat card** (5 × 4) | 20 | Không có tác dụng khi đánh lẻ, chỉ dùng trong combo. | – | R2 |

### 2.4 Combo (Bộ đặc biệt) [R1][R2]
Khi đánh dưới dạng combo, các lá **bỏ qua chỉ dẫn in trên lá**.

| Combo | Điều kiện | Hiệu ứng |
|---|---|---|
| **Đôi** | 2 lá có cùng biểu tượng ở góc (lá mèo hoặc lá có chỉ dẫn đều được) | Rút **ngẫu nhiên** 1 lá trên tay một người chơi khác |
| **Bộ 3** | 3 lá cùng biểu tượng | Gọi tên 1 lá bài. Nếu người bị chọn có lá đó thì họ phải đưa. Nếu không có thì bạn không nhận được gì. |
| **Bộ 5 lá khác nhau** | 5 lá có 5 biểu tượng khác nhau, có chỉ dẫn hay không đều được | Xem chồng bài bỏ và lấy 1 lá bất kỳ |

### 2.5 Thắng / thua
- Bốc phải EK mà không có Defuse thì bị loại.
- Người cuối cùng còn sống thắng. Với số EK bằng số người − 1, ván chắc chắn kết thúc trước khi hết bài.

### 2.6 Mô hình xử lý hiệu ứng (đề xuất cho engine) [ĐX]

```mermaid
stateDiagram-v2
    [*] --> AwaitingAction
    AwaitingAction --> ReactionWindow: Play card / combo (cards discarded)
    ReactionWindow --> ReactionWindow: Any alive player plays Nope (window resets)
    ReactionWindow --> ResolveEffect: Window closes, Nope count even
    ReactionWindow --> AwaitingAction: Window closes, Nope count odd (action cancelled)
    ResolveEffect --> AwaitingTarget: Favor / combo needs target response
    AwaitingTarget --> AwaitingAction
    ResolveEffect --> AwaitingAction: Shuffle / See the Future
    ResolveEffect --> NextTurn: Attack / Skip ends turn(s)
    AwaitingAction --> DrawCard: Player draws
    DrawCard --> NextTurn: Normal card
    DrawCard --> ExplodingKitten: Drew EK
    ExplodingKitten --> PlaceKitten: Has Defuse
    PlaceKitten --> NextTurn
    ExplodingKitten --> Eliminated: No Defuse
    Eliminated --> GameOver: 1 player left
    Eliminated --> NextTurn
    NextTurn --> AwaitingAction
    GameOver --> [*]
```

- **Quy tắc Nope:** mọi lá đã đánh đều vào chồng bỏ, kể cả khi bị Nope. Hành động bị hủy nếu tổng số Nope trong chuỗi là **lẻ**.
- **Đếm lượt:** mỗi người có `turnsRemaining`, bình thường bằng 1. Attack đặt `turnsRemaining = 2` cho người kế tiếp. Mỗi lần bốc bài, đánh Skip, hoặc Defuse thành công sau khi bốc EK đều trừ 1. Về 0 thì chuyển sang người kế tiếp.
- **Nope Attack:** người đánh vẫn ở trong lượt của mình và vẫn phải đi tiếp. Lượt mẫu trong R2 xác nhận điều này.

---

## 3. Điểm luật chưa rõ (cần bạn xác nhận)

| # | Vấn đề | Các cách hiểu | Đề xuất |
|---|---|---|---|
| Q1 | **Attack có cộng dồn không?** R2 nói nạn nhân đánh Attack thì người kế tiếp "đánh 2 lượt". Các bản in sau thì cộng dồn (+2, tức 4 lượt). | a) Không cộng dồn, luôn là 2 · b) Cộng dồn | **a**, đúng câu chữ Original. Để tham số `attackStacking=false` cho expansion sau này. |
| Q2 | **Số lá chia ban đầu:** R1 ghi 4 + 1 Defuse. Các bản in sau dùng 7 + 1. | a) 4 · b) 7 | **a** (R1). Có thể thêm tùy chọn trong lobby sau MVP. |
| Q3 | **Bài của người bị loại** đi đâu: vào chồng bỏ (lúc đó Bộ 5 lá lấy lại được) hay bị loại khỏi ván? R2 chỉ nói "bỏ đi mọi lá bài". | a) Vào chồng bỏ, riêng EK ra khỏi ván · b) Tất cả ra khỏi ván | **a** |
| Q4 | **Bộ 5 lá có lấy được EK hoặc Defuse trong chồng bỏ không?** | a) Lấy được mọi lá trừ EK · b) Lấy được mọi lá | **a**. Nếu chọn Q3a thì EK không nằm trong chồng bỏ, nên Q4 không phát sinh. |
| Q5 | **Đôi và Bộ 3 dùng lá có chỉ dẫn:** R2 viết "MỌI lá bài có biểu tượng giống nhau". Lá Defuse và Nope có tính không? | a) Tính mọi lá trừ EK · b) Chỉ lá mèo | **a** (theo R2) |
| Q6 | Khi đánh **Đôi lá Nope** thì đó là combo, không phải Nope. Cần UI tách rõ hai cách đánh. | – | Có 2 nút riêng: "Play as Nope" và "Play as Pair" |
| Q7 | **Chọn mục tiêu là người đang không có bài** (Favor, Đôi, Bộ 3) | a) Không cho chọn · b) Cho chọn, hiệu ứng thất bại | **a**. Luật không nói, nhưng chặn trước thì tránh người chơi phí bài. |
| Q8 | **Bộ 3: gọi tên lá** theo đơn vị nào? Theo loại (VD: "Defuse") hay theo loại mèo cụ thể? | – | Gọi theo `cardType`. Với lá mèo thì gọi theo loại mèo cụ thể. |
| Q9 | **See the Future khi chồng bài còn dưới 3 lá** | – | Cho xem hết số lá còn lại |
| Q10 | **Thời gian chờ Nope** online (luật gốc ghi "bất kỳ lúc nào trước khi hành động xảy ra") | a) Cố định 3–5 giây, mỗi lần có Nope thì đếm lại · b) Chờ đến khi mọi người bấm "Pass" | **a**, mặc định 4 giây, kèm nút "Skip window" khi mọi người đều đã pass |
| Q11 | **Chọn người đi đầu** (R1 chọn theo tiêu chí vui) | a) Ngẫu nhiên · b) Host chọn | **a**, Host có thể đổi |
| Q12 | **Timeout trong lượt** và người chơi mất kết nối giữa ván (luật không đề cập) | – | Tự động bốc bài khi hết giờ lượt. Mất kết nối quá N giây thì tự động chơi thay (auto-draw, auto-Defuse đặt EK ngẫu nhiên, Favor đưa lá ngẫu nhiên). Mất kết nối quá M phút thì xử như bị loại. Bạn chốt giá trị N và M. |
| Q13 | **Defuse ở ván 2 người:** "chỉ đặt 2 Defuse thừa" | – | Đúng như R1 |
| Q14 | **Đặt EK sau Defuse:** người chơi chọn vị trí 0…N bằng một con số (trên cùng / thứ k / dưới cùng). Server không tiết lộ vị trí cho người khác. | – | Có thanh chọn vị trí kèm nút nhanh "Top / Bottom / Random" |

---

## 4. Đánh giá yêu cầu 2–10 người

### 4.1 Luật được tài liệu xác nhận
- **1 bộ Original: 2–5 người** [R1 – "Players: 2-5"].
- **Gộp 2 bộ bất kỳ: tối đa 9 người** [R1 – "up to 9 when any 2 decks are combined"]. Tài liệu **không** mô tả chi tiết cách chia khi gộp bộ.
- **10 người: không có trong Original.** Mức 10 người chỉ có ở sản phẩm khác (Party Pack), nằm ngoài phạm vi.

### 4.2 Giới hạn toán học của 1 bộ
- Cần số EK bằng số người − 1, mà bộ chỉ có 4 EK, nên **tối đa 5 người**.
- Mỗi người cần 1 Defuse, bộ có 6 Defuse. Với 5 người thì còn đúng 1 Defuse cho vào chồng bài.

### 4.3 Các phương án mở rộng (chưa phải luật, cần bạn chọn)

| Phương án | Mô tả | 6–9 người | 10 người | Đánh giá |
|---|---|---|---|---|
| **A. Gộp 2 bộ** (bám theo ghi chú R1) | Dùng bộ 112 lá ảo (2 × 56): 8 EK, 12 Defuse. Áp dụng EK = n − 1, chia 4 + 1 Defuse, Defuse thừa vào chồng bài. | ✅ Có căn cứ | ❌ Thiếu 1 EK | Gần luật gốc nhất. Riêng 10 người vẫn cần một luật nhà. |
| **B. A + 1 EK ảo cho 10 người** | Thêm lá EK thứ 9 (dùng lại tranh có sẵn) | ✅ | ✅ (luật nhà) | Đơn giản, giữ nguyên cơ chế người cuối cùng thắng |
| **C. Bộ bài sinh theo tham số** | EK = n − 1, Defuse = n + k, các lá khác tăng theo tỷ lệ | ✅ | ✅ | Linh hoạt nhất nhưng xa luật gốc nhất. Hợp làm "custom mode" về sau. |
| D. 10 người với 8 EK | Có thể hết bài khi còn 2 người sống, phải thêm luật xử lý | – | ⚠️ | Không đề xuất |

**Đề xuất:** engine có các `RuleProfile` cấu hình được.
- `original-1deck` (2–5): luật chính thức.
- `original-2deck` (6–9): dựa trên ghi chú gộp bộ. Chi tiết chia bài cần bạn chốt (Q15).
- `house-10p` (10): phương án B, gắn nhãn rõ "Luật mở rộng" trong lobby.

Cách này cũng là nền cho expansion sau này: `RuleProfile` khai báo danh sách lá, số lượng, và các cờ luật như `attackStacking` hay `initialHandSize`.

Lưu ý khi chơi đông người: với 10 người, một vòng rất dài, và cửa sổ Nope dễ xảy ra xung đột. Cần timeout lượt (Q12) và quy tắc thứ tự xử lý Nope phía server: Nope nào server nhận trước thì được xử lý trước.

---

## 5. Phương án asset đề xuất (chờ duyệt trước khi trích xuất)

**Phương pháp:**
1. Dùng PyMuPDF kiểm tra ảnh nhúng: xem có ảnh riêng cho từng lá không, và độ phân giải gốc bao nhiêu.
2. Nếu mỗi lá là một ảnh nhúng riêng, chất lượng tốt: lấy ảnh gốc trực tiếp, sau đó cắt bỏ phần bleed theo viền.
3. Nếu không: render trang ở 600 DPI, xác định vị trí lá bằng **dấu cắt** kết hợp **phát hiện viền màu bo góc**, rồi cắt.
4. **Mặt trước:** cắt sát viền màu kèm lề an toàn khoảng 1 mm, phần ngoài góc bo để **nền trong suốt** (PNG alpha). Như vậy UI đặt lá lên nền nào cũng đẹp.
5. **Mặt sau:** cắt theo ô của dấu cắt, chỉnh cho cùng kích thước với mặt trước.
6. Tự kiểm tra: so hash để phát hiện ảnh trùng (các lá mèo giống nhau là dự kiến), kiểm tra kích thước đồng nhất, và tạo trang contact sheet HTML.

**Cấu trúc:** theo đúng mục 5 trong prompt (`public/assets/cards/{type}/`, `backs/`, `public/asset-manifest.json`).

**Phần thừa (Other Assets):** logo "Exploding Kittens" ở P1 trang 1. Watermark và avatar @juanktv thì **bỏ qua**.

---

## 6. Vấn đề cần xử lý trước M2

> [!WARNING]
> **Môi trường dòng lệnh đang lỗi:** mọi lệnh báo `exec: "e:\GAME meono\powershell": executable file not found in %PATH%`. Mình chưa chạy được Python hay PyMuPDF để đo tọa độ và trích ảnh nhúng. Bạn cần kiểm tra lại cài đặt terminal hoặc biến PATH của workspace (PowerShell ở `C:\Windows\System32\WindowsPowerShell\v1.0\`).

> [!IMPORTANT]
> **Đường dẫn 2 file PDF đầu:** 2 file này chỉ được gửi kèm trong chat, mình cần file gốc trên ổ đĩa. Tên file thứ 3 (`9_PDFsam_...`) cho thấy nó được tách bằng PDFsam từ một file lớn hơn. Nếu bạn còn file gốc đầy đủ thì gửi luôn.

> [!CAUTION]
> **Bản quyền:** artwork thuộc Exploding Kittens Inc., và bản PDF này là bản print-and-play do fan làm. Dùng nội bộ hoặc cá nhân thì ổn. Nếu triển khai công khai, kiến trúc nên cho phép **thay bộ asset** bằng một gói asset khác mà không phải sửa code.

**Chữ trên lá là tiếng Tây Ban Nha.** Không được sửa artwork, nên UI sẽ hiện tên và mô tả lá bằng tiếng Việt (tooltip hoặc panel), lấy từ `CardDefinition`.

---

## 7. Tổng hợp các câu hỏi chờ xác nhận

1. **Q1–Q14** ở mục 3: các điểm luật chưa rõ.
2. **Q15:** chọn phương án người chơi (A / B / C) và có giữ mức 10 người làm luật nhà không.
3. **Q16:** asset: trích **đủ 56 file** (đúng yêu cầu "mỗi lá một file", các lá mèo sẽ có 4 file giống nhau) hay **chỉ 41 tranh duy nhất** cộng manifest ánh xạ 56 lá vật lý. Đề xuất: **trích đủ 56 file**, manifest đánh dấu `duplicateOf`.
4. **Q17:** mặt sau: 1 file duy nhất (`card-back-01.png`) hay giữ cả 56 bản? Đề xuất: **1 file**, vì mọi mặt sau giống hệt nhau. Mình sẽ kiểm chứng bằng hash.
5. **Q18:** mặt trước: nền trong suốt ở góc bo (đề xuất), hay giữ nền trắng?
6. Sửa lỗi terminal và gửi đường dẫn 2 file PDF đầu (mục 6).
