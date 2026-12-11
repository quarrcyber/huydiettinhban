# Exploding Kittens Online: Game Rules Specification v1.0

Trạng thái: **ĐÃ XÁC NHẬN** (2026-12-11), duyệt theo báo cáo giai đoạn 1.
Nguồn: [R1] The Rules – Original Edition (VN), [R2] Field Guide (VN). [ĐX] là quyết định đã duyệt cho các điểm luật không nói rõ.

## 1. Bộ bài Original (56 lá)

| cardType | Tên VN/EN | SL | Biểu tượng |
|---|---|---|---|
| `exploding_kitten` | Exploding Kitten | 4 | bomb |
| `defuse` | Defuse | 6 | defuse |
| `nope` | Nope | 5 | nope |
| `see_the_future` | See the Future | 5 | see_the_future |
| `skip` | Skip | 4 | skip |
| `attack` | Attack | 4 | attack |
| `shuffle` | Shuffle | 4 | shuffle |
| `favor` | Favor | 4 | favor |
| `cat_tacocat` | Tacocat | 4 | tacocat |
| `cat_cattermelon` | Cattermelon | 4 | cattermelon |
| `cat_hairy_potato_cat` | Hairy Potato Cat | 4 | hairy_potato_cat |
| `cat_rainbow_ralphing_cat` | Rainbow-Ralphing Cat | 4 | rainbow_ralphing_cat |
| `cat_beard_cat` | Beard Cat | 4 | beard_cat |

Mỗi `cardType` có đúng một biểu tượng. Các combo xét "cùng biểu tượng" theo `cardType`.

## 2. Rule Profiles

| Profile | Số người | Bộ bài | Trạng thái |
|---|---|---|---|
| `original-1deck` | 2–5 | 1 × 56 | Luật chính thức [R1] |
| `original-2deck` | 6–9 | 2 × 56 (112) | Có căn cứ ở ghi chú gộp bộ của [R1]. Cách chia là [ĐX] |
| `house-10p` | 10 | 2 × 56 + 1 EK (dùng lại tranh) | **Luật nhà** [ĐX], phải gắn nhãn trong lobby |

Hệ số chung: `initialHandSize = 4`, `defusePerPlayer = 1`, `attackStacking = false`.

## 3. Chuẩn bị ván
1. Rút toàn bộ EK và Defuse ra khỏi bộ bài.
2. Xào phần còn lại, chia `initialHandSize` (4) lá cho mỗi người.
3. Mỗi người nhận 1 Defuse.
4. Cho EK vào chồng bài với số lượng bằng `n − 1`. EK thừa bị loại khỏi ván.
5. Cho Defuse còn lại vào chồng bài. **Riêng n = 2:** tối đa 2 Defuse, phần thừa bị loại [R1]. Profile 2 bộ: cho hết Defuse còn lại [ĐX].
6. Xào lại chồng bài.
7. Người đi đầu được chọn ngẫu nhiên, Host có thể đổi trước khi bắt đầu [ĐX]. Lượt đi theo chiều kim đồng hồ, tức thứ tự chỗ ngồi tăng dần.

## 4. Lượt chơi
- Mỗi người có `turnsRemaining`, bình thường bằng 1.
- Trong lượt: đánh 0 hoặc nhiều lá đơn hoặc combo, sau đó **bốc 1 lá**.
- Các hành động trừ 1 vào `turnsRemaining`: bốc bài, Skip đã được xử lý, bốc EK rồi Defuse thành công.
- Khi `turnsRemaining` về 0 thì chuyển sang người còn sống kế tiếp.
- Không giới hạn số lá trên tay. Số lá trong chồng bài là thông tin công khai.

## 5. Hiệu ứng lá

| Lá | Hiệu ứng | Có bị Nope không |
|---|---|---|
| EK | Lật ra ngay khi bốc. Có Defuse thì xử lý theo Defuse, không có thì bị loại. | Không |
| Defuse | Chỉ đánh được ngay sau khi bốc EK. Người chơi chọn vị trí `0..deckSize` để đặt EK lại (0 là trên cùng). Vị trí giữ bí mật với người khác. | Không |
| Attack | Đặt `turnsRemaining` của mình về 0, không phải bốc. Người kế tiếp có `turnsRemaining = 2`, kể cả khi người đánh Attack đang bị Attack (**không cộng dồn**). | Có |
| Skip | `turnsRemaining − 1`, không phải bốc. | Có |
| Favor | Chọn mục tiêu là người còn sống và đang có bài. Mục tiêu tự chọn 1 lá để đưa. | Có |
| Shuffle | Xào ngẫu nhiên chồng bài, dùng CSPRNG phía server. | Có |
| See the Future | Chỉ người đánh được xem tối đa 3 lá trên cùng (ít hơn nếu chồng bài còn dưới 3 lá). | Có |
| Nope | Hủy hành động đang chờ xử lý. Nope được một lá Nope khác. Đánh được ngoài lượt của mình. | Có (bởi Nope) |
| Cat | Không có tác dụng khi đánh lẻ, nên **không cho đánh lẻ**. | – |

## 6. Combo
Mọi `cardType` trừ EK đều dùng được trong combo. Khi đánh dạng combo, lá bỏ qua hiệu ứng in trên lá.
- **Đôi** (2 lá cùng `cardType`): rút ngẫu nhiên 1 lá từ tay mục tiêu.
- **Bộ 3** (3 lá cùng `cardType`): gọi tên 1 `cardType`. Mục tiêu có lá đó thì phải đưa 1 lá, không có thì bạn không nhận gì.
- **Bộ 5** (5 lá có 5 `cardType` khác nhau): xem chồng bỏ và lấy 1 lá bất kỳ. EK không bao giờ nằm trong chồng bỏ.
- Mục tiêu của Đôi, Bộ 3, Favor phải là người khác, còn sống, và có ít nhất 1 lá.
- UI phải tách rõ "đánh Nope" với "đánh Đôi Nope".

## 7. Nope và cửa sổ phản hồi
- Mọi hành động có thể bị Nope (lá đơn hoặc combo) đều mở một **ReactionWindow** dài `nopeWindowMs = 4000`.
- Mỗi lá Nope hợp lệ đánh ra sẽ làm cửa sổ đếm lại từ đầu.
- Server xử lý Nope theo thứ tự nhận được.
- Cửa sổ đóng sớm nếu mọi người có quyền đánh Nope đều đã bấm Pass, hoặc không ai còn Nope trên tay. Server không tiết lộ ai đang có Nope; với người không có Nope, client tự gửi Pass sau một khoảng trễ ngẫu nhiên để không lộ thông tin.
- Khi cửa sổ đóng: số Nope **chẵn** thì hiệu ứng được xử lý, số Nope **lẻ** thì hành động bị hủy.
- Mọi lá đã đánh đều vào chồng bỏ dù hành động có bị hủy hay không.
- Người đánh một Attack bị Nope vẫn ở trong lượt của mình.
- Người đã bị loại không được đánh Nope.

## 8. Bị loại và thắng
- Người bị loại: lá EK bị **loại khỏi ván** (đặt trước mặt người đó), các lá còn lại trên tay **vào chồng bỏ**.
- Khi chỉ còn 1 người sống thì người đó thắng.

## 9. Timeout và mất kết nối (luật sản phẩm, có thể chỉnh)

| Tham số | Mặc định |
|---|---|
| `turnTimeoutMs` (hết giờ thì tự bốc) | 60 000 |
| `responseTimeoutMs` (Favor, đặt EK, chọn lá Bộ 5) | 30 000. Hết giờ thì chọn ngẫu nhiên: Favor đưa lá ngẫu nhiên, EK đặt vào vị trí ngẫu nhiên. |
| `disconnectGraceMs` (đang mất kết nối thì rút ngắn timeout về mức này) | 15 000 |
| `disconnectEliminateMs` (mất kết nối quá lâu thì xử như bị loại) | 300 000 |
